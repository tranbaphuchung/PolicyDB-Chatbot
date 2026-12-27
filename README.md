# Policy DB

A React and FastAPI assistant for La Trobe University policies, using ChromaDB retrieval and Gemini generation with policy citations.

## Setup

Use Python 3.11+ and a Node.js version supported by Vite. Run these commands from `policy-db`:

```powershell
python -m pip install -r backend/requirements.txt
Push-Location frontend
npm.cmd ci
Pop-Location
```

For an isolated Python environment, create and activate a virtual environment before installing requirements. On Windows, `npm.cmd` works even when PowerShell blocks `npm.ps1`.

Create `backend/.env` with your own key:

```dotenv
GEMINI_API_KEY=your-key-here
```

The existing local database at `backend/chroma_db` is retained during the handover update. A new installation must provide an indexed `policydb` collection. The database must use the same embedding model as the backend (default `BAAI/bge-m3`). The sibling `policydb-embedding-service` can build an index; its default output is `output/chroma_db`. Set `POLICYDB_DB_PATH` to that directory if using it.

Optional settings in `backend/.env`:

```dotenv
GEMINI_MODEL=gemini-3.8-flash
POLICYDB_EMBED_MODEL=BAAI/bge-m3
POLICYDB_RERANKER_MODEL=BAAI/bge-reranker-v2-m3
POLICYDB_COLLECTION=policydb
POLICYDB_DEVICE=cpu
POLICYDB_RERANK_ENABLED=true
```

`POLICYDB_DB_PATH` accepts an absolute path. Its default is anchored to `backend/chroma_db`, independent of the launch directory. Keep `.env` private.

## Run locally

From `policy-db`:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\run-app.ps1
```

This builds the frontend and runs the app at **http://127.0.0.1:8000**. Model loading may take a few minutes. Stop it with Ctrl+C. To reuse a completed frontend build, add `-SkipBuild`.

Alternatively:

```powershell
Push-Location frontend
npm.cmd run build
Pop-Location
python backend/App.py
```

For frontend development, run `python App.py` from `backend` and `npm.cmd run dev` from `frontend` in separate terminals. Open Vite's displayed URL; it proxies `/api` to port 8000.

## Verify

`http://127.0.0.1:8000/api/health` returns `{"status":"ready"}` when startup has completed. Open the app and ask a policy question; check that the response includes source citations.

Frontend checks:

```powershell
Push-Location frontend
npm.cmd run build
npm.cmd run lint
npx.cmd vitest run
Pop-Location
```

The supplied handover files were applied over the existing project. Replaced files are backed up under `../handover-app/previous-files`; the original ZIP extraction and a file manifest are also in `../handover-app`.
