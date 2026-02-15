from __future__ import annotations

import os
import tempfile
from pathlib import Path

from fastapi import FastAPI, File, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response

from .schemas import MobileconfigImportRequest, PppcProfileInput
from .mobileconfig import build_mobileconfig
from .pppc_meta import SERVICES
from .installer import scan_installer
from .import_mobileconfig import parse_mobileconfig_xml


app = FastAPI(title="PPPC Builder API", version="0.1.3")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"] ,
    allow_headers=["*"],
)


@app.get("/")
def root():
    return {"ok": True}


@app.get("/api/health")
def health():
    return {"ok": True}


@app.get("/api/services")
def services():
    return {"services": SERVICES}


@app.post("/api/generate")
def generate(profile: PppcProfileInput):
    xml_bytes, filename = build_mobileconfig(profile)
    return Response(
        content=xml_bytes,
        media_type="application/x-apple-aspen-config",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@app.post("/api/preview")
def preview(profile: PppcProfileInput):
    xml_bytes, filename = build_mobileconfig(profile)
    return JSONResponse({"filename": filename, "xml": xml_bytes.decode("utf-8")})


@app.post("/api/mobileconfig/import")
def import_mobileconfig(req: MobileconfigImportRequest):
    return parse_mobileconfig_xml(req.xml).model_dump()


@app.post("/api/installer/scan")
async def installer_scan(file: UploadFile = File(...)):
    # Stateless: store in temp dir during the scan only.
    suffix = Path(file.filename or "upload").suffix.lower()
    if suffix not in (".dmg", ".pkg", ".zip"):
        return JSONResponse({"apps": [], "logs": "Unsupported file type. Upload .dmg, .pkg, or .zip"}, status_code=400)

    with tempfile.TemporaryDirectory(prefix="pppc_upload_") as td:
        p = Path(td) / ("upload" + suffix)
        data = await file.read()
        p.write_bytes(data)

        apps, logs = scan_installer(p)
        return {"apps": [a.model_dump() for a in apps], "logs": logs}
