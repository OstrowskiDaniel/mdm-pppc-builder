# Changelog

All notable changes to this project will be documented in this file.

The format is based on Keep a Changelog, and this project follows Semantic Versioning.

## [0.1.3] - 2026-02-15
### Added
- Dark mode as default with a light/dark toggle.
- Step 1 options: upload installer, import existing PPPC .mobileconfig, start from template.
- Step 2 custom identifiers (bundle ID or path) that flow through configure/export.
- Step 3 global Simple/Advanced service matrix toggle (reflects backend `pppc_meta.py` tiers).
- Step 4 inline preview and imported-vs-current side-by-side diff with highlighted changes.

### Fixed
- Docker frontend build reliability on Windows/WSL2 by adding a pnpm fallback.
