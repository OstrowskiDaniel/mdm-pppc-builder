from __future__ import annotations

import os
import shutil
import subprocess
import tempfile
from pathlib import Path
from typing import List, Tuple, Optional, Dict, Iterable

import plistlib

from .schemas import ScannedApp, RequirementOptions
from .sigscan import extract_cms_and_entitlements, cert_info_from_cms, requirement_variants, SigScanError


def _run(cmd: List[str], cwd: Path | None = None) -> Tuple[int, str, str]:
    p = subprocess.run(cmd, cwd=str(cwd) if cwd else None, stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=False)
    return p.returncode, p.stdout.decode("utf-8", errors="replace"), p.stderr.decode("utf-8", errors="replace")


def _extract_zip(src: Path, dst: Path, logs: List[str]) -> None:
    import zipfile
    with zipfile.ZipFile(src, 'r') as z:
        z.extractall(dst)
    logs.append(f"ZIP extracted to {dst}")


def _extract_dmg(src: Path, dst: Path, logs: List[str]) -> None:
    # Best-effort using 7z (supports many HFS+ DMGs).
    rc, out, err = _run(["7z", "x", str(src), f"-o{dst}", "-y"])
    if out.strip():
        logs.append(out.strip())
    if err.strip():
        logs.append(err.strip())
    if rc != 0:
        raise RuntimeError("7z failed to extract DMG (some APFS DMGs cannot be extracted on Linux).")


def _extract_pkg(src: Path, dst: Path, logs: List[str]) -> None:
    # Use bsdtar (libarchive) to extract xar-based PKG.
    rc, out, err = _run(["bsdtar", "-xf", str(src), "-C", str(dst)])
    if out.strip():
        logs.append(out.strip())
    if err.strip():
        logs.append(err.strip())
    if rc != 0:
        raise RuntimeError("bsdtar failed to extract PKG (xar)")

    # Extract Payloads if present
    payloads = list(dst.rglob("Payload"))
    for p in payloads:
        payload_out = dst / (p.parent.name + "_payload")
        payload_out.mkdir(parents=True, exist_ok=True)
        rc2, out2, err2 = _run(["bsdtar", "-xf", str(p), "-C", str(payload_out)])
        if out2.strip():
            logs.append(out2.strip())
        if err2.strip():
            logs.append(err2.strip())
        # ignore per-payload errors: some payloads may be non-archives
    logs.append(f"Found {len(payloads)} Payload file(s)")


def _find_pkgs(root: Path) -> List[Path]:
    pkgs: List[Path] = []
    for p in root.rglob("*.pkg"):
        if p.is_file():
            pkgs.append(p)
    pkgs.sort(key=lambda x: str(x))
    return pkgs


def _extract_nested_pkgs(search_roots: List[Path], logs: List[str], depth: int = 2) -> List[Path]:
    # Extract nested pkgs we find into extra roots, up to depth.
    extracted_roots: List[Path] = []
    seen: set[str] = set()

    for d in range(depth):
        newly_found: List[Path] = []
        for r in (search_roots + extracted_roots):
            for pkg in _find_pkgs(r):
                sp = str(pkg)
                if sp in seen:
                    continue
                seen.add(sp)
                newly_found.append(pkg)

        if not newly_found:
            break

        for pkg in newly_found:
            out = pkg.parent / (pkg.stem + "_nested_extract")
            out.mkdir(parents=True, exist_ok=True)
            try:
                _extract_pkg(pkg, out, logs)
                extracted_roots.append(out)
                logs.append(f"Nested PKG extracted: {pkg.name}")
            except Exception as e:
                logs.append(f"Nested PKG extraction failed ({pkg.name}): {e}")

    return extracted_roots


def _bundle_info(bundle_path: Path) -> Tuple[str, Optional[str], Optional[str]]:
    # returns (name, bundle_id, executable_relpath)
    info_candidates = [
        bundle_path / "Contents" / "Info.plist",
        bundle_path / "Info.plist",
        bundle_path / "Resources" / "Info.plist",
    ]
    info_plist = next((p for p in info_candidates if p.exists()), None)
    name = bundle_path.stem
    bundle_id = None
    exec_name = None

    if info_plist:
        try:
            info = plistlib.loads(info_plist.read_bytes())
            if isinstance(info, dict):
                bundle_id = info.get("CFBundleIdentifier") or info.get("CFBundleBundleIdentifier")
                name = info.get("CFBundleDisplayName") or info.get("CFBundleName") or name
                exec_name = info.get("CFBundleExecutable")
        except Exception:
            pass

    exec_rel = None
    if isinstance(exec_name, str) and exec_name:
        # try common locations
        candidates = [
            Path("Contents/MacOS") / exec_name,
            Path("MacOS") / exec_name,
            Path(exec_name),
            Path("Versions/A") / exec_name,  # frameworks
        ]
        for c in candidates:
            if (bundle_path / c).exists():
                exec_rel = str(c)
                break

    return name, bundle_id, exec_rel


def _is_macho(p: Path) -> bool:
    try:
        with p.open("rb") as f:
            head = f.read(4)
        if len(head) < 4:
            return False
        v = int.from_bytes(head, "big")
        # fat + mach-o magics (big endian read catches CAFEBABE)
        if v in (0xCAFEBABE, 0xCAFEBABF, 0xFEEDFACE, 0xFEEDFACF):
            return True
        # little-endian mach-o magics (reverse for CIGAM)
        v2 = int.from_bytes(head, "little")
        if v2 in (0xFEEDFACE, 0xFEEDFACF, 0xCEFAEDFE, 0xCFFAEDFE, 0xBEBAFECA, 0xBFBAFECA):
            return True
        return False
    except Exception:
        return False


def _installed_path_from_payload(payload_root: Path, file_path: Path) -> Optional[str]:
    # payload_root is ..._payload dir, file_path inside it; produce "/Applications/..." like path
    try:
        rel = file_path.relative_to(payload_root)
    except Exception:
        return None
    # bsdtar extraction often includes leading "."
    parts = [p for p in rel.parts if p not in (".", "")]
    if not parts:
        return None
    return "/" + "/".join(parts)


def _scan_executable(exe: Path) -> Tuple[Optional[str], bool, bool, List[str]]:
    errors: List[str] = []
    team_id = None
    has_626 = False
    has_613 = False
    try:
        cms, ent = extract_cms_and_entitlements(exe)
        # try entitlements for team
        if isinstance(ent, dict):
            v = ent.get("com.apple.developer.team-identifier")
            if isinstance(v, str):
                team_id = v
            else:
                appid = ent.get("application-identifier")
                if isinstance(appid, str) and "." in appid:
                    team_id = appid.split(".", 1)[0]
        # certificates
        try:
            team_from_cert, has_626, has_613, _dbg = cert_info_from_cms(cms)
            if not team_id and team_from_cert:
                team_id = team_from_cert
        except Exception as e:
            errors.append(f"Certificate parse failed: {e}")
    except SigScanError as e:
        errors.append(str(e))
    except Exception as e:
        errors.append(f"Signature extraction failed: {e}")
    return team_id, has_626, has_613, errors


def _scan_bundle(bundle: Path, kind: str, payload_root: Optional[Path] = None) -> ScannedApp:
    name, bundle_id, exec_rel = _bundle_info(bundle)
    errors: List[str] = []
    exe_path = None
    installed = None

    if exec_rel:
        exe_path = bundle / exec_rel

    team_id = None
    has_626 = False
    has_613 = False
    if exe_path and exe_path.exists():
        team_id, has_626, has_613, errs = _scan_executable(exe_path)
        errors.extend(errs)
    else:
        errors.append("Executable not found in bundle.")

    reqs = {"minimal": None, "standard": None, "strict": None}
    if bundle_id:
        reqs = requirement_variants(bundle_id, team_id, has_626, has_613)

    if payload_root is not None:
        # Map bundle root to installed path (for reference only)
        installed = _installed_path_from_payload(payload_root, bundle)
        # Prefer mapping to /Applications/*.app style even if we later use bundle id
    return ScannedApp(
        name=name,
        kind=kind,
        bundle_id=bundle_id,
        team_id=team_id,
        app_path=str(bundle),
        exec_path=str(exe_path) if exe_path else None,
        installed_path=installed,
        requirements=RequirementOptions(**reqs),
        errors=errors,
    )


def _scan_binary(bin_path: Path, payload_root: Optional[Path] = None) -> ScannedApp:
    # Path-based identifier: only useful when payload_root is known (to derive installed path)
    errors: List[str] = []
    team_id, has_626, has_613, errs = _scan_executable(bin_path)
    errors.extend(errs)
    installed = _installed_path_from_payload(payload_root, bin_path) if payload_root else None
    name = bin_path.name

    # For binaries, we cannot reliably produce bundle-id based requirement; we can still offer team-id based requirements.
    reqs = {"minimal": None, "standard": None, "strict": None}
    if team_id:
        # minimal isn't meaningful for a binary (no identifier); provide standard/strict "anchor+team" requirements.
        reqs["standard"] = f'anchor apple generic and certificate leaf[subject.OU] = {team_id}'
        reqs["strict"] = (
            f'anchor apple generic '
            f'and certificate 1[field.1.2.840.113635.100.6.2.6] /* exists */ '
            f'and certificate leaf[field.1.2.840.113635.100.6.1.13] /* exists */ '
            f'and certificate leaf[subject.OU] = {team_id}'
        )
    return ScannedApp(
        name=name,
        kind="binary",
        bundle_id=None,
        team_id=team_id,
        app_path=str(bin_path),
        exec_path=str(bin_path),
        installed_path=installed,
        requirements=RequirementOptions(**reqs),
        errors=errors,
    )


def _find_bundles(root: Path) -> List[Tuple[str, Path]]:
    kinds = [
        ("app", "*.app"),
        ("xpc", "*.xpc"),
        ("appex", "*.appex"),
        ("framework", "*.framework"),
    ]
    found: List[Tuple[str, Path]] = []
    for kind, pat in kinds:
        for p in root.rglob(pat):
            if p.is_dir():
                found.append((kind, p))
    # sort by path length then name
    found.sort(key=lambda t: (len(str(t[1])), str(t[1])))
    return found


def _dedupe_nested(paths: List[Tuple[str, Path]]) -> List[Tuple[str, Path]]:
    """De-dupe nested bundles.

    We *keep* nested .app bundles (helper apps inside a main app bundle), because many vendors ship
    separate helper apps (e.g. Firefox plugin-container/updater/crashreporter) that need their own PPPC rules.

    We still drop nested non-app bundles (frameworks/xpc/appex) that live inside an app bundle to avoid
    overwhelming the UI by default.
    """
    out: List[Tuple[str, Path]] = []
    for kind, p in paths:
        # If this item is inside an already-kept parent bundle, skip it *unless* it's an .app
        if kind != "app" and any(str(p).startswith(str(parent) + os.sep) for _, parent in out):
            continue
        out.append((kind, p))
    return out


def scan_installer(file_path: Path) -> Tuple[List[ScannedApp], str]:
    logs: List[str] = []
    ext = file_path.suffix.lower()

    with tempfile.TemporaryDirectory(prefix="pppc_scan_") as td:
        td_path = Path(td)
        extract_root = td_path / "extract"
        extract_root.mkdir(parents=True, exist_ok=True)

        try:
            if ext == ".zip":
                _extract_zip(file_path, extract_root, logs)
                search_roots = [extract_root]
            elif ext == ".dmg":
                _extract_dmg(file_path, extract_root, logs)
                search_roots = [extract_root]
                # also extract pkgs found in dmg
                nested = _extract_nested_pkgs(search_roots, logs, depth=2)
                search_roots.extend(nested)
            elif ext == ".pkg":
                _extract_pkg(file_path, extract_root, logs)
                search_roots = [extract_root]
                nested = _extract_nested_pkgs(search_roots, logs, depth=2)
                search_roots.extend(nested)
            else:
                raise RuntimeError("Unsupported file type. Upload .dmg, .pkg, or .zip")
        except Exception as e:
            logs.append(f"Extraction failed: {e}")
            return [], "\n".join([l for l in logs if l])

        # find bundles and scan
        scanned: List[ScannedApp] = []
        bundle_count = 0
        for r in search_roots:
            bundles = _dedupe_nested(_find_bundles(r))
            bundle_count += len(bundles)
            # Try to detect if this root contains extracted payload
            payload_roots = [p for p in r.rglob("*_payload") if p.is_dir()]
            payload_root = payload_roots[0] if payload_roots else None

            for kind, b in bundles:
                scanned.append(_scan_bundle(b, kind=kind, payload_root=payload_root))

        logs.append(f"Found {bundle_count} bundle(s) (*.app/*.xpc/*.appex/*.framework)")

        # also scan binaries inside payload roots (CLI tools / daemons), but we still return them and let UI hide by default
        binary_count = 0
        for r in search_roots:
            for payload_root in [p for p in r.rglob("*_payload") if p.is_dir()]:
                # Heuristic: scan small-ish Mach-O files outside of bundles
                for fp in payload_root.rglob("*"):
                    if not fp.is_file():
                        continue
                    if fp.suffix.lower() in (".dylib", ".a"):
                        continue
                    if any(part.endswith((".app", ".xpc", ".appex", ".framework")) for part in fp.parts):
                        continue
                    try:
                        if fp.stat().st_size > 80 * 1024 * 1024:
                            continue
                    except Exception:
                        continue
                    if _is_macho(fp):
                        scanned.append(_scan_binary(fp, payload_root=payload_root))
                        binary_count += 1
                        if binary_count >= 120:
                            logs.append("Binary scan limit reached (120).")
                            break
                if binary_count >= 120:
                    break

        if binary_count:
            logs.append(f"Scanned {binary_count} Mach-O binaries in PKG payload(s)")

        # Limit overall results for safety/UI
        if len(scanned) > 250:
            logs.append(f"Result set truncated: {len(scanned)} -> 250")
            scanned = scanned[:250]

        return scanned, "\n".join([l for l in logs if l])
