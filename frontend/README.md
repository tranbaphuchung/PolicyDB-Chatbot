# Frontend

## Run locally

From this directory, install dependencies once:

```powershell
npm.cmd install
python -m pip install -r ../backend/requirements.txt
```

Configure `../backend/.env` with `GEMINI_API_KEY` and provide the indexed policy database as described in the root README.

```powershell
npm.cmd run dev
```

This starts FastAPI on `127.0.0.1:8000`, waits for `/api/health` to report ready, then starts Vite. Initial model loading can take several minutes. Open the URL Vite prints. Vite proxies `/api` requests to FastAPI.

An already running backend is reused. Ctrl+C stops the processes started by this command; an existing backend is left running. Vite arguments are supported, for example `npm.cmd run dev -- --host`.

The launcher uses `python` from your terminal's PATH, including an activated virtual environment. To select another interpreter, set `$env:PYTHON` to its executable path before running the command. Install backend requirements with that same interpreter.

To run Vite separately, use `npm.cmd run dev:frontend` and start `python App.py` from `../backend` in another terminal. Wait for the backend's `Application startup complete` message before sending chat requests. `ECONNREFUSED 127.0.0.1:8000` means the API is not listening yet; starting Vite alone does not start the API.
