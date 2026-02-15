import type { PppcProfileInput, ScannedApp, ServiceMeta } from './types'

export type MobileconfigImportResult = {
  profile: {
    display_name: string
    identifier_prefix: string
    organization?: string | null
    description?: string | null
    use_authorization: boolean
    apps: Array<{
      app_name?: string | null
      identifier: string
      identifier_type: 'bundleID' | 'path'
      code_requirement: string
      static_code: boolean
      permissions: Record<string, any>
      comments: Record<string, string>
      apple_events_receivers: Array<{
        identifier: string
        identifier_type: 'bundleID' | 'path'
        code_requirement: string
      }>
    }>
  }
  needs_format: boolean
  formatted_xml?: string | null
  warnings: string[]
}

async function fetchOK(url: string, opts?: RequestInit): Promise<Response> {
  const res = await fetch(url, opts)
  if (!res.ok) {
    const txt = await res.text().catch(() => '')
    throw new Error(txt || `${res.status} ${res.statusText}`)
  }
  return res
}

export async function fetchServices(): Promise<ServiceMeta[]> {
  const res = await fetchOK('/api/services')
  const data = await res.json().catch(() => ({}))
  // backend returns { services: [...] }
  return Array.isArray(data) ? data : (data.services ?? [])
}

export async function scanInstaller(file: File): Promise<{ apps: ScannedApp[]; logs: string }> {
  const form = new FormData()
  form.append('file', file)
  const res = await fetchOK('/api/installer/scan', { method: 'POST', body: form })
  return res.json()
}

export async function importMobileconfig(xml: string): Promise<MobileconfigImportResult> {
  const res = await fetchOK('/api/mobileconfig/import', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ xml }),
  })
  return res.json()
}

export async function preview(payload: PppcProfileInput): Promise<{ filename: string; xml: string }> {
  const res = await fetchOK('/api/preview', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  return res.json()
}

// /api/generate returns the mobileconfig as a file response (not JSON)
export async function generate(payload: PppcProfileInput): Promise<{ filename: string; blob: Blob }> {
  const res = await fetchOK('/api/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })

  const cd = res.headers.get('Content-Disposition') || ''
  const match = cd.match(/filename="?([^"]+)"?/i)
  const filename = match?.[1] || 'pppc.mobileconfig'
  const blob = await res.blob()
  return { filename, blob }
}
