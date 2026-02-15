# Troubleshooting

## Docker build fails in frontend during dependency install
- On Windows/WSL2, npm can crash with `Exit handler never called!`.
- The Dockerfile includes a pnpm fallback. If it still fails, rebuild without cache:

```bash
docker compose build --no-cache
```

## DMG extraction fails
Linux extraction uses `7z` and may fail on some DMGs. Workaround:
- zip the `.app` and upload the zip.

## Imported profile looks different
- The app preserves the **raw imported XML** for viewing.
- The generated output may be formatted differently even if meaning is unchanged.
