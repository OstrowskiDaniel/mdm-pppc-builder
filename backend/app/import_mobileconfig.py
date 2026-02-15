from __future__ import annotations

import plistlib
from typing import Any, Dict, List, Tuple

from fastapi import HTTPException

from .schemas import (
    IdentifierType,
    ImportAppConfig,
    ImportAppleEventReceiver,
    ImportProfile,
    MobileconfigImportResult,
    Policy,
)


def _require(cond: bool, msg: str) -> None:
    if not cond:
        raise HTTPException(status_code=422, detail=msg)


def _policy_from_rule(rule: Dict[str, Any]) -> Tuple[Policy, bool]:
    """Return (policy, used_authorization)."""
    if "Authorization" in rule:
        auth = str(rule.get("Authorization") or "")
        if auth == "Allow":
            return "allow", True
        if auth == "Deny":
            return "deny", True
        if auth == "AllowStandardUserToSetSystemService":
            return "allow_std_user", True
        return "unset", True

    if "Allowed" in rule:
        allowed = bool(rule.get("Allowed"))
        return ("allow" if allowed else "deny"), False

    return "unset", False


def _looks_unformatted(xml: str) -> bool:
    # Heuristic: if it's basically a single long line, offer to reformat.
    lines = [ln for ln in xml.splitlines() if ln.strip()]
    if len(lines) <= 6:
        return True
    # If the average line is extremely long, it's likely minified.
    avg = sum(len(ln) for ln in lines) / max(len(lines), 1)
    return avg > 260


def parse_mobileconfig_xml(xml: str) -> MobileconfigImportResult:
    raw = (xml or "").strip()
    _require(raw != "", "No content provided.")

    # plistlib can parse bytes or str; use bytes for safety.
    try:
        data = plistlib.loads(raw.encode("utf-8"))
    except Exception as e:
        raise HTTPException(status_code=422, detail=f"Not a valid .mobileconfig/plist XML: {e}")

    _require(isinstance(data, dict), "Expected a plist dictionary at the root.")

    payloads = data.get("PayloadContent")
    _require(isinstance(payloads, list), "This plist does not look like a configuration profile (missing PayloadContent).")

    pppc_payload = None
    for p in payloads:
        if isinstance(p, dict) and p.get("PayloadType") == "com.apple.TCC.configuration-profile-policy":
            pppc_payload = p
            break

    _require(pppc_payload is not None, "No PPPC/TCC payload found (PayloadType com.apple.TCC.configuration-profile-policy).")

    services = pppc_payload.get("Services")
    _require(isinstance(services, dict), "PPPC payload is missing Services.")

    warnings: List[str] = []

    # Metadata
    display_name = str(data.get("PayloadDisplayName") or data.get("PayloadDescription") or "Imported PPPC")
    organization = (data.get("PayloadOrganization") or None)
    description = (data.get("PayloadDescription") or None)

    identifier_prefix = None
    pid_pppc = pppc_payload.get("PayloadIdentifier")
    pid_profile = data.get("PayloadIdentifier")
    for pid in (pid_pppc, pid_profile):
        if isinstance(pid, str):
            if ".pppc." in pid:
                identifier_prefix = pid.split(".pppc.")[0]
                break
            if ".profile." in pid:
                identifier_prefix = pid.split(".profile.")[0]
                break
    if not identifier_prefix:
        identifier_prefix = "com.company.intune"
        warnings.append("Could not infer identifier prefix; defaulted to com.company.intune")

    apps_by_key: Dict[str, ImportAppConfig] = {}
    auth_count = 0
    allowed_count = 0

    for service_key, rules in services.items():
        if not isinstance(rules, list):
            continue
        for rule in rules:
            if not isinstance(rule, dict):
                continue

            ident = rule.get("Identifier")
            id_type = rule.get("IdentifierType")
            code_req = rule.get("CodeRequirement") or ""
            static_code = bool(rule.get("StaticCode") or False)

            if not isinstance(ident, str) or not ident.strip():
                warnings.append(f"{service_key}: skipped a rule with missing Identifier")
                continue

            if id_type not in ("bundleID", "path"):
                warnings.append(f"{service_key}: rule for {ident} has unknown IdentifierType; defaulted to bundleID")
                id_type = "bundleID"

            policy, used_auth = _policy_from_rule(rule)
            if used_auth:
                auth_count += 1
            elif "Allowed" in rule:
                allowed_count += 1

            key = f"{id_type}|{ident}|{code_req}|{'1' if static_code else '0'}"
            app = apps_by_key.get(key)
            if not app:
                app = ImportAppConfig(
                    app_name=None,
                    identifier=ident,
                    identifier_type=id_type,  # type: ignore[arg-type]
                    code_requirement=str(code_req),
                    static_code=static_code,
                    permissions={},
                    comments={},
                    apple_events_receivers=[],
                )
                apps_by_key[key] = app

            # Permissions
            if policy != "unset":
                prev = app.permissions.get(service_key)
                if prev and prev != policy:
                    warnings.append(f"{ident}: {service_key} has conflicting policies ({prev} vs {policy}); using {policy}.")
                app.permissions[service_key] = policy

            # Comments
            comment = rule.get("Comment")
            if isinstance(comment, str) and comment.strip() and service_key not in app.comments:
                app.comments[service_key] = comment.strip()

            # AppleEvents receivers
            if service_key == "AppleEvents":
                rid = rule.get("AEReceiverIdentifier")
                rtype = rule.get("AEReceiverIdentifierType")
                rreq = rule.get("AEReceiverCodeRequirement")
                if isinstance(rid, str) and isinstance(rtype, str) and isinstance(rreq, str):
                    if rtype not in ("bundleID", "path"):
                        warnings.append(f"AppleEvents: receiver for {ident} has unknown AEReceiverIdentifierType; defaulted to bundleID")
                        rtype = "bundleID"
                    app.apple_events_receivers.append(
                        ImportAppleEventReceiver(
                            identifier=rid,
                            identifier_type=rtype,  # type: ignore[arg-type]
                            code_requirement=rreq,
                        )
                    )
                else:
                    warnings.append(f"AppleEvents: {ident} rule missing receiver fields")

    apps = list(apps_by_key.values())
    apps.sort(key=lambda a: (a.identifier_type, a.identifier))

    use_authorization = auth_count >= allowed_count

    profile = ImportProfile(
        display_name=display_name,
        identifier_prefix=identifier_prefix,
        organization=str(organization) if isinstance(organization, str) else None,
        description=str(description) if isinstance(description, str) else None,
        use_authorization=use_authorization,
        apps=apps,
    )

    formatted_xml: str | None
    try:
        formatted_xml = plistlib.dumps(data, fmt=plistlib.FMT_XML, sort_keys=False).decode("utf-8")
    except Exception:
        formatted_xml = None

    return MobileconfigImportResult(
        profile=profile,
        needs_format=_looks_unformatted(raw),
        formatted_xml=formatted_xml,
        warnings=warnings,
    )
