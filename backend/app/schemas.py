from __future__ import annotations

from typing import Dict, List, Literal, Optional
from pydantic import BaseModel, Field

IdentifierType = Literal["bundleID", "path"]
Policy = Literal["unset", "allow", "deny", "allow_std_user"]


class AppleEventReceiver(BaseModel):
    identifier: str = Field(..., min_length=1)
    identifier_type: IdentifierType
    code_requirement: str = Field(..., min_length=1)


class AppConfig(BaseModel):
    app_name: Optional[str] = None
    identifier: str = Field(..., min_length=1)
    identifier_type: IdentifierType
    code_requirement: str = Field(..., min_length=1)
    static_code: bool = False
    permissions: Dict[str, Policy] = Field(default_factory=dict)
    comments: Dict[str, str] = Field(default_factory=dict)
    apple_events_receivers: List[AppleEventReceiver] = Field(default_factory=list)


class PppcProfileInput(BaseModel):
    display_name: str = Field(..., min_length=1)
    identifier_prefix: str = Field(..., min_length=3)
    organization: Optional[str] = None
    description: Optional[str] = None
    use_authorization: bool = True
    apps: List[AppConfig] = Field(default_factory=list)


class RequirementOptions(BaseModel):
    minimal: Optional[str] = None
    standard: Optional[str] = None
    strict: Optional[str] = None


class ScannedApp(BaseModel):
    # Optional stable key used by the UI (e.g. for custom/manual identifiers).
    key: Optional[str] = None
    name: str
    kind: str = "app"  # app, xpc, appex, framework, binary
    bundle_id: Optional[str] = None
    team_id: Optional[str] = None
    app_path: str
    exec_path: Optional[str] = None
    installed_path: Optional[str] = None
    requirements: RequirementOptions
    errors: List[str] = Field(default_factory=list)


class MobileconfigImportRequest(BaseModel):
    xml: str = Field(..., min_length=1)


class ImportAppleEventReceiver(BaseModel):
    identifier: str = Field(..., min_length=1)
    identifier_type: IdentifierType
    code_requirement: str = Field(default="")


class ImportAppConfig(BaseModel):
    app_name: Optional[str] = None
    identifier: str = Field(..., min_length=1)
    identifier_type: IdentifierType
    code_requirement: str = Field(default="")
    static_code: bool = False
    permissions: Dict[str, Policy] = Field(default_factory=dict)
    comments: Dict[str, str] = Field(default_factory=dict)
    apple_events_receivers: List[ImportAppleEventReceiver] = Field(default_factory=list)


class ImportProfile(BaseModel):
    display_name: str = Field(..., min_length=1)
    identifier_prefix: str = Field(..., min_length=1)
    organization: Optional[str] = None
    description: Optional[str] = None
    use_authorization: bool = True
    apps: List[ImportAppConfig] = Field(default_factory=list)


class MobileconfigImportResult(BaseModel):
    profile: ImportProfile
    needs_format: bool = False
    formatted_xml: Optional[str] = None
    warnings: List[str] = Field(default_factory=list)
