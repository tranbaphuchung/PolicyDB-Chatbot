"""
config.py

Single source of truth for settings shared between the indexing side
(embed_chunks_to_chroma.py) and the retrieval side (Retrieve.py). Import
this from both rather than hardcoding db_path/collection/model names
separately in each - a mismatch here (e.g. Retrieve.py pointed at a
different collection than embed_chunks_to_chroma.py just wrote) fails
loudly (empty/wrong results) rather than erroring, so keeping these in one
place is what actually prevents that class of bug, not documentation
saying "keep these in sync."

Lives at the repo root (policy-db/) since embed_chunks_to_chroma.py and
Retrieve.py are siblings one level below it (scripts_chunks_and_html/ and
src/ respectively) - both add the repo root to sys.path before importing
this, see the import block at the top of each.

Override any of these with environment variables if needed for different
environments (dev/staging/prod) without editing this file - see
_env_override() below. Plain constants otherwise, deliberately not a
bigger settings framework (pydantic-settings etc.) unless/until an actual
need for that shows up.
"""

import os
from pathlib import Path

# DB_PATH is anchored to THIS FILE's location (repo root), not the process's
# current working directory - "./chroma_db" as a plain relative string only
# resolves correctly if the process happens to be launched from
# scripts_chunks_and_html/. Since Retrieve.py lives in src/ and gets
# run/imported from wherever App.py launches from, an unanchored relative
# path would silently break depending on launch location. Anchoring to
# __file__ makes it work the same regardless of CWD.
_REPO_ROOT = Path(__file__).resolve().parent
_DEFAULT_DB_PATH = str(_REPO_ROOT / "chroma_db")


def _env_override(name, default):
    """Read from an env var of the same name if set, else use the default.
    Keeps the common case (no env vars set, just run it) simple while still
    allowing per-environment overrides without editing this file."""
    return os.environ.get(name, default)


# -- Chroma ------------------------------------------------------------
DB_PATH = _env_override("POLICYDB_DB_PATH", _DEFAULT_DB_PATH)
COLLECTION = _env_override("POLICYDB_COLLECTION", "policydb")

# -- Models --------------------------------------------------------------
EMBED_MODEL = _env_override("POLICYDB_EMBED_MODEL", "BAAI/bge-m3")
RERANKER_MODEL = _env_override("POLICYDB_RERANKER_MODEL", "BAAI/bge-reranker-v2-m3")
DEVICE = _env_override("POLICYDB_DEVICE", "cpu")  # "cuda"/"mps"/None also valid

# -- Retrieval defaults ----------------------------------------------------
DEFAULT_K = int(_env_override("POLICYDB_DEFAULT_K", "8"))
DEFAULT_POOL_SIZE = int(_env_override("POLICYDB_DEFAULT_POOL_SIZE", "16"))
RERANK_ENABLED = _env_override("POLICYDB_RERANK_ENABLED", "true").lower() == "false"
DEDUP_ENABLED = _env_override("POLICYDB_DEDUP_ENABLED", "true").lower() == "true"

# -- Embedding-time (embed_chunks_to_chroma.py) ---------------------------
SKIP_CLAUSE_INTRO = _env_override("POLICYDB_SKIP_CLAUSE_INTRO", "true").lower() == "true"
OVERLAP_TOKENS = int(_env_override("POLICYDB_OVERLAP_TOKENS", "50"))
WINDOW_SAFETY_MARGIN = int(_env_override("POLICYDB_WINDOW_SAFETY_MARGIN", "8"))

# Cap input sizes so no requests over 2000 characters are handled. Further 1MB cap on input 
MAX_REQUEST_BODY_BYTES = int(_env_override("POLICYDB_MAX_REQUEST_BODY_BYTES", str(1_000_000)))  # 1 MB
MAX_QUERY_LENGTH = int(_env_override("POLICYDB_MAX_QUERY_LENGTH", "2000"))          # chars - current-turn query and each history turn's query
MAX_ANSWER_LENGTH = int(_env_override("POLICYDB_MAX_ANSWER_LENGTH", "8000"))        
MAX_ROLE_LENGTH = int(_env_override("POLICYDB_MAX_ROLE_LENGTH", "32"))              # chars - role ("student"/"hdr"/"staff") validated by length
MAX_HISTORY_TURNS = int(_env_override("POLICYDB_MAX_HISTORY_TURNS", "20"))          # entries - caps total history size even when every individual field is within its own limit
MAX_CITATION_IDS_PER_TURN = int(_env_override("POLICYDB_MAX_CITATION_IDS_PER_TURN", "50"))  
MAX_CITATION_ID_LENGTH = int(_env_override("POLICYDB_MAX_CITATION_ID_LENGTH", "256")) 

#Multi Turn amount definition
PROMPT_HISTORY_TURNS = int(_env_override("POLICYDB_PROMPT_HISTORY_TURNS", "3"))
