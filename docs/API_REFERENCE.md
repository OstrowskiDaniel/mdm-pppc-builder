# API Reference

Base URL: `/api`

## GET /api/health
Returns `{ ok: true }`.

## GET /api/services
Returns the PPPC services catalog.

Response
```json
{ "services": [ /* ... */ ] }
```

## POST /api/installer/scan
Uploads a `.dmg`, `.pkg` or `.zip` and returns discovered identifiers.

Response
```json
{ "apps": [ /* scanned apps */ ], "logs": "..." }
```

## POST /api/preview
Returns `{ filename, xml }`.

## POST /api/generate
Returns a downloadable `.mobileconfig` file.

## POST /api/mobileconfig/import
Parses imported XML and returns a normalized representation used by the UI.
