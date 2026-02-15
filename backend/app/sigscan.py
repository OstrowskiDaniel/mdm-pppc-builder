from __future__ import annotations

import os
import re
import struct
import plistlib
import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import Optional, Tuple, List, Dict, Any


# --- Mach-O + Code Signature parsing (no macOS tools required) ---
# This extracts the embedded CMS (PKCS7) signature and optional entitlements from the LC_CODE_SIGNATURE blob.
# Then we use OpenSSL (available on Linux) to read certificate subjects/extensions to derive Team ID.

CSMAGIC_EMBEDDED_SIGNATURE = 0xFADE0CC0
CSMAGIC_BLOBWRAPPER = 0xFADE0B01
CSMAGIC_ENTITLEMENTS = 0xFADE7171
LC_CODE_SIGNATURE = 0x1D

FAT_MAGIC = 0xCAFEBABE
FAT_CIGAM = 0xBEBAFECA
FAT_MAGIC_64 = 0xCAFEBABF
FAT_CIGAM_64 = 0xBFBAFECA

MH_MAGIC = 0xFEEDFACE
MH_CIGAM = 0xCEFAEDFE
MH_MAGIC_64 = 0xFEEDFACF
MH_CIGAM_64 = 0xCFFAEDFE


class SigScanError(Exception):
    pass


def _be_u32(b: bytes, off: int) -> int:
    return struct.unpack_from(">I", b, off)[0]


def _le_u32(b: bytes, off: int) -> int:
    return struct.unpack_from("<I", b, off)[0]


def _slice_from_fat(data: bytes) -> bytes:
    # Prefer arm64 then x86_64 if possible; otherwise first slice.
    magic = _be_u32(data, 0)
    if magic in (FAT_MAGIC, FAT_CIGAM):
        nfat = _be_u32(data, 4)
        # fat_arch: cputype, cpusubtype, offset, size, align
        candidates = []
        off = 8
        for _ in range(nfat):
            cputype = _be_u32(data, off)
            offset = _be_u32(data, off + 8)
            size = _be_u32(data, off + 12)
            candidates.append((cputype, offset, size))
            off += 20
        # arm64 cputype is 0x0100000C, x86_64 is 0x01000007
        for want in (0x0100000C, 0x01000007):
            for cputype, offset, size in candidates:
                if cputype == want:
                    return data[offset:offset + size]
        cputype, offset, size = candidates[0]
        return data[offset:offset + size]

    if magic in (FAT_MAGIC_64, FAT_CIGAM_64):
        nfat = _be_u32(data, 4)
        # fat_arch_64: cputype, cpusubtype, offset(u64), size(u64), align(u32), reserved(u32)
        candidates = []
        off = 8
        for _ in range(nfat):
            cputype = _be_u32(data, off)
            offset = struct.unpack_from(">Q", data, off + 8)[0]
            size = struct.unpack_from(">Q", data, off + 16)[0]
            candidates.append((cputype, offset, size))
            off += 32
        for want in (0x0100000C, 0x01000007):
            for cputype, offset, size in candidates:
                if cputype == want:
                    return data[int(offset):int(offset + size)]
        cputype, offset, size = candidates[0]
        return data[int(offset):int(offset + size)]

    return data


def _find_code_signature_region(macho: bytes) -> Tuple[int, int]:
    magic = _le_u32(macho, 0)
    if magic in (MH_CIGAM, MH_CIGAM_64):
        raise SigScanError("Big-endian Mach-O not supported in this scanner.")

    if magic == MH_MAGIC_64:
        header_size = 32
        ncmds = _le_u32(macho, 16)
        off = header_size
    elif magic == MH_MAGIC:
        header_size = 28
        ncmds = _le_u32(macho, 16)
        off = header_size
    else:
        raise SigScanError("Not a Mach-O file.")

    for _ in range(ncmds):
        cmd = _le_u32(macho, off)
        cmdsize = _le_u32(macho, off + 4)
        if cmd == LC_CODE_SIGNATURE:
            dataoff = _le_u32(macho, off + 8)
            datasize = _le_u32(macho, off + 12)
            return dataoff, datasize
        off += cmdsize

    raise SigScanError("LC_CODE_SIGNATURE not found.")


def _extract_superblob(code_sig: bytes) -> Tuple[Optional[bytes], Optional[bytes]]:
    # returns (cms_der, entitlements_plist_bytes)
    if len(code_sig) < 12:
        raise SigScanError("Code signature blob too small.")
    magic = _be_u32(code_sig, 0)
    if magic != CSMAGIC_EMBEDDED_SIGNATURE:
        raise SigScanError(f"Unexpected signature magic: 0x{magic:08x}")

    length = _be_u32(code_sig, 4)
    count = _be_u32(code_sig, 8)
    if length > len(code_sig):
        length = len(code_sig)

    cms = None
    ent = None
    idx_off = 12
    for _ in range(count):
        slot_type = _be_u32(code_sig, idx_off)
        blob_off = _be_u32(code_sig, idx_off + 4)
        idx_off += 8
        if blob_off + 8 > len(code_sig):
            continue
        blob_magic = _be_u32(code_sig, blob_off)
        blob_len = _be_u32(code_sig, blob_off + 4)
        blob = code_sig[blob_off:blob_off + blob_len]
        if blob_magic == CSMAGIC_BLOBWRAPPER:
            cms = blob[8:]
        elif blob_magic == CSMAGIC_ENTITLEMENTS:
            ent = blob[8:]
    return cms, ent


def extract_cms_and_entitlements(executable_path: Path) -> Tuple[bytes, Optional[dict]]:
    data = executable_path.read_bytes()
    macho = _slice_from_fat(data)
    dataoff, datasize = _find_code_signature_region(macho)
    code_sig = macho[dataoff:dataoff + datasize]
    cms, ent_bytes = _extract_superblob(code_sig)
    if not cms:
        raise SigScanError("CMS signature not found.")

    entitlements = None
    if ent_bytes:
        # entitlements blob is usually a plist (xml/binary). Try parsing safely.
        try:
            entitlements = plistlib.loads(ent_bytes)
            if not isinstance(entitlements, dict):
                entitlements = None
        except Exception:
            entitlements = None

    return cms, entitlements


def _run(cmd: List[str], input_bytes: Optional[bytes] = None) -> Tuple[int, str, str]:
    p = subprocess.run(
        cmd,
        input=input_bytes,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        check=False,
    )
    return p.returncode, p.stdout.decode("utf-8", errors="replace"), p.stderr.decode("utf-8", errors="replace")


def _team_id_from_entitlements(ent: Optional[dict]) -> Optional[str]:
    if not ent:
        return None
    v = ent.get("com.apple.developer.team-identifier")
    if isinstance(v, str) and re.fullmatch(r"[A-Z0-9]{10}", v):
        return v
    appid = ent.get("application-identifier")
    if isinstance(appid, str) and "." in appid:
        prefix = appid.split(".", 1)[0]
        if re.fullmatch(r"[A-Z0-9]{10}", prefix):
            return prefix
    return None


def cert_info_from_cms(cms_der: bytes) -> Tuple[Optional[str], bool, bool, str]:
    # Returns (team_id, has_intermediate_626, has_leaf_613, debug_text)
    # Write CMS to openssl, extract certificates, then inspect.
    rc, out, err = _run(["openssl", "pkcs7", "-inform", "DER", "-print_certs"], input_bytes=cms_der)
    if rc != 0 or "BEGIN CERTIFICATE" not in out:
        raise SigScanError("OpenSSL could not parse PKCS7 certificates. " + (err.strip() or out.strip()))

    pem = out
    certs = re.findall(r"-----BEGIN CERTIFICATE-----(?:.|\n)+?-----END CERTIFICATE-----", pem)
    if not certs:
        raise SigScanError("No certificates found in signature.")

    # Inspect each cert with openssl x509 -text
    texts: List[str] = []
    subjects: List[str] = []
    for c in certs:
        rc2, out2, err2 = _run(["openssl", "x509", "-text", "-noout"], input_bytes=c.encode("utf-8"))
        t = out2 + "\n" + err2
        texts.append(t)
        m = re.search(r"Subject:.*", t)
        subjects.append(m.group(0) if m else "")

    # Team ID: usually OU=XXXXXXXXXX in leaf subject; else from any subject
    team_id = None
    for subj in subjects:
        m = re.search(r"OU\s*=\s*([A-Z0-9]{10})", subj)
        if m:
            team_id = m.group(1)
            break
    if not team_id:
        # fallback: search anywhere in subjects
        for subj in subjects:
            m = re.search(r"OU=([A-Z0-9]{10})", subj)
            if m:
                team_id = m.group(1)
                break

    # OID checks (best-effort)
    has_613 = any("1.2.840.113635.100.6.1.13" in t for t in texts)
    has_626 = any("1.2.840.113635.100.6.2.6" in t for t in texts)

    debug = "\n".join(subjects[:3])
    return team_id, has_626, has_613, debug


def requirement_variants(bundle_id: str, team_id: Optional[str], has_626: bool, has_613: bool) -> Dict[str, Optional[str]]:
    minimal = f'identifier "{bundle_id}"'

    if not team_id:
        return {"minimal": minimal, "standard": None, "strict": None}

    standard = f'identifier "{bundle_id}" and anchor apple generic and certificate leaf[subject.OU] = {team_id}'

    strict = None
    if has_626 and has_613:
        strict = (
            f'identifier "{bundle_id}" and anchor apple generic '
            f'and certificate 1[field.1.2.840.113635.100.6.2.6] /* exists */ '
            f'and certificate leaf[field.1.2.840.113635.100.6.1.13] /* exists */ '
            f'and certificate leaf[subject.OU] = {team_id}'
        )

    return {"minimal": minimal, "standard": standard, "strict": strict}


def scan_app_bundle(app_path: Path) -> Tuple[str, Optional[str], Optional[str], Optional[str], Dict[str, Optional[str]], List[str]]:
    errors: List[str] = []
    name = app_path.stem
    info_plist = app_path / "Contents" / "Info.plist"
    bundle_id = None
    exec_path = None

    if info_plist.exists():
        try:
            info = plistlib.loads(info_plist.read_bytes())
            if isinstance(info, dict):
                bundle_id = info.get("CFBundleIdentifier") or info.get("CFBundleBundleIdentifier")
                name = info.get("CFBundleDisplayName") or info.get("CFBundleName") or name
                exe = info.get("CFBundleExecutable")
                if isinstance(exe, str) and exe:
                    ep = app_path / "Contents" / "MacOS" / exe
                    if ep.exists():
                        exec_path = str(ep)
        except Exception as e:
            errors.append(f"Info.plist parse failed: {e}")
    else:
        errors.append("Info.plist not found.")

    if not bundle_id:
        errors.append("Bundle identifier not found.")
        bundle_id = None

    team_id = None
    has_626 = False
    has_613 = False

    if exec_path:
        try:
            cms, ent = extract_cms_and_entitlements(Path(exec_path))
            team_id = _team_id_from_entitlements(ent)
            try:
                team_from_cert, has_626, has_613, _dbg = cert_info_from_cms(cms)
                if not team_id and team_from_cert:
                    team_id = team_from_cert
            except Exception as e:
                errors.append(f"Certificate parse failed: {e}")
        except Exception as e:
            errors.append(f"Signature extraction failed: {e}")
    else:
        errors.append("Executable not found (Contents/MacOS/<CFBundleExecutable>).")


    reqs = {"minimal": None, "standard": None, "strict": None}
    if bundle_id:
        reqs = requirement_variants(bundle_id, team_id, has_626, has_613)

    return name, bundle_id, team_id, exec_path, reqs, errors
