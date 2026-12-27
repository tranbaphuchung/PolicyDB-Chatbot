from dataclasses import dataclass
import logging
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated, Optional

from fastapi import FastAPI, Request, Response
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from starlette.middleware.base import BaseHTTPMiddleware

from Retrieve import Retriever, RetrieverConfig
from Generate import Generator, GeneratorConfig
from audit_log import AuditLogger, AuditLoggerConfig

@dataclass
class AppConfig:
    max_request_body_bytes = 1000000
    max_query_length = 2000
    max_answer_length = 8000
    max_role_length = 32
    max_history_turns = 20
    max_citation_ids_per_turn = 50
    max_citation_id_length = 256


# Server-issued session cookie (/api/chat)
# browser session into one session_id without any frontend changes
SESSION_COOKIE_NAME = "policydb_sid"

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

STATIC_DIR = Path(__file__).resolve().parent

# Populated at startup by the lifespan handler below - kept as module-level
# state (not per-request objects) since both are expensive to construct
# (model loading) and are explicitly designed to be long-lived singletons.
_state = {"retriever": None, "generator": None, "audit_logger": None}


@asynccontextmanager
async def lifespan(app: FastAPI):

    logger.info(
        "=" * 60 + "\nSTARTUP CONFIG:\n"
        "  rerank_enabled = %s\n"
        "  reranker_model = %s\n"
        "  db_path        = %s\n"
        "  collection     = %s\n"
        "  default_k      = %s\n"
        "  default_pool_size = %s\n" + "=" * 60,
        RetrieverConfig.rerank_enabled, RetrieverConfig.reranker_model, RetrieverConfig.db_path,
        RetrieverConfig.collection, RetrieverConfig.default_k, RetrieverConfig.default_pool_size,
    )
    logger.info("Loading Retriever...")
    _state["retriever"] = Retriever()
    logger.info("Loading Generator...")
    _state["generator"] = Generator()
    logger.info("Loading AuditLogger...")
    # embed_model/reranker_model audit
    _state["audit_logger"] = AuditLogger(AuditLoggerConfig(
        embed_model=RetrieverConfig.embed_model,
        reranker_model=RetrieverConfig.reranker_model if RetrieverConfig.rerank_enabled else None,
    ))
    logger.info("Startup complete.")
    yield
    logger.info("Shutting down.")


app = FastAPI(title="Policy DB Chatbot", lifespan=lifespan)

class MaxBodySizeMiddleware(BaseHTTPMiddleware):

    def __init__(self, app, max_bytes: int):
        super().__init__(app)
        self.max_bytes = max_bytes

    async def dispatch(self, request: Request, call_next):
        content_length = request.headers.get("content-length")
        if content_length is not None:
            try:
                if int(content_length) > self.max_bytes:
                    return self._too_large()
            except ValueError:
                pass  # malformed header - fall through to the real byte count below rather than trusting it either way

        body = bytearray()
        async for chunk in request.stream():
            body.extend(chunk)
            if len(body) > self.max_bytes:
                return self._too_large()

        request._body = bytes(body)
        return await call_next(request)

    def _too_large(self):
        return JSONResponse(
            {"detail": f"Request body exceeds the {self.max_bytes}-byte limit."},
            status_code=413,
        )


app.add_middleware(MaxBodySizeMiddleware, max_bytes=AppConfig.max_request_body_bytes)

CitationId = Annotated[str, Field(max_length=AppConfig.max_citation_id_length)]


class ChatTurn(BaseModel):
    query: str = Field(..., max_length=AppConfig.max_query_length)
    answer: str = Field(..., max_length=AppConfig.max_answer_length)
    citation_ids: list[CitationId] = Field(default_factory=list, max_length=AppConfig.max_citation_ids_per_turn)  # chunk ids cited in `answer`, empty if none (e.g. a DIRECT reply)


class ChatRequest(BaseModel):
    query: str = Field(..., min_length=1, max_length=AppConfig.max_query_length)
    role: Optional[str] = Field(None, max_length=AppConfig.max_role_length)  # "student" | "hdr" | "staff" - see Generate.py's ROLE_GUIDANCE; length-capped rather than enum-validated so an unrecognized value still degrades gracefully (Generate.py's ROLE_GUIDANCE.get(role) already handles that), it just can't be huge
    history: list[ChatTurn] = Field(default_factory=list, max_length=AppConfig.max_history_turns)


class CitationOut(BaseModel):
    id: str
    label: str
    snippet: str
    url: str = ""  # link back to the source policy on policies.latrobe.edu.au, empty if unavailable


class ChatResponse(BaseModel):
    text: str
    citations: list[CitationOut]
    escalation: bool
    escalation_reason: Optional[str] = None


@app.post("/api/chat", response_model=ChatResponse)
async def chat(req: ChatRequest, request: Request, http_response: Response):
    import time

    # Server-issued session id for the audit trail
    session_id = request.cookies.get(SESSION_COOKIE_NAME) or str(uuid.uuid4())
    http_response.set_cookie(
        SESSION_COOKIE_NAME, session_id,
        httponly=True, samesite="lax", max_age=60 * 60 * 24 * 30,
    )

    def _handle():
        # Runs synchronously on the event loop, so requests are handled one at a time.
        timings = {}
        retriever: Retriever = _state["retriever"]
        generator: Generator = _state["generator"]
        audit_logger: AuditLogger = _state["audit_logger"]

        history_pairs = [(t.query, t.answer) for t in req.history]
        # citation_ids from the LAST turn only - see Generate.py's
        # route_query docstring: REUSE only ever means "still about the
        # clause(s) from the immediately preceding answer"
        prior_chunk_ids = req.history[-1].citation_ids if req.history else []

        t0 = time.perf_counter()
        route = generator.route_query(history_pairs, req.query, prior_chunk_ids)
        timings["route_query"] = time.perf_counter() - t0

        if route.mode == "direct":
            # No DB call, no grounding pipeline at all - see route_query's
            # docstring for why this is safe: the prompt is deliberately
            # conservative about when DIRECT is even offered as an option.
            timings["retrieve"] = 0.0
            retrieved = []  # nothing retrieved for a DIRECT turn - audit_logger.log_turn still runs below, with an empty list, so DIRECT turns still get an audit entry rather than being silently unaudited
            t0 = time.perf_counter()
            response = generator.direct_reply(route.direct_answer)
            timings["generate"] = time.perf_counter() - t0

        else:
            t0 = time.perf_counter()
            retrieved = []
            if route.mode == "reuse" and prior_chunk_ids:
                # Plain key lookup - no embedding call, no reranker
                retrieved = retriever.get_by_ids(prior_chunk_ids)
                if not retrieved:
                    logger.info(
                        "REUSE requested but prior chunk ids not found (stale index?), "
                        "falling back to a fresh retrieve()"
                    )
            if not retrieved:
                retrieved = retriever.retrieve(
                    route.standalone_query,
                )
            timings["retrieve"] = time.perf_counter() - t0

            t0 = time.perf_counter()
            response = generator.generate(
                req.query, retrieved, history=history_pairs, role=req.role
            )
            timings["generate"] = time.perf_counter() - t0

        # Audit entry (B2) written here: because requests are handled
        # sequentially, every entry gets a correct, strictly increasing seq.
        # Failure here is logged loudly by AuditLogger.log_turn itself but
        # does not raise - see that method's docstring for the fail-open
        # rationale and how to flip it to fail-closed if required.
        audit_logger.log_turn(
            session_id=session_id,
            role=req.role,
            query=req.query,
            retrieved_chunks=retrieved,
            response=response,
            mode=route.mode,
        )

        timings["total"] = sum(timings.values())
        logger.info(
            "timing breakdown for %r: mode=%s route_query=%.1fs retrieve=%.1fs "
            "generate=%.1fs (work total=%.1fs)",
            req.query[:60], route.mode, timings["route_query"],
            timings["retrieve"], timings["generate"], timings["total"],
        )
        return response

    try:
        response = _handle()
    except Exception as e:
        # A failed LLM/retrieval call displays as a clean error to the user
        logger.exception("chat request failed")
        from fastapi import HTTPException
        raise HTTPException(status_code=500, detail="Chat was too long, Please try again.") from e

    # escalation is now authoritative from Generate.py - the model's own explicit ESCALATION: YES/NO signal
    citations_out = [CitationOut(**c) for c in response.citation_details]

    return ChatResponse(text=response.answer, citations=citations_out, escalation=response.escalation, escalation_reason=response.escalation_reason)


@app.get("/api/health")
async def health():
    ready = _state["retriever"] is not None and _state["generator"] is not None
    status_code = 200 if ready else 503
    return JSONResponse(
        status_code=status_code,
        content={"status": "ready" if ready else "starting"},
    )


# Serve the production frontend from the same origin as the API.
FRONTEND_DIST = STATIC_DIR.parent / "frontend" / "dist"
if (FRONTEND_DIST / "assets").is_dir():
    app.mount("/assets", StaticFiles(directory=FRONTEND_DIST / "assets"), name="assets")


@app.get("/", include_in_schema=False)
async def frontend():
    index = FRONTEND_DIST / "index.html"
    if not index.is_file():
        return JSONResponse(
            status_code=503,
            content={"detail": "Frontend has not been built. Run npm.cmd run build in frontend."},
        )
    return FileResponse(index)


@app.get("/favicon.webp", include_in_schema=False)
async def favicon():
    return FileResponse(STATIC_DIR.parent / "frontend" / "public" / "favicon.webp", media_type="image/webp")


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("App:app", host="127.0.0.1", port=8000, reload=False)
