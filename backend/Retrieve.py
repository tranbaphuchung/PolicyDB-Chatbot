import math
import os
from pathlib import Path

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent
load_dotenv(BACKEND_DIR / ".env")

from sentence_transformers import SentenceTransformer, CrossEncoder
import chromadb

import logging
from dataclasses import dataclass, field
from typing import Optional

logger = logging.getLogger(__name__)

@dataclass
class RetrieverConfig:
    db_path: str = os.getenv("POLICYDB_DB_PATH", str(BACKEND_DIR / "chroma_db"))
    collection: str = os.getenv("POLICYDB_COLLECTION", "policydb")
    embed_model: str = os.getenv("POLICYDB_EMBED_MODEL", "BAAI/bge-m3")
    reranker_model: Optional[str] = os.getenv("POLICYDB_RERANKER_MODEL", "BAAI/bge-reranker-v2-m3")
    device: Optional[str] = os.getenv("POLICYDB_DEVICE", "cpu")

    # Defaults used when retrieve() is called without overrides.
    default_k: int = 8
    default_pool_size: int = 16
    rerank_enabled: bool = os.getenv("POLICYDB_RERANK_ENABLED", "true").lower() == "true"

@dataclass
class RetrievedChunk:
    id: str                      # Chroma id, e.g. "42" or "42::w1" for a window
    parent_chunk_id: str         # base chunk id, same for all windows of one chunk
    text: str                    # raw, unmodified clause text -- what gets shown/cited
    citation: str
    policy_title: str
    chunk_type: Optional[str]
    is_trivial: bool
    similarity: float            # cosine similarity from Chroma (1 - distance)
    rerank_score: Optional[float]  # sigmoid cross-encoder score, None if rerank was off
    metadata: dict = field(default_factory=dict)  # full raw metadata, escape hatch


# ---------------------------------------------------------------------------
# Retriever
# ---------------------------------------------------------------------------

class Retriever:
    def __init__(self):
        self.embed_model = RetrieverConfig.embed_model
        self.reranker = RetrieverConfig.reranker_model
        self.collection = RetrieverConfig.collection
        self._reranker = None

        self._load_embed_model()
        self._load_reranker()
        self._open_collection()


    def _load_embed_model(self):

        kwargs = {"device": RetrieverConfig.device} if RetrieverConfig.device else {}
        self._embed_model = SentenceTransformer(RetrieverConfig.embed_model, **kwargs)

    def _load_reranker(self):

        if not RetrieverConfig.rerank_enabled:
            logger.info("reranking disabled by config, skipping reranker load")
            return

        logger.info(f"loading reranker: {RetrieverConfig.reranker_model}")

        try:
            kwargs = {"device": RetrieverConfig.device} if RetrieverConfig.device else {}
            self._reranker = CrossEncoder(RetrieverConfig.reranker_model, **kwargs)
        except Exception as e:
            logger.warning("failed to load reranker (%s) -- falling back to no reranking", e)
            self._reranker = None

    def _open_collection(self):
        client = chromadb.PersistentClient(path=RetrieverConfig.db_path)
        try:
            self._collection = client.get_collection(RetrieverConfig.collection)
        except Exception as e:
            logger.error(
                "could not open collection %r at %r: %s",
                RetrieverConfig.collection, RetrieverConfig.db_path, e,
            )
            raise RuntimeError(
                f"failed to open Chroma collection {RetrieverConfig.collection} "
                f"at {RetrieverConfig.db_path}"
            ) from e

    # -- retrieval ---------------------------------------------------------

    def retrieve(
        self,
        query: str,
        k: Optional[int] = None,
        pool_size: Optional[int] = None,
        rerank: Optional[bool] = None,

    ) -> list[RetrievedChunk]:

        k = k if k is not None else RetrieverConfig.default_k
        pool_size = pool_size if pool_size is not None else RetrieverConfig.default_pool_size
        rerank = rerank if rerank is not None else RetrieverConfig.rerank_enabled


        n_results = pool_size if (rerank) else k

        query_embedding = self._embed_query(query)
        candidates = self._query_chroma(query_embedding, n_results)

        if not candidates:
            return []

        if rerank:
            candidates = self._rerank(query, candidates)  # no-op if self._reranker is None


        if len(candidates) < k:
            logger.warning(
                "only %d candidates available after rerank, requested k=%d",
                len(candidates), k,
            )

        candidates = candidates[:k]
        return [self._to_retrieved_chunk(c) for c in candidates]

    def get_by_ids(self, ids: list[str]) -> list[RetrievedChunk]:

        if not ids:
            return []

        try:
            results = self._collection.get(ids=ids, include=["documents", "metadatas"])
        except Exception as e:
            logger.warning("get_by_ids failed (%s), returning no chunks", e)
            return []

        found_ids = results.get("ids", [])
        docs = results.get("documents", [])
        metas = results.get("metadatas", [])

        if len(found_ids) < len(ids):
            logger.info(
                "get_by_ids: requested %d ids, found %d (some stale/missing)",
                len(ids), len(found_ids),
            )

        candidates = [
            {"id": cid, "doc": doc, "meta": meta, "similarity": 1.0}
            for cid, doc, meta in zip(found_ids, docs, metas)
        ]
        return [self._to_retrieved_chunk(c) for c in candidates]

    def _embed_query(self, query: str) -> list[float]:

        query_embedding = self._embed_model.encode(
            [query],
            normalize_embeddings=True,
        )[0].tolist()

        return query_embedding

    def _query_chroma(self, query_embedding, n_results: int):

        results = self._collection.query(
            query_embeddings=[query_embedding],
            n_results=n_results,
            include=["documents", "metadatas", "distances"],
        )

        ids_ = results["ids"][0]
        docs = results["documents"][0]
        metas = results["metadatas"][0]
        dists = results["distances"][0]

        if not docs:
            logger.warning("no results returned from Chroma")
            return []

        candidates = [
            {"id": cid, "doc": doc, "meta": meta, "similarity": 1 - dist, "chroma_rank": i + 1}
            for i, (cid, doc, meta, dist) in enumerate(zip(ids_, docs, metas, dists))
        ]

        return candidates


    def _rerank(self, query: str, candidates: list[dict]) -> list[dict]:

        if self._reranker is None:
            logger.info("Reranker not available, skipping reranking.")
            return candidates

        pairs = [
       (query, f"{c['meta'].get('policy_title', '')}\n{c['meta'].get('breadcrumb', '')}\n{c['doc']}")
       for c in candidates]
        scores = self._reranker.predict(pairs)
        for c, score in zip(candidates, scores):
            c["rerank_score"] = float(self.sigmoid(score))
        return sorted(candidates, key=lambda c: c["rerank_score"], reverse=True)


    def sigmoid(self, x):
        try:
            return 1 / (1 + math.exp(-x))
        except OverflowError:
            return 0.0 if x < 0 else 1.0

    @staticmethod
    def _to_retrieved_chunk(candidate: dict) -> RetrievedChunk:
        meta = candidate["meta"]
        chunk = RetrievedChunk(
            id=candidate["id"],
            parent_chunk_id=meta["parent_chunk_id"],
            text=candidate["doc"],
            citation=meta.get("citation", ""),
            policy_title=meta.get("policy_title", ""),
            chunk_type=meta.get("chunk_type"),
            is_trivial=bool(meta.get("is_trivial", False)),
            similarity=candidate["similarity"],
            rerank_score=candidate.get("rerank_score"),   # None if reranking was off
            metadata=meta,
        )

        return chunk
