# Admin Guide

## Requirements
- Docker Desktop or Docker Engine with Docker Compose

## Running with Docker Compose

```bash
docker compose up --build
```

- Frontend: `http://localhost:8080`
- Backend API: `http://localhost:8000/api/health`

## Ports
Default ports are defined in `docker-compose.yml`.

## Reverse proxy (optional)
Place a reverse proxy in front of the frontend container to enable TLS.

## Logs
- Backend logs are printed to container stdout.
- Frontend is served by nginx; access logs can be enabled in `frontend/nginx.conf` if needed.

## Data handling
Uploads are processed in a temporary directory and discarded after scanning.
