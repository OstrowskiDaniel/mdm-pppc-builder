# Development

## Local development

### Backend
```bash
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

### Frontend
```bash
cd frontend
npm ci --include=dev
npm run dev
```

The dev server runs on `http://localhost:5173`.

## Docker build notes
Some Windows/WSL2 environments hit an npm crash during `npm ci` inside Docker builds.
The frontend Dockerfile:
- tries npm first (lockfile-respecting)
- falls back to pnpm if npm fails

## Updating PPPC services
Edit `backend/app/pppc_meta.py`.
- “Simple” vs “Advanced” visibility is controlled by the service `tier`.

## Docker development mode

Run hot-reload dev containers (backend reload + Vite dev server):

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up --build
```

- Vite dev UI: http://localhost:5173
- API: http://localhost:8000

