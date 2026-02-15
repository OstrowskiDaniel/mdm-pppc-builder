# Contributing

Thanks for contributing!

## Development workflow

- Create feature branches from `develop`:
  - `feature/<short-name>`
- Open pull requests into `develop`
- Releases are merged from `develop` → `main` and tagged `vX.Y.Z`

## Local development

### Backend

```bash
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

### Frontend

```bash
cd frontend
npm ci --include=dev
npm run dev
```

## Coding guidelines

- Keep the app stateless (no persisted uploads)
- Prefer small, readable components
- Validate user inputs on both frontend and backend

## Reporting bugs

Please include:
- OS + Docker/Desktop version
- Steps to reproduce
- Logs (backend and frontend)

## License

By contributing, you agree that your contributions will be licensed under the MIT License.
