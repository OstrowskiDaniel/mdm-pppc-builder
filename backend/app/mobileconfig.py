from __future__ import annotations

import plistlib
import uuid
from typing import Any, Dict, List, Tuple

from fastapi import HTTPException

from .schemas import PppcProfileInput
from .pppc_meta import service_index


def _uuid() -> str:
    return str(uuid.uuid4())


def _require(cond: bool, msg: str) -> None:
    if not cond:
        raise HTTPException(status_code=422, detail=msg)


def _authorization_from_policy(policy: str) -> str:
    if policy == "allow":
        return "Allow"
    if policy == "deny":
        return "Deny"
    if policy == "allow_std_user":
        return "AllowStandardUserToSetSystemService"
    raise HTTPException(status_code=422, detail=f"Invalid policy: {policy}")


def _add_allow_or_auth(rule: Dict[str, Any], policy: str, use_authorization: bool, service_key: str) -> None:
    idx = service_index()
    meta = idx.get(service_key)
    if meta:
        if meta["restriction"] == "deny_only" and policy == "allow":
            raise HTTPException(status_code=422, detail=f"{service_key}: Apple does not allow granting this permission by profile (deny only).")
        if meta["restriction"] == "deny_or_std_user" and policy == "allow":
            raise HTTPException(status_code=422, detail=f"{service_key}: Apple does not allow granting this permission by profile (deny only).")

    if policy == "allow_std_user":
        _require(service_key in ("ListenEvent", "ScreenCapture"), "allow_std_user is only valid for ListenEvent and ScreenCapture.")
        rule["Authorization"] = "AllowStandardUserToSetSystemService"
        return

    if use_authorization:
        rule["Authorization"] = _authorization_from_policy(policy)
    else:
        rule["Allowed"] = (policy == "allow")


def build_pppc_services(profile: PppcProfileInput) -> Dict[str, Any]:
    _require(len(profile.apps) > 0, "Add at least one app.")
    services: Dict[str, List[Dict[str, Any]]] = {}

    for app in profile.apps:
        _require(app.identifier.strip() != "", "App identifier is required.")
        _require(app.code_requirement.strip() != "", "Code requirement is required.")

        for service_key, policy in (app.permissions or {}).items():
            if policy == "unset":
                continue

            base: Dict[str, Any] = {
                "Identifier": app.identifier,
                "IdentifierType": app.identifier_type,
                "CodeRequirement": app.code_requirement,
            }
            if app.static_code:
                base["StaticCode"] = True

            if service_key in (app.comments or {}):
                base["Comment"] = app.comments.get(service_key, "")

            if service_key == "AppleEvents":
                _require(len(app.apple_events_receivers) > 0, "AppleEvents is configured but no receiver was added.")
                for r in app.apple_events_receivers:
                    rr = dict(base)
                    rr["AEReceiverIdentifier"] = r.identifier
                    rr["AEReceiverIdentifierType"] = r.identifier_type
                    rr["AEReceiverCodeRequirement"] = r.code_requirement
                    _add_allow_or_auth(rr, policy, profile.use_authorization, service_key)
                    services.setdefault(service_key, []).append(rr)
            else:
                rule = dict(base)
                _add_allow_or_auth(rule, policy, profile.use_authorization, service_key)
                services.setdefault(service_key, []).append(rule)

    _require(len(services) > 0, "Select at least one permission (or configure AppleEvents receiver).")
    return services


def build_mobileconfig(profile: PppcProfileInput) -> Tuple[bytes, str]:
    services = build_pppc_services(profile)

    profile_uuid = _uuid()
    profile_identifier = f"{profile.identifier_prefix}.profile.{profile_uuid}"

    pppc_payload_uuid = _uuid()
    pppc_payload = {
        "PayloadType": "com.apple.TCC.configuration-profile-policy",
        "PayloadVersion": 1,
        "PayloadUUID": pppc_payload_uuid,
        "PayloadIdentifier": f"{profile.identifier_prefix}.pppc.{pppc_payload_uuid}",
        "PayloadDisplayName": "Privacy (PPPC)",
        "PayloadDescription": profile.display_name,
        "Services": services,
    }

    config: Dict[str, Any] = {
        "PayloadType": "Configuration",
        "PayloadVersion": 1,
        "PayloadUUID": profile_uuid,
        "PayloadIdentifier": profile_identifier,
        "PayloadDisplayName": profile.display_name,
        "PayloadDescription": profile.description or profile.display_name,
        "PayloadOrganization": profile.organization or "",
        "PayloadScope": "System",
        "PayloadContent": [pppc_payload],
    }

    xml_bytes = plistlib.dumps(config, fmt=plistlib.FMT_XML, sort_keys=False)
    safe = "".join(c for c in profile.display_name.strip() if c.isalnum() or c in (" ", "-", "_")).strip()
    filename = (safe or "pppc_profile").replace(" ", "_") + ".mobileconfig"
    return xml_bytes, filename
