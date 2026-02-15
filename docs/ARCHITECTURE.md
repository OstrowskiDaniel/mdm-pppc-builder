# Architecture

## Overview
The project is a two‑service app:

- **Frontend**: React + Vite UI served by nginx.
- **Backend**: FastAPI API for scanning installers and generating PPPC `.mobileconfig` profiles.

## Data flow
1. User uploads an installer or imports a profile.
2. Backend returns discovered identifiers and code requirements.
3. User configures PPPC services per identifier.
4. Backend returns an XML preview or a downloadable `.mobileconfig`.

## Key modules

### Backend
- `app/main.py`: API endpoints
- `app/installer.py`: extraction + discovery
- `app/sigscan.py`: reads Mach‑O signatures and builds requirement strings
- `app/pppc_meta.py`: PPPC services catalog (simple/advanced tiers)
- `app/mobileconfig.py`: PPPC payload creation
- `app/import_mobileconfig.py`: validates & parses imported profiles

### Frontend
- `src/App.tsx`: wizard and state
- `src/components/AppEditor.tsx`: per‑identifier editor
- `src/components/ServiceCard.tsx`: service selection + restrictions
- `src/ui/DiffView.tsx`: side‑by‑side diff rendering
