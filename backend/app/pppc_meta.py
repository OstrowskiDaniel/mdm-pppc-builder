from __future__ import annotations

from typing import Dict, List, Literal, TypedDict

Restriction = Literal["allow_deny", "deny_only", "deny_or_std_user"]
Tier = Literal["basic", "advanced"]

class ServiceMeta(TypedDict):
    key: str
    label: str
    group: str
    restriction: Restriction
    note: str
    tier: Tier

# NOTE: Apple periodically evolves these keys. This list covers common PPPC/TCC services seen in the field.
# "basic" = shown by default. "advanced" = available behind Advanced toggle in UI.
SERVICES: List[ServiceMeta] = [
    # --- Basic (most common) ---
    {"key":"Accessibility","label":"Accessibility","group":"Security & input","restriction":"allow_deny","note":"Control the computer / accessibility APIs", "tier":"basic"},
    {"key":"SystemPolicyAllFiles","label":"Full Disk Access","group":"Files & folders","restriction":"allow_deny","note":"Access protected files across the system", "tier":"basic"},
    {"key":"ScreenCapture","label":"Screen Recording","group":"Security & input","restriction":"deny_or_std_user","note":"Cannot be granted by profile; deny or 'Let user decide' (macOS 11+)", "tier":"basic"},
    {"key":"ListenEvent","label":"Input Monitoring (ListenEvent)","group":"Security & input","restriction":"deny_or_std_user","note":"Cannot be granted by profile; deny or 'Let user decide' (macOS 11+)", "tier":"basic"},
    {"key":"Microphone","label":"Microphone","group":"Hardware","restriction":"deny_only","note":"Can be denied by profile; granting is not supported", "tier":"basic"},
    {"key":"Camera","label":"Camera","group":"Hardware","restriction":"deny_only","note":"Can be denied by profile; granting is not supported", "tier":"basic"},
    {"key":"BluetoothAlways","label":"Bluetooth","group":"Hardware","restriction":"allow_deny","note":"Bluetooth device access (macOS 11+)", "tier":"basic"},
    {"key":"AddressBook","label":"Contacts","group":"Personal data","restriction":"allow_deny","note":"Access Contacts data", "tier":"basic"},
    {"key":"Calendar","label":"Calendar","group":"Personal data","restriction":"allow_deny","note":"Access Calendar data", "tier":"basic"},
    {"key":"Photos","label":"Photos","group":"Personal data","restriction":"allow_deny","note":"Access Photos library", "tier":"basic"},
    {"key":"SystemPolicyDesktopFolder","label":"Desktop Folder","group":"Files & folders","restriction":"allow_deny","note":"Access Desktop", "tier":"basic"},
    {"key":"SystemPolicyDocumentsFolder","label":"Documents Folder","group":"Files & folders","restriction":"allow_deny","note":"Access Documents", "tier":"basic"},
    {"key":"SystemPolicyDownloadsFolder","label":"Downloads Folder","group":"Files & folders","restriction":"allow_deny","note":"Access Downloads", "tier":"basic"},
    {"key":"SystemPolicyNetworkVolumes","label":"Network Volumes","group":"Files & folders","restriction":"allow_deny","note":"Access network volumes", "tier":"basic"},
    {"key":"SystemPolicyRemovableVolumes","label":"Removable Volumes","group":"Files & folders","restriction":"allow_deny","note":"Access removable volumes", "tier":"basic"},
    {"key":"AppleEvents","label":"Apple Events","group":"Security & input","restriction":"allow_deny","note":"Allow/deny sending AppleEvents to specific receivers (requires receiver details)", "tier":"basic"},

    # --- Advanced (fuller matrix) ---
    {"key":"PostEvent","label":"Input Monitoring (PostEvent)","group":"Security & input","restriction":"allow_deny","note":"Allow posting CGEvents", "tier":"advanced"},
    {"key":"SystemPolicySysAdminFiles","label":"Admin Files","group":"Files & folders","restriction":"allow_deny","note":"Access admin-protected files (SysAdminFiles)", "tier":"advanced"},
    {"key":"DeveloperTool","label":"Developer Tools","group":"Other","restriction":"allow_deny","note":"Access to developer tools (varies by macOS)", "tier":"advanced"},
    {"key":"Location","label":"Location Services","group":"Other","restriction":"allow_deny","note":"Location access (if supported)", "tier":"advanced"},
    {"key":"Reminders","label":"Reminders","group":"Personal data","restriction":"allow_deny","note":"Access Reminders", "tier":"advanced"},
    {"key":"Motion","label":"Motion & Fitness","group":"Personal data","restriction":"allow_deny","note":"Access motion & fitness data (if supported)", "tier":"advanced"},
    {"key":"SpeechRecognition","label":"Speech Recognition","group":"Personal data","restriction":"allow_deny","note":"Access speech recognition", "tier":"advanced"},
    {"key":"SystemPolicyKernelExtensions","label":"Kernel Extensions","group":"Other","restriction":"allow_deny","note":"Legacy Kext approvals (macOS 10.13-10.15 era)", "tier":"advanced"},
    {"key":"SystemPolicyAppBundles","label":"App Management","group":"Other","restriction":"allow_deny","note":"App bundle management (varies)", "tier":"advanced"},
    {"key":"SystemPolicyManagedClients","label":"Managed Clients","group":"Other","restriction":"allow_deny","note":"Managed client access (varies)", "tier":"advanced"},
    {"key":"FileProviderPresence","label":"File Provider Presence","group":"Files & folders","restriction":"allow_deny","note":"File Provider presence access (if supported)", "tier":"advanced"},
    {"key":"MediaLibrary","label":"Media Library","group":"Personal data","restriction":"allow_deny","note":"Access Media Library", "tier":"advanced"},
    {"key":"Siri","label":"Siri","group":"Personal data","restriction":"allow_deny","note":"Siri access (if supported)", "tier":"advanced"},
    {"key":"SystemPolicyBluetooth","label":"Legacy Bluetooth","group":"Hardware","restriction":"allow_deny","note":"Legacy Bluetooth permission (older macOS)", "tier":"advanced"},
]

def service_index() -> Dict[str, ServiceMeta]:
    return {s["key"]: s for s in SERVICES}
