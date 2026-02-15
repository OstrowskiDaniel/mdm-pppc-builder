export type IdentifierType = 'bundleID' | 'path'
export type Policy = 'unset' | 'allow' | 'deny' | 'allow_std_user'

export type AppleEventReceiver = {
  identifier: string
  identifier_type: IdentifierType
  code_requirement: string
}

export type AppConfig = {
  app_name?: string
  identifier: string
  identifier_type: IdentifierType
  code_requirement: string
  static_code: boolean
  permissions: Record<string, Policy>
  comments: Record<string, string>
  apple_events_receivers: AppleEventReceiver[]
}

export type PppcProfileInput = {
  display_name: string
  identifier_prefix: string
  organization?: string
  description?: string
  use_authorization: boolean
  apps: AppConfig[]
}

export type ServiceMeta = {
  key: string
  label: string
  group: string
  restriction: 'allow_deny' | 'deny_only' | 'deny_or_std_user'
  note: string
  tier: 'basic' | 'advanced'
}

export type RequirementOptions = {
  minimal?: string | null
  standard?: string | null
  strict?: string | null
}

export type ScannedApp = {
  /** Optional stable key used by the UI (e.g. for custom/manual identifiers). */
  key?: string | null
  name: string
  kind: 'app' | 'xpc' | 'appex' | 'framework' | 'binary' | string
  bundle_id?: string | null
  team_id?: string | null
  app_path: string
  exec_path?: string | null
  installed_path?: string | null
  requirements: RequirementOptions
  errors: string[]
}
