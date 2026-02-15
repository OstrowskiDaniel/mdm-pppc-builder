# PPPC Privacy Settings Wizard (v0.1.3)

A stateless, self-service web tool that generates macOS PPPC (TCC) `.mobileconfig` profiles (e.g., for Intune deployments).

## Features
- Wizard workflow: **Upload / Import / Template → Select → Configure → Export**
- Scans uploaded `.dmg` / `.pkg` / `.zip` for identifiers (`.app`, `.xpc`, `.appex`, `.framework`)
- Add **custom identifiers** (bundle ID or path) and configure them like scanned apps
- Simple + Advanced permission matrix (driven by `backend/app/pppc_meta.py`)
- Inline export preview and imported-vs-current side-by-side diff

## Quick start

```bash
docker compose up --build
```

Frontend: `http://localhost:8080`

## Documentation
See `docs/README.md`.

## Versioning
This project follows **Semantic Versioning**.

- Development happens on `develop`
- Releases are merged into `main` and tagged: `vX.Y.Z`

## License
MIT — see `LICENSE`.

## Disclaimer
This tool is not affiliated with Apple or Microsoft. Use at your own risk.
