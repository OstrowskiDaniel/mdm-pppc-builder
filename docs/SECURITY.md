# Security

## Data handling
- Uploaded installers and imported XML are processed in temporary directories.
- No persistent storage is used by default.

## Threat model (high level)
- Untrusted input (archives) is parsed by extraction tools.
- The backend is intended for use in trusted environments.

## Recommended hardening
- Run behind authentication if exposed beyond localhost.
- Add request size limits at the reverse proxy.
- Consider rate limiting.
