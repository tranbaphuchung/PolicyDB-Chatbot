"""
audit_log.py

Server-side, append-only audit trail for the Policy DB Chatbot (spec items
B2 and T-17). One JSON line per /api/chat turn, written to a local file the
process only ever opens in append mode. Every line is hash-chained to the
one before it (prev_hash -> entry_hash, a linked list of sha256 digests) so
an edit, deletion, reordering, or truncation of an existing line is
detectable on the next verify() pass -- even though nothing here stops
someone with raw filesystem access from doing it. The guarantee this module
provides is TAMPER-EVIDENT, not tamper-proof: pair it with OS-level
protections (read-only ACLs after rotation, shipping lines to a separate
log collector/WORM store) if the university's compliance requirement needs
the stronger guarantee. That's a deployment decision, not something a
single Python file can enforce cross-platform.

Schema -- one JSON object per line, fields in this order:
    seq                 monotonic entry number, 0-based, survives restarts
                         (see _recover_chain_state)
    timestamp            UTC ISO-8601 with microseconds, e.g.
                         "2026-09-15T03:22:11.482391+00:00"
    session_id            server-issued id grouping turns from one browser
                         session (see App.py's policydb_sid cookie) -- NOT
                         a user identity, just a conversation grouping key
    role                  ChatRequest.role ("student"/"hdr"/"staff"), or null
    redacted_query        req.query after redact_query() -- see that
                         function's docstring for exactly what it strips
                         and what it deliberately does NOT catch
    response_text          the model's full answer text, VERBATIM (T-17:
                         "audit records support reconstruction of chatbot
                         responses" -- a reviewer can see exactly what a
                         user was told, not just what was retrieved). NOT
                         redacted -- redaction only applies to the query
                         (see redact_query); the answer is generated
                         entirely from retrieved policy text plus the
                         user's own query, so redacting it would risk
                         silently mangling a real policy citation. If a
                         user's query contained something redact_query()
                         would have caught and the model echoed it back,
                         that fragment can appear here unredacted -- a
                         known, accepted tradeoff for keeping this an
                         accurate record of what was actually said, not a
                         partial one.
    retrieved_chunks       [{"id", "parent_chunk_id", "similarity",
                          "rerank_score"}, ...] -- every chunk Retriever
                         handed to Generate.py for this turn, in the order
                         retrieved (already reranked/deduped if those were
                         on), NOT just the ones actually cited
    response_citations     [{"id", "label"}, ...] -- the subset the model's
                         answer actually cited (Generate.py's
                         citation_details), so retrieved-vs-cited drift is
                         visible straight from the log
    grounding             {"mode", "grounded"} -- mode is
                         Generator.route_query's decision ("direct" |
                         "reuse" | "retrieve"); grounded is
                         GeneratedAnswer.grounded (False only for the
                         no-chunks-found fallback)
    escalation             {"escalation", "reason"} -- GeneratedAnswer's
                         authoritative model-decided fields, verbatim
    revision_hashes        {"corpus_revision", "embed_model",
                          "reranker_model", "chunks": {chunk_id: {
                          "content_hash", "fetch_timestamp", "text_hash"},
                          ...}}
                         corpus_revision is the git commit of this repo at
                         AuditLogger startup (None if not a git checkout or
                         git isn't on PATH). content_hash/fetch_timestamp
                         (T-17) are whatever the chunk's Chroma metadata
                         carries, passed through from the scraper's
                         manifest via chunk_policy_library.py's --manifest
                         flag and embed_chunks_to_chroma.py's sanitize_
                         metadata() -- both null/None as of this writing
                         because no manifest is currently produced anywhere
                         in the ingestion pipeline (see the README note
                         this module's author left about that gap); this
                         module stores whatever value is actually present,
                         so real values appear automatically once that
                         manifest exists and the index is rebuilt, with no
                         further change needed here. text_hash is computed
                         HERE, live, as sha256(chunk.text) -- unlike
                         content_hash/fetch_timestamp it never depends on
                         that upstream gap closing, so there's always a
                         real per-chunk integrity hash regardless.
    prev_hash             hex sha256 entry_hash of the immediately
                         preceding line, or "0"*64 for entry 0
    entry_hash             hex sha256 over every field above (canonical,
                         sorted-key JSON) + prev_hash

Deliberately NOT logged: the raw (unredacted) query, and request/client
metadata (IP, user agent) -- decided against for this deployment (a
same-origin local app with no auth layer) since a raw IP is itself
identifying data to retain; revisit if that changes. response_text WAS
in this "not logged" category in an earlier version of this module but is
now stored verbatim (T-17) -- see that field's entry above for the
reasoning and the accepted tradeoff.
"""

from __future__ import annotations

import hashlib
import json
import logging
import re
import subprocess
import threading
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

logger = logging.getLogger(__name__)

_REPO_ROOT = Path(__file__).resolve().parent
DEFAULT_LOG_PATH = _REPO_ROOT / "audit_log.jsonl"

GENESIS_HASH = "0" * 64


# ---------------------------------------------------------------------------
# Redaction
# ---------------------------------------------------------------------------
# Best-effort, regex-based. This is a FLOOR, not a certification -- a query
# that spells out a name or a case in full prose defeats all of these. The
# audit log should still be treated as sensitive/access-controlled data
# regardless of redaction; this just keeps the most common identifying
# patterns (emails, phone numbers, long id-shaped digit runs, query-string
# params) out of a file more people are likely to have read access to than
# the primary chat logs.

_EMAIL_RE = re.compile(r"[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}")
_URL_QUERY_RE = re.compile(r"([?&][a-zA-Z0-9_]+=)[^&\s]+")
_PHONE_RE = re.compile(r"(?<!\w)(\+?\d[\d ()\-]{7,}\d)(?!\w)")
# La Trobe student/staff ids and similar are long unbroken digit runs.
# Deliberately broad (6+ digits with no punctuation) -- a false positive
# (redacting a clause/table number someone typed verbatim) costs a slightly
# less legible log line; a false negative (a real id reaching the log)
# is the failure mode that actually matters for an audit trail.
_ID_RE = re.compile(r"(?<!\d)\d{6,}(?!\d)")


def redact_query(text: str) -> str:
    """Scrub likely-identifying content from a user query before it's
    written to the audit log. See module docstring for what this is (a
    floor) and isn't (a PII guarantee)."""
    if not text:
        return text
    redacted = _EMAIL_RE.sub("[REDACTED_EMAIL]", text)
    redacted = _URL_QUERY_RE.sub(r"\1[REDACTED]", redacted)
    redacted = _PHONE_RE.sub("[REDACTED_PHONE]", redacted)
    redacted = _ID_RE.sub("[REDACTED_ID]", redacted)
    return redacted


# ---------------------------------------------------------------------------
# Revision hashes
# ---------------------------------------------------------------------------

def _git_commit_hash(repo_root: Path) -> Optional[str]:
    """Best-effort -- None (not an exception) if this isn't a git checkout,
    git isn't installed, or the call times out. A missing corpus_revision
    is visible in the log as null; it should never take the audit logger
    (or the chat endpoint) down."""
    try:
        result = subprocess.run(
            ["git", "rev-parse", "HEAD"],
            cwd=str(repo_root),
            capture_output=True,
            text=True,
            timeout=5,
        )
        if result.returncode == 0:
            return result.stdout.strip()
    except Exception as e:
        logger.warning("could not resolve git commit hash for audit log: %s", e)
    return None


def _sha256_hex(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def _canonical_json(obj) -> str:
    """Stable serialization for hashing -- sorted keys, no whitespace
    ambiguity, so the same logical entry always hashes the same way and a
    verifier recomputing the hash doesn't need to match this process's
    exact json.dumps formatting choices elsewhere."""
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


# ---------------------------------------------------------------------------
# AuditLogger
# ---------------------------------------------------------------------------

@dataclass
class AuditLoggerConfig:
    log_path: Path = DEFAULT_LOG_PATH
    repo_root: Path = _REPO_ROOT
    embed_model: Optional[str] = None
    reranker_model: Optional[str] = None  # None if reranking is disabled for this run


class AuditLogger:
    """Append-only, hash-chained audit trail. Construct ONE instance at
    App.py startup (same lifecycle as Retriever/Generator -- see App.py's
    module docstring for why long-lived singletons are the pattern here)
    and reuse it across requests. Thread-safe: every write takes an
    internal lock, independent of (and in addition to) App.py's own
    request-serializing lock, so this module is safe to reuse if App.py's
    concurrency model ever changes.
    """

    def __init__(self, config: Optional[AuditLoggerConfig] = None):
        self.config = config or AuditLoggerConfig()
        self.config.log_path = Path(self.config.log_path)
        self._lock = threading.Lock()
        self._seq = 0
        self._last_hash = GENESIS_HASH
        self._corpus_revision = _git_commit_hash(self.config.repo_root)
        self._recover_chain_state()
        logger.info(
            "AuditLogger ready: path=%s next_seq=%d corpus_revision=%s",
            self.config.log_path, self._seq, self._corpus_revision,
        )

    # -- startup: resume the chain rather than restarting it ----------------

    def _recover_chain_state(self):
        """Read the existing log's last line (if any) once at startup, so a
        process restart continues the same hash chain instead of starting a
        fresh one that would look broken to a verifier who doesn't know a
        restart happened. Refuses to start (raises) if the file exists but
        its last line can't be parsed -- appending blindly on top of a
        corrupt tail would silently defeat the whole point of chaining."""
        path = self.config.log_path
        if not path.exists():
            return

        last_line = None
        try:
            with path.open("r", encoding="utf-8") as f:
                for raw_line in f:
                    raw_line = raw_line.strip()
                    if raw_line:
                        last_line = raw_line
        except OSError as e:
            raise RuntimeError(f"could not read existing audit log at {path}: {e}") from e

        if last_line is None:
            return

        try:
            entry = json.loads(last_line)
            self._seq = int(entry["seq"]) + 1
            self._last_hash = entry["entry_hash"]
        except Exception as e:
            raise RuntimeError(
                f"audit log at {path} has an unreadable/corrupt last line -- "
                f"refusing to append on top of it and silently break the "
                f"tamper-evident chain. Investigate (or restore from backup) "
                f"before restarting the app: {e}"
            ) from e

    # -- writing --------------------------------------------------------------

    def log_turn(
        self,
        *,
        session_id: str,
        role: Optional[str],
        query: str,
        retrieved_chunks: list,   # list[Retrieve.RetrievedChunk]
        response,                  # Generate.GeneratedAnswer
        mode: str,                 # route.mode: "direct" | "reuse" | "retrieve"
    ) -> dict:
        """Build one audit entry for a completed /api/chat turn and append
        it. Returns the entry as written (JSON-serializable dict) -- mainly
        useful for tests/callers that want to confirm what was logged.

        Deliberately takes the already-computed retrieved_chunks/response
        rather than re-deriving anything, so this can never disagree with
        what the user was actually shown -- it's a record of what App.py
        did, not an independent recomputation of it.
        """
        retrieved_out = [
            {
                "id": c.id,
                "parent_chunk_id": c.parent_chunk_id,
                "similarity": round(c.similarity, 6) if c.similarity is not None else None,
                "rerank_score": round(c.rerank_score, 6) if c.rerank_score is not None else None,
            }
            for c in retrieved_chunks
        ]

        response_citations = [
            {"id": cd.get("id") or None, "label": cd.get("label")}
            for cd in getattr(response, "citation_details", [])
        ]

        chunk_hashes = {
            c.id: {
                # embed_chunks_to_chroma.py's sanitize_metadata() maps a
                # missing/None value to "" before it goes into Chroma
                # (metadata values there can't be None) -- normalize that
                # back to None here so the audit log says "not available"
                # rather than implying an actual empty-string hash/timestamp
                # was recorded.
                "content_hash": c.metadata.get("content_hash") or None,
                "fetch_timestamp": c.metadata.get("fetch_timestamp") or None,
                "text_hash": _sha256_hex(c.text),
            }
            for c in retrieved_chunks
        }

        entry_body = {
            "seq": self._seq,
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "session_id": session_id,
            "role": role,
            "redacted_query": redact_query(query),
            "response_text": getattr(response, "answer", None),  # T-17: verbatim, not redacted - see module docstring
            "retrieved_chunks": retrieved_out,
            "response_citations": response_citations,
            "grounding": {
                "mode": mode,
                "grounded": bool(getattr(response, "grounded", False)),
            },
            "escalation": {
                "escalation": bool(getattr(response, "escalation", False)),
                "reason": getattr(response, "escalation_reason", None),
            },
            "revision_hashes": {
                "corpus_revision": self._corpus_revision,
                "embed_model": self.config.embed_model,
                "reranker_model": self.config.reranker_model,
                "chunks": chunk_hashes,
            },
        }

        with self._lock:
            prev_hash = self._last_hash
            hashable = dict(entry_body, prev_hash=prev_hash)
            entry_hash = _sha256_hex(_canonical_json(hashable))
            full_entry = dict(entry_body, prev_hash=prev_hash, entry_hash=entry_hash)

            try:
                self.config.log_path.parent.mkdir(parents=True, exist_ok=True)
                # 'a' only -- this process never opens the log for writing in
                # any other mode. Flush + fsync so an entry that returned
                # from this call is actually durable on disk, not sitting in
                # a buffer an unclean shutdown could lose.
                with self.config.log_path.open("a", encoding="utf-8") as f:
                    f.write(_canonical_json(full_entry) + "\n")
                    f.flush()
                    os_fsync_safe(f)
            except OSError as e:
                # Fail OPEN by default: an audit-log write failure (disk
                # full, permissions) does not block the user from getting
                # their answer. Logged loudly so it's operationally visible.
                # If the compliance requirement behind B2 demands fail-CLOSED
                # instead (refuse to answer rather than answer unaudited),
                # change this to re-raise -- that's a one-line policy
                # decision, deliberately left as a comment rather than
                # silently guessed at here.
                logger.error("AUDIT LOG WRITE FAILED (seq=%d): %s", self._seq, e)
                return full_entry

            self._seq += 1
            self._last_hash = entry_hash

        return full_entry

    # -- reading back ---------------------------------------------------------

    def read_entries(self, limit: Optional[int] = None):
        """Yield parsed entries in file order (oldest first). limit, if
        given, returns only the LAST `limit` entries (most recent), same
        convention as `tail`."""
        path = self.config.log_path
        if not path.exists():
            return
        with path.open("r", encoding="utf-8") as f:
            lines = [ln.strip() for ln in f if ln.strip()]
        if limit is not None:
            lines = lines[-limit:]
        for ln in lines:
            yield json.loads(ln)

    def verify(self) -> tuple[bool, list[str]]:
        """Replay the whole chain and check: (1) each entry's own hash
        matches what its fields recompute to, (2) each entry's prev_hash
        matches the entry before it, (3) seq is contiguous from 0. Returns
        (ok, problems) -- problems is empty iff ok is True. This is the
        actual "tamper-evident" guarantee the append-only design is for:
        run this against the log and any edited/deleted/reordered/inserted
        line is caught, not just asserted by convention."""
        problems = []
        expected_seq = 0
        expected_prev = GENESIS_HASH

        for i, entry in enumerate(self.read_entries()):
            try:
                seq = entry["seq"]
                prev_hash = entry["prev_hash"]
                entry_hash = entry["entry_hash"]
                body = {k: v for k, v in entry.items() if k not in ("prev_hash", "entry_hash")}
            except KeyError as e:
                problems.append(f"line {i}: missing field {e}")
                continue

            if seq != expected_seq:
                problems.append(f"line {i}: seq={seq}, expected {expected_seq} (gap or reorder)")
            if prev_hash != expected_prev:
                problems.append(f"line {i}: prev_hash doesn't match preceding entry's entry_hash")

            recomputed = _sha256_hex(_canonical_json(dict(body, prev_hash=prev_hash)))
            if recomputed != entry_hash:
                problems.append(f"line {i} (seq={seq}): entry_hash mismatch -- entry was likely modified after being written")

            expected_seq = seq + 1
            expected_prev = entry_hash

        return (len(problems) == 0, problems)


def os_fsync_safe(f):
    """os.fsync wrapped for platforms/filesystems where it can raise
    (notably some Windows network-mount/removable-drive setups) -- fsync is
    a best-effort durability improvement here, not something a missing
    guarantee on one platform should turn into a crashed request."""
    import os
    try:
        os.fsync(f.fileno())
    except OSError:
        pass


# ---------------------------------------------------------------------------
# CLI: read the log back / verify it, without spinning up the whole app
# ---------------------------------------------------------------------------

def _main():
    import argparse

    ap = argparse.ArgumentParser(description="Inspect or verify the Policy DB audit log.")
    ap.add_argument("--path", default=str(DEFAULT_LOG_PATH), help="Path to audit_log.jsonl")
    ap.add_argument("--tail", type=int, default=None, help="Print the last N entries as pretty JSON")
    ap.add_argument("--verify", action="store_true", help="Verify the hash chain end to end")
    args = ap.parse_args()

    audit = AuditLogger(AuditLoggerConfig(log_path=Path(args.path)))

    if args.verify:
        ok, problems = audit.verify()
        if ok:
            print(f"OK -- {audit._seq} entries, hash chain intact.")
        else:
            print(f"FAILED -- {len(problems)} problem(s) found:")
            for p in problems:
                print(f"  - {p}")
        raise SystemExit(0 if ok else 1)

    entries = list(audit.read_entries(limit=args.tail))
    for entry in entries:
        print(json.dumps(entry, indent=2))
    if not args.tail and not args.verify:
        print(f"\n{len(entries)} total entries.")


if __name__ == "__main__":
    _main()
