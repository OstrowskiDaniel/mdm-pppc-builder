import React, { useEffect, useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import type { AppConfig, IdentifierType, Policy, ScannedApp, ServiceMeta, PppcProfileInput } from './types'
import { fetchServices, scanInstaller, generate, preview, importMobileconfig } from './api'
import { Download, Eye, Sparkle, Sun, Moon } from './ui/Icon'
import Stepper from './ui/Stepper'
import Tip from './ui/Tip'
import Toggle from './ui/Toggle'
import Tag from './ui/Tag'
import AppEditor from './components/AppEditor'
import { Segment } from './ui/Segment'
import DiffView from './ui/DiffView'
import { buildSideBySideDiff } from './ui/diff'

const ReceiverSchema = z.object({
  identifier: z.string().min(1),
  identifier_type: z.enum(['bundleID','path']),
  code_requirement: z.string().min(1),
})

const AppSchema = z.object({
  app_name: z.string().optional(),
  identifier: z.string().min(1),
  identifier_type: z.enum(['bundleID','path']),
  code_requirement: z.string().min(1),
  static_code: z.boolean().default(false),
  permissions: z.record(z.enum(['unset','allow','deny','allow_std_user'])).default({}),
  comments: z.record(z.string()).default({}),
  apple_events_receivers: z.array(ReceiverSchema).default([]),
})

const ProfileSchema = z.object({
  display_name: z.string().min(1),
  identifier_prefix: z.string().min(1),
  organization: z.string().optional(),
  description: z.string().optional(),
  use_authorization: z.boolean().default(true),
  apps: z.array(AppSchema).default([]),
})

type ProfileForm = z.infer<typeof ProfileSchema>

type SelectedConfig = {
  id: string // stable key for selection: bundle_id or installed_path or app_path fallback
  scanned: ScannedApp
  enabled: boolean
  app: AppConfig
}

function helperish(bundleId: string): boolean {
  return /\.(updater|helper|helpers|plugin|plugincontainer|agent|daemon|service|launcher|crashreporter)$/i.test(bundleId)
}

function baseId(bundleId: string): string {
  const parts = bundleId.split('.')
  if (parts.length <= 2) return bundleId
  if (helperish(bundleId)) return parts.slice(0, -1).join('.')
  return bundleId
}

function makeConfigFromScan(a: ScannedApp): AppConfig {
  const idType: IdentifierType = a.bundle_id ? 'bundleID' : 'path'
  const identifier = (a.bundle_id || a.installed_path || a.exec_path || a.app_path) as string
  // Strict default if present; fallback otherwise (still requires manual if empty)
  const req = (a.requirements.strict || a.requirements.standard || a.requirements.minimal || '') as string
  return {
    app_name: a.name,
    identifier_type: idType,
    identifier,
    code_requirement: req,
    static_code: false,
    permissions: {},
    comments: {},
    apple_events_receivers: [],
  }
}

function countConfigured(app: AppConfig): number {
  return Object.values(app.permissions ?? {}).filter((v) => v !== 'unset').length
}

function policyLabel(p: Policy): string {
  if (p === 'allow') return 'Allow'
  if (p === 'deny') return 'Deny'
  if (p === 'allow_std_user') return 'Allow (Std user can change)'
  return 'Unset'
}

export default function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      const t = localStorage.getItem('pppc_theme')
      return t === 'light' ? 'light' : 'dark'
    } catch {
      return 'dark'
    }
  })

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try {
      localStorage.setItem('pppc_theme', theme)
    } catch {
      // ignore
    }
  }, [theme])

  const steps = [
    { title: 'Upload', subtitle: 'Upload a DMG/PKG/ZIP and scan identifiers.' },
    { title: 'Select', subtitle: 'Choose which identifiers you want to configure.' },
    { title: 'Configure', subtitle: 'Set permissions per identifier (simple/advanced).' },
    { title: 'Export', subtitle: 'Review and download a single .mobileconfig.' },
  ]

  // Configure-step view options
  const [showAdvancedServices, setShowAdvancedServices] = useState(false)

  const [services, setServices] = useState<ServiceMeta[]>([])
  const serviceByKey = useMemo(() => Object.fromEntries(services.map((s) => [s.key, s] as const)), [services])
  const servicesForEditor = useMemo(
    () => services.filter((s) => (showAdvancedServices ? true : s.tier === 'basic')),
    [services, showAdvancedServices]
  )

  const [scanBusy, setScanBusy] = useState(false)
  const [scanErr, setScanErr] = useState('')
  const [scanLogs, setScanLogs] = useState('')

  // Step 1: import existing profile
  const [importBusy, setImportBusy] = useState(false)
  const [importErr, setImportErr] = useState('')
  const [importWarnings, setImportWarnings] = useState<string[]>([])
  // Preserve the user's uploaded import EXACTLY as provided.
  // (We still parse/normalize internally, but the "View imported XML" panel must show the original bytes-as-text.)
  const [importXmlRaw, setImportXmlRaw] = useState('')
  // A normalized/pretty copy from the backend (used only for optional comparison/readability).
  const [importXmlNormalized, setImportXmlNormalized] = useState('')
  const [importCompareSource, setImportCompareSource] = useState<'original' | 'normalized'>('original')
  const [found, setFound] = useState<ScannedApp[]>([])
  // IMPORTANT: holds ALL discovered identifiers. `enabled` decides included/excluded.
  const [selected, setSelected] = useState<Record<string, SelectedConfig>>({})

  // Step 2: manual identifiers
  const [customName, setCustomName] = useState('')
  const [customType, setCustomType] = useState<IdentifierType>('bundleID')
  const [customIdentifier, setCustomIdentifier] = useState('')
  const [customErr, setCustomErr] = useState('')

  const [activeStep, setActiveStep] = useState(0)
  const [activeId, setActiveId] = useState('')

  const [search, setSearch] = useState('')
  const [showExtras, setShowExtras] = useState(false)
  const [showExcludedInConfig, setShowExcludedInConfig] = useState(false)

  const [previewXml, setPreviewXml] = useState('')
  const [previewErr, setPreviewErr] = useState('')
  const [previewBusy, setPreviewBusy] = useState(false)
  const [exportBusy, setExportBusy] = useState(false)
  const [error, setError] = useState('')

  const { register, getValues, handleSubmit, reset } = useForm<ProfileForm>({
    resolver: zodResolver(ProfileSchema),
    defaultValues: {
      display_name: 'Privacy Settings (PPPC)',
      identifier_prefix: 'com.company.intune',
      organization: '',
      description: 'Generated by PPPC Builder',
      use_authorization: true,
      apps: [],
    },
  })

  useEffect(() => {
    fetchServices().then(setServices).catch(() => setServices([]))
  }, [])

  const defaultProfileValues: ProfileForm = {
    display_name: 'Privacy Settings (PPPC)',
    identifier_prefix: 'com.company.intune',
    organization: '',
    description: 'Generated by PPPC Builder',
    use_authorization: true,
    apps: [],
  }

  function resetSession() {
    setScanErr('')
    setScanLogs('')
    setFound([])
    setSelected({})
    setActiveId('')
    setSearch('')
    setShowExtras(false)
    setShowExcludedInConfig(false)
    setShowAdvancedServices(false)
    setPreviewXml('')
    setPreviewErr('')
    setError('')

    setImportErr('')
    setImportWarnings([])
    setImportXmlRaw('')
    setImportXmlNormalized('')
    setImportCompareSource('original')

    setCustomErr('')
    setCustomName('')
    setCustomIdentifier('')
    setCustomType('bundleID')

    reset(defaultProfileValues)
  }

  function startFromTemplate() {
    resetSession()
    // Step 2 can start empty (add custom identifiers there)
    setActiveStep(1)
  }

  async function doImportMobileconfig(file: File) {
    // Start clean so the imported profile becomes the new source of truth.
    resetSession()
    setImportErr('')
    setImportWarnings([])
    setImportXmlRaw('')
    setImportXmlNormalized('')
    setImportCompareSource('original')
    setImportBusy(true)

    try {
      const txt = await file.text()
      const res = await importMobileconfig(txt)

      setImportWarnings(res.warnings || [])

      // Always keep the original import for display.
      setImportXmlRaw(txt)
      setImportXmlNormalized(res.formatted_xml || '')

      // Ask before using the normalized copy if the source looks minified.
      // NOTE: this does not change what "View imported XML" shows.
      if (res.formatted_xml) {
        if (res.needs_format) {
          const ok = window.confirm(
            'This .mobileconfig XML is not well formatted. Use a formatted copy for easier comparison/reading?\n\n(Your original import will still be shown under “View imported XML”.)'
          )
          setImportCompareSource(ok ? 'normalized' : 'original')
        } else {
          // Default to the normalized copy for side-by-side comparisons.
          setImportCompareSource('normalized')
        }
      }

      const p = res.profile
      reset({
        display_name: p.display_name || 'Imported PPPC',
        identifier_prefix: p.identifier_prefix || 'com.company.intune',
        organization: (p.organization ?? '') as any,
        description: (p.description ?? '') as any,
        use_authorization: !!p.use_authorization,
        apps: [],
      })

      // Build the same in-memory model we use for scans/custom entries.
      const apps = p.apps || []
      const newFound: ScannedApp[] = []
      const map: Record<string, SelectedConfig> = {}

      apps.forEach((a, idx) => {
        const ident = a.identifier
        const t = a.identifier_type
        const key = `import:${t}:${ident}:${idx}`

        const scanned: ScannedApp = {
          key,
          name: (a.app_name || ident) as string,
          kind: 'import',
          bundle_id: t === 'bundleID' ? ident : null,
          installed_path: t === 'path' ? ident : null,
          team_id: null,
          app_path: ident,
          exec_path: null,
          requirements: {},
          errors: [],
        }

        const appCfg: AppConfig = {
          app_name: a.app_name ?? undefined,
          identifier: ident,
          identifier_type: t,
          code_requirement: a.code_requirement || '',
          static_code: !!a.static_code,
          permissions: (a.permissions || {}) as any,
          comments: (a.comments || {}) as any,
          apple_events_receivers: (a.apple_events_receivers || []) as any,
        }

        newFound.push(scanned)
        map[key] = { id: key, scanned, enabled: true, app: appCfg }
      })

      setFound(newFound)
      setSelected(map)

      const firstId = Object.keys(map)[0] || ''
      setActiveId(firstId)
      setActiveStep(1)
    } catch (e: any) {
      setImportErr(e?.message ?? String(e))
    } finally {
      setImportBusy(false)
    }
  }

  function itemKey(a: ScannedApp): string {
    // `key` is a UI-only stable id used for manual entries.
    return (a.key || a.bundle_id || a.installed_path || a.exec_path || a.app_path) as string
  }

  const visibleFound = useMemo(() => {
    const q = search.trim().toLowerCase()
    const filtered = found.filter((a) => {
      const kind = (a.kind || '').toLowerCase()
      if (kind === 'custom') {
        if (!q) return true
        const hay = `${a.name} ${a.bundle_id ?? ''} ${a.installed_path ?? ''} ${a.app_path}`.toLowerCase()
        return hay.includes(q)
      }
      const isExtra = ['framework','binary','daemon','xpc','appex'].includes(kind)
      if (!showExtras && isExtra) return false
      if (!q) return true
      const hay = `${a.name} ${a.bundle_id ?? ''} ${a.team_id ?? ''} ${a.app_path}`.toLowerCase()
      return hay.includes(q)
    })
    return filtered
  }, [found, search, showExtras])

  const customFound = useMemo(() => visibleFound.filter((a) => (a.kind || '').toLowerCase() === 'custom'), [visibleFound])
  const scannedFound = useMemo(() => visibleFound.filter((a) => (a.kind || '').toLowerCase() !== 'custom'), [visibleFound])

  const grouped = useMemo(() => {
    // group by base bundle id (if exists) otherwise by name bucket
    const buckets = new Map<string, ScannedApp[]>()
    for (const x of scannedFound) {
      const key = x.bundle_id ? baseId(x.bundle_id) : x.name
      buckets.set(key, [...(buckets.get(key) ?? []), x])
    }
    const groups = Array.from(buckets.entries()).map(([k, items]) => {
      const score = (x: ScannedApp) => {
        let s = 0
        if (x.kind === 'app') s += 5
        if (x.bundle_id) s += 3
        if (x.team_id) s += 2
        if (x.bundle_id && !helperish(x.bundle_id)) s += 3
        if (x.bundle_id) s -= Math.min(x.bundle_id.length, 60) / 30
        return s
      }
      const sorted = items.slice().sort((a, b) => score(b) - score(a))
      const main = sorted[0]
      return {
        key: k,
        items: items.slice().sort((a, b) => (a.name || '').localeCompare(b.name || '')),
        main,
      }
    })
    groups.sort((a, b) => a.key.localeCompare(b.key))
    return groups
  }, [scannedFound])

  function addCustomIdentifier(opts?: { goConfigure?: boolean }) {
    const name = customName.trim()
    const ident = customIdentifier.trim()
    const t = customType
    setCustomErr('')

    if (!ident) {
      setCustomErr('Identifier is required.')
      return
    }

    // Avoid duplicates by identifier+type (even if internal keys differ)
    const dupe = Object.values(selected).some((c) => c.app.identifier_type === t && c.app.identifier === ident)
    if (dupe) {
      setCustomErr('That identifier already exists in your list.')
      return
    }

    const key = `custom:${t}:${ident}`
    if (selected[key]) {
      setCustomErr('That custom identifier already exists.')
      return
    }

    const scanned: ScannedApp = {
      key,
      name: name || 'Custom identifier',
      kind: 'custom',
      bundle_id: t === 'bundleID' ? ident : null,
      installed_path: t === 'path' ? ident : null,
      team_id: null,
      app_path: ident,
      exec_path: null,
      requirements: {},
      errors: [],
    }

    const cfg: SelectedConfig = {
      id: key,
      scanned,
      enabled: true,
      app: {
        ...makeConfigFromScan(scanned),
        app_name: name || undefined,
        identifier_type: t,
        identifier: ident,
        code_requirement: '',
      },
    }

    setFound((prev) => [scanned, ...prev])
    setSelected((prev) => ({ ...prev, [key]: cfg }))
    setActiveId(key)

    // reset UI fields
    setCustomName('')
    setCustomIdentifier('')

    if (opts?.goConfigure) goStep(2)
  }

  const enabledItems = useMemo(() => Object.values(selected).filter((x) => x.enabled), [selected])
  const disabledItems = useMemo(() => Object.values(selected).filter((x) => !x.enabled), [selected])

  const selectionCount = enabledItems.length
  const configuredCount = enabledItems.filter((x) => countConfigured(x.app) > 0).length

  const activeCfg = useMemo(() => {
    if (!activeId) return null
    return selected[activeId] ?? null
  }, [activeId, selected])

  function goStep(next: number) {
    // guard rails
    if (next > 1 && selectionCount === 0) return
    setActiveStep(next)
  }

  async function doScan(file: File) {
    resetSession()
    setActiveStep(0)

    setScanBusy(true)
    try {
      const res = await scanInstaller(file)
      setFound(res.apps || [])
      setScanLogs(res.logs || '')

      // Build configs for ALL found identifiers (disabled by default; user decides)
      const map: Record<string, SelectedConfig> = {}
      for (const a of res.apps || []) {
        const id = itemKey(a)
        map[id] = { id, scanned: a, enabled: false, app: makeConfigFromScan(a) }
      }
      setSelected(map)

      // Jump to Select step
      setActiveStep(1)
    } catch (e: any) {
      setScanErr(e?.message ?? String(e))
    } finally {
      setScanBusy(false)
    }
  }

  function setEnabled(id: string, on: boolean) {
    setSelected((prev) => {
      const cur = prev[id]
      if (!cur) return prev
      const next = { ...prev, [id]: { ...cur, enabled: on } }
      return next
    })
    if (on && !activeId) setActiveId(id)
  }

  function includeSuggested() {
    // mark the "main" member of each group as enabled
    const ids = grouped.map((g) => itemKey(g.main))
    setSelected((prev) => {
      const next = { ...prev }
      for (const id of ids) {
        if (next[id]) next[id] = { ...next[id], enabled: true }
      }
      return next
    })
    if (!activeId && ids[0]) setActiveId(ids[0])
  }

  function includeAllVisible() {
    const ids = visibleFound.map(itemKey)
    setSelected((prev) => {
      const next = { ...prev }
      for (const id of ids) {
        if (next[id]) next[id] = { ...next[id], enabled: true }
      }
      return next
    })
    if (!activeId && ids[0]) setActiveId(ids[0])
  }

  function clearIncluded() {
    setSelected((prev) => {
      const next = { ...prev }
      for (const id of Object.keys(next)) {
        next[id] = { ...next[id], enabled: false }
      }
      return next
    })
    setActiveId('')
  }

  function updateConfig(id: string, fn: (c: SelectedConfig) => SelectedConfig) {
    setSelected((prev) => {
      const cur = prev[id]
      if (!cur) return prev
      return { ...prev, [id]: fn(cur) }
    })
  }

  function buildProfilePayload(profile: ProfileForm): PppcProfileInput {
    const apps: AppConfig[] = []
    for (const c of Object.values(selected)) {
      if (!c.enabled) continue
      const perms: Record<string, Policy> = {}
      for (const [k, v] of Object.entries(c.app.permissions ?? {})) {
        if (v !== 'unset') perms[k] = v
      }
      if (Object.keys(perms).length === 0) continue // ignore identifiers with no perms
      const comments: Record<string, string> = {}
      for (const [k, v] of Object.entries(c.app.comments ?? {})) {
        if (v?.trim() !== '') comments[k] = v
      }
      apps.push({
        ...c.app,
        permissions: perms,
        comments,
      })
    }

    return {
      display_name: profile.display_name,
      identifier_prefix: profile.identifier_prefix,
      organization: profile.organization,
      description: profile.description,
      use_authorization: profile.use_authorization,
      apps,
    }
  }

  function buildWarnings() {
    const warnings: string[] = []
    for (const c of enabledItems) {
      if (!c.app.code_requirement?.trim()) warnings.push(`${c.app.identifier}: missing CodeRequirement`)
      if (countConfigured(c.app) === 0) warnings.push(`${c.app.identifier}: included but has 0 permissions (it will be ignored)`)
    }
    return warnings
  }

  async function onPreview() {
    setPreviewErr('')
    setPreviewBusy(true)
    try {
      const profile = ProfileSchema.parse(getValues())
      const payload = buildProfilePayload(profile)
      if (payload.apps.length === 0) {
        setPreviewXml('')
        setPreviewErr('Nothing to preview. Include an identifier and configure at least one permission.')
        return
      }
      const res = await preview(payload)
      setPreviewXml(res.xml)
    } catch (e: any) {
      setPreviewErr(e?.message ?? String(e))
    } finally {
      setPreviewBusy(false)
    }
  }

  const onExport = handleSubmit(async () => {
    setError('')
    setExportBusy(true)
    try {
      const profile = ProfileSchema.parse(getValues())
      const payload = buildProfilePayload(profile)
      if (payload.apps.length === 0) {
        setError('Nothing to export. Include an identifier and configure at least one permission.')
        return
      }
      const res = await generate(payload)
      const url = window.URL.createObjectURL(res.blob)
      const a = document.createElement('a')
      a.href = url
      a.download = res.filename || `${payload.display_name || 'pppc'}.mobileconfig`
      document.body.appendChild(a)
      a.click()
      a.remove()
      window.URL.revokeObjectURL(url)
    } catch (e: any) {
      setError(e?.message ?? String(e))
    } finally {
      setExportBusy(false)
    }
  })

  // Auto-refresh preview whenever you enter Step 4.
  useEffect(() => {
    if (activeStep !== 3) return
    if (configuredCount === 0) {
      setPreviewXml('')
      setPreviewErr('Include an identifier and configure at least one permission to generate a preview.')
      return
    }
    void onPreview()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeStep, configuredCount])

  // Stepper click rules (optional)
  const canGo = (idx: number) => {
    if (idx === 0) return true
    if (idx >= 2 && selectionCount === 0) return false
    return true
  }

  const warnings = buildWarnings()

  const hasImportedProfile = !!importXmlRaw.trim()
  const importedCompareText = useMemo(() => {
    if (!hasImportedProfile) return ''
    if (importCompareSource === 'normalized' && importXmlNormalized) return importXmlNormalized
    return importXmlRaw
  }, [hasImportedProfile, importCompareSource, importXmlNormalized, importXmlRaw])

  const diffData = useMemo(() => {
    if (!hasImportedProfile) return null
    if (!previewXml) return null
    try {
      return buildSideBySideDiff(importedCompareText, previewXml)
    } catch {
      return null
    }
  }, [hasImportedProfile, importedCompareText, previewXml])

  return (
    <div className="wrap">
      <div className="topHero">
        <div>
          <div className="heroTitle">PPPC Builder</div>
          <div className="heroSub">Build macOS Privacy Settings (.mobileconfig) for Intune — easy mode with power-user toggles.</div>
        </div>
        <div className="heroRight">
          <button
            type="button"
            className="btn btnSecondary btnSmall themeBtn"
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            title="Toggle theme"
          >
            {theme === 'dark' ? <Sun /> : <Moon />}
            {theme === 'dark' ? 'Light mode' : 'Dark mode'}
          </button>
          <Tag tone="plain"><Sparkle /> No login • Stateless</Tag>
        </div>
      </div>

      <Stepper
        steps={steps}
        active={activeStep}
        onSelect={(idx) => canGo(idx) && goStep(idx)}
      />

      {error ? (
        <div className="warn" style={{ marginBottom: 12 }}>
          <b>Problem:</b> {error}
        </div>
      ) : null}

      {/* STEP 1: UPLOAD */}
      {activeStep === 0 ? (
        <div className="card">
          <div className="cardHeader">
            <div className="cardTitle">Step 1 — Upload installer</div>
            <div className="cardSub">
              DMG extraction is best-effort on Linux. If it fails, zip the <code>.app</code> and upload the zip.
            </div>
          </div>
          <div className="cardBody">
            <div className="row">
              <div className="col">
                <div className="labelRow">
                  <div className="label">Installer / archive</div>
                  <Tip title="Tip" body="Upload a .dmg, .pkg or .zip. The backend scans for .app bundles and tries to read their designated requirement / team id." />
                </div>
                <input
                  className="input"
                  type="file"
                  accept=".dmg,.pkg,.zip"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (!f) return
                    doScan(f)
                  }}
                />
                {scanBusy ? <div className="help" style={{ marginTop: 8 }}>Scanning…</div> : null}
                {scanErr ? <div className="warn" style={{ marginTop: 10 }}><b>Scan problem:</b> {scanErr}</div> : null}
              </div>
            </div>

            {scanLogs ? (
              <details style={{ marginTop: 12 }} open={false}>
                <summary style={{ cursor: 'pointer', fontWeight: 900 }}>Extraction & scan logs</summary>
                <pre style={{ marginTop: 8, marginBottom: 0 }} className="codeBox">{scanLogs}</pre>
              </details>
            ) : null}

            {found.length ? (
              <div className="help" style={{ marginTop: 10 }}>
                Found <b>{found.length}</b> identifiers. Continue to Step 2.
              </div>
            ) : null}

            <div style={{ marginTop: 16 }}>
              <div className="label" style={{ marginBottom: 8 }}>Other ways to start</div>
              <div className="startTiles">
                <div className="startTile">
                  <div className="startTileTop">
                    <div>
                      <div className="startTileTitle">Import existing .mobileconfig</div>
                      <div className="startTileSub">
                        Upload a PPPC profile (plist XML). We’ll parse it and load identifiers + permissions for editing.
                      </div>
                    </div>
                    <Tag tone="plain">Import</Tag>
                  </div>

                  <div style={{ marginTop: 12 }}>
                    <input
                      className="input"
                      type="file"
                      accept=".mobileconfig,.plist,.xml,.txt"
                      onChange={(e) => {
                        const f = e.target.files?.[0]
                        if (!f) return
                        void doImportMobileconfig(f)
                      }}
                    />
                    {importBusy ? <div className="help" style={{ marginTop: 8 }}>Importing…</div> : null}
                    {importErr ? <div className="warn" style={{ marginTop: 10 }}><b>Import problem:</b> {importErr}</div> : null}

                    {importXmlRaw ? (
                      <details style={{ marginTop: 10 }} open={false}>
                        <summary style={{ cursor: 'pointer', fontWeight: 900 }}>View imported XML</summary>
                        <pre style={{ marginTop: 8, marginBottom: 0 }} className="codeBox">{importXmlRaw}</pre>
                      </details>
                    ) : null}

                    {importXmlNormalized ? (
                      <details style={{ marginTop: 10 }} open={false}>
                        <summary style={{ cursor: 'pointer', fontWeight: 900 }}>
                          View formatted copy (for comparison)
                        </summary>
                        <div className="help" style={{ marginTop: 8 }}>
                          This is a normalized copy produced by parsing the profile and writing it back as XML.
                        </div>
                        <pre style={{ marginTop: 8, marginBottom: 0 }} className="codeBox">{importXmlNormalized}</pre>
                      </details>
                    ) : null}
                  </div>
                </div>

                <div className="startTile">
                  <div className="startTileTop">
                    <div>
                      <div className="startTileTitle">Start from template</div>
                      <div className="startTileSub">
                        Skip scanning. Jump to Step 2 and add custom identifiers to build a profile from scratch.
                      </div>
                    </div>
                    <Tag tone="plain">Blank</Tag>
                  </div>

                  <div style={{ marginTop: 12, display: 'flex', justifyContent: 'flex-end' }}>
                    <button type="button" className="btn btnPrimary" onClick={startFromTemplate}>
                      Start
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="actionBar">
            <div />
            <button type="button" className="btn btnPrimary" disabled={found.length === 0} onClick={() => goStep(1)}>
              Continue
            </button>
          </div>
        </div>
      ) : null}

      {/* STEP 2: SELECT */}
      {activeStep === 1 ? (
        <div className="card">
          <div className="cardHeader">
            <div className="cardTitle">Step 2 — Select identifiers</div>
            <div className="cardSub">
              Toggle <b>Included</b> for the apps/tools you want in scope. You can include multiple — each stays independent.
            </div>
          </div>

          <div className="cardBody">
            <div className="toolbar">
              <div className="toolbarLeft">
                <div className="label">Search</div>
                <input className="input" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name, bundle id, team id…" />
              </div>

              <div className="toolbarRight">
                <div className="labelRow">
                  <div className="label">Show extras</div>
                  <Tip title="Tip" body="Extras include helper tools, plugins, frameworks and binaries discovered inside PKG payloads." />
                </div>
                <Toggle
                  value={showExtras}
                  onChange={setShowExtras}
                  labelOn="Apps + tools"
                  labelOff="Apps only"
                  title="Show binaries/frameworks found in PKG payloads"
                />

                <div className="toolbarActions">
                  <button type="button" className="btn btnSoft" onClick={includeSuggested} disabled={grouped.length === 0}>
                    <Sparkle /> Include suggested
                  </button>
                  <button type="button" className="btn btnGhost" onClick={includeAllVisible} disabled={visibleFound.length === 0}>
                    Include all shown
                  </button>
                  <button type="button" className="btn btnGhost" onClick={clearIncluded} disabled={Object.keys(selected).length === 0}>
                    Clear
                  </button>
                </div>
              </div>
            </div>

            {found.length === 0 ? (
              <div className="note" style={{ marginTop: 12 }}>
                No identifiers yet. Add a custom identifier below, or go back to Step 1 to scan an installer.
              </div>
            ) : null}

            {importWarnings.length ? (
              <details style={{ marginTop: 12 }} open={false}>
                <summary style={{ cursor: 'pointer', fontWeight: 900 }}>Import notes ({importWarnings.length})</summary>
                <ul style={{ marginTop: 8, marginBottom: 0, paddingLeft: 18, color: 'var(--muted)', fontSize: 12, lineHeight: 1.5 }}>
                  {importWarnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </details>
            ) : null}

            {/* Add custom identifier */}
            <div className="customPanel" style={{ marginTop: 12 }}>
              <div className="labelRow">
                <div className="label">
                  Add custom identifier
                  <Tip
                    title="Manual identifiers"
                    body="Add an identifier that isn't present in the uploaded installer. You'll still need to set a CodeRequirement in Step 3 (use `codesign -dr - /path/to/App.app` on macOS)."
                  />
                </div>
              </div>

              <div className="row" style={{ marginTop: 10 }}>
                <div className="col">
                  <div className="label">Label (optional)</div>
                  <input
                    className="input"
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                    placeholder="Friendly name (e.g., My Internal Tool)"
                  />
                </div>
                <div className="col" style={{ minWidth: 220 }}>
                  <div className="label">Type</div>
                  <Segment<IdentifierType>
                    value={customType}
                    options={[
                      { value: 'bundleID', label: 'Bundle ID' },
                      { value: 'path', label: 'Path' },
                    ]}
                    onChange={setCustomType}
                  />
                </div>
                <div className="col" style={{ minWidth: 320 }}>
                  <div className="label">Identifier</div>
                  <input
                    className="input"
                    value={customIdentifier}
                    onChange={(e) => setCustomIdentifier(e.target.value)}
                    placeholder={customType === 'bundleID' ? 'com.vendor.product' : '/Applications/App.app'}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        addCustomIdentifier({ goConfigure: true })
                      }
                    }}
                  />
                </div>
              </div>

              <div className="customPanelFoot">
                <div>
                  {customErr ? <span className="warnInline">{customErr}</span> : <span className="help">Tip: press Enter to add & configure.</span>}
                </div>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                  <button type="button" className="btn btnGhost" onClick={() => addCustomIdentifier()}>
                    Add
                  </button>
                  <button type="button" className="btn btnPrimary" onClick={() => addCustomIdentifier({ goConfigure: true })}>
                    Add & configure
                  </button>
                </div>
              </div>
            </div>

            <div className="help" style={{ marginTop: 10 }}>
              Included: <b>{selectionCount}</b> • Will export: <b>{configuredCount}</b>
              {selectionCount === 0 ? <span> • Tip: click <b>Include suggested</b> to start fast.</span> : null}
            </div>

            {customFound.length ? (
              <details className="groupPanel" style={{ marginTop: 12 }} open>
                <summary className="groupSummary">
                  <div className="groupLeft">
                    <div className="groupTitle">Custom identifiers</div>
                    <div className="groupMeta">
                      <span className="badge">{customFound.length} added</span>
                      <span className="badge badgeSoft">Not scanned • manual CodeRequirement</span>
                    </div>
                  </div>
                  <div className="groupRight">
                    <button
                      type="button"
                      className="btn btnGhost"
                      onClick={(e) => {
                        e.preventDefault()
                        for (const x of customFound) setEnabled(itemKey(x), true)
                      }}
                    >
                      Include all
                    </button>
                  </div>
                </summary>

                <div className="itemGrid">
                  {customFound.map((a) => {
                    const id = itemKey(a)
                    const cfg = selected[id]
                    const enabled = !!cfg?.enabled
                    const kind = (a.kind || 'custom').toLowerCase()
                    return (
                      <div key={id} className={`itemCard ${enabled ? 'itemOn' : ''}`}>
                        <div className="itemTop">
                          <div className="itemName">{a.name}</div>
                          <div className="itemTags">
                            <Tag tone={enabled ? 'ok' : 'plain'}>{enabled ? 'Included' : 'Excluded'}</Tag>
                            <Tag tone="plain">{kind}</Tag>
                          </div>
                        </div>

                        <div className="itemBody">
                          {a.bundle_id ? (
                            <div className="monoSmall"><b>Bundle ID:</b> {a.bundle_id}</div>
                          ) : (
                            <div className="monoSmall"><b>Path:</b> {a.installed_path || a.app_path}</div>
                          )}
                          <div className="help" style={{ marginTop: 6 }}>
                            Needs manual <b>CodeRequirement</b> in Step 3.
                          </div>
                        </div>

                        <div className="itemFoot">
                          <Toggle
                            value={enabled}
                            onChange={(v) => setEnabled(id, v)}
                            labelOn="Included"
                            labelOff="Excluded"
                          />
                          <button
                            type="button"
                            className="btn btnPrimary"
                            onClick={() => {
                              setEnabled(id, true)
                              setActiveId(id)
                              goStep(2)
                            }}
                          >
                            Configure
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </details>
            ) : null}

            <div className="groupList" style={{ marginTop: 12 }}>
              {grouped.map((g) => {
                const groupEnabled = g.items.filter((x) => selected[itemKey(x)]?.enabled).length
                const mainId = itemKey(g.main)
                return (
                  <details key={g.key} className="groupPanel" open={search.trim().length > 0 || groupEnabled > 0}>
                    <summary className="groupSummary">
                      <div className="groupLeft">
                        <div className="groupTitle">{g.key}</div>
                        <div className="groupMeta">
                          <span className="badge">{g.items.length} found</span>
                          {groupEnabled ? <span className="badge badgeOk">{groupEnabled} included</span> : null}
                          <span className="badge badgeSoft">Suggested: {g.main.name}</span>
                        </div>
                      </div>
                      <div className="groupRight">
                        <button
                          type="button"
                          className="btn btnGhost"
                          onClick={(e) => {
                            e.preventDefault()
                            setEnabled(mainId, true)
                          }}
                        >
                          Include suggested
                        </button>
                        <button
                          type="button"
                          className="btn btnGhost"
                          onClick={(e) => {
                            e.preventDefault()
                            for (const x of g.items) setEnabled(itemKey(x), true)
                          }}
                        >
                          Include all
                        </button>
                      </div>
                    </summary>

                    <div className="itemGrid">
                      {g.items.map((a) => {
                        const id = itemKey(a)
                        const cfg = selected[id]
                        const enabled = !!cfg?.enabled
                        const isMain = id === mainId
                        const kind = (a.kind || 'app').toLowerCase()
                        return (
                          <div key={id} className={`itemCard ${enabled ? 'itemOn' : ''}`}>
                            <div className="itemTop">
                              <div className="itemName">{a.name}</div>
                              <div className="itemTags">
                                <Tag tone={enabled ? 'ok' : 'plain'}>{enabled ? 'Included' : 'Excluded'}</Tag>
                                <Tag tone="plain">{kind}</Tag>
                                {isMain ? <Tag tone="ok">Recommended</Tag> : null}
                              </div>
                            </div>

                            <div className="itemBody">
                              {a.bundle_id ? (
                                <div className="monoSmall"><b>Bundle ID:</b> {a.bundle_id}</div>
                              ) : (
                                <div className="monoSmall"><b>Path:</b> {a.installed_path || a.exec_path || a.app_path}</div>
                              )}
                              <div className="monoSmall"><b>Team ID:</b> {a.team_id || '—'}</div>
                              {a.errors?.length ? (
                                <div className="help" style={{ marginTop: 6 }}>
                                  <span className="badge badgeWarn">scan note</span> {a.errors[0]}
                                </div>
                              ) : null}
                            </div>

                            <div className="itemFoot">
                              <Toggle
                                value={enabled}
                                onChange={(v) => setEnabled(id, v)}
                                labelOn="Included"
                                labelOff="Excluded"
                              />
                              <button
                                type="button"
                                className="btn btnPrimary"
                                onClick={() => {
                                  setEnabled(id, true)
                                  setActiveId(id)
                                  goStep(2)
                                }}
                              >
                                Configure
                              </button>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </details>
                )
              })}
            </div>
          </div>

          <div className="actionBar">
            <button type="button" className="btn btnGhost" onClick={() => goStep(0)}>
              Back
            </button>
            <button type="button" className="btn btnPrimary" disabled={selectionCount === 0} onClick={() => goStep(2)}>
              Continue to configuration
            </button>
          </div>
        </div>
      ) : null}

      {/* STEP 3: CONFIGURE */}
      {activeStep === 2 ? (
        <div className="pageGrid" style={{ marginBottom: 14 }}>
          <div className="card">
            <div className="cardHeader">
              <div className="cardTitle">Included identifiers</div>
              <div className="cardSub">
                Configure permissions per identifier. Identifiers with <b>0 permissions</b> will be ignored on export.
              </div>
            </div>

            <div className="cardBody">
              <div className="row" style={{ alignItems: 'flex-end' }}>
                <div className="col">
                  <div className="label">Quick filter</div>
                  <input className="input" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Filter list…" />
                </div>
                <div className="col" style={{ minWidth: 220 }}>
                  <div className="labelRow">
                    <div className="label">Show excluded</div>
                    <Tip title="Tip" body="Show identifiers that are discovered but currently excluded. Useful if you want to configure a helper tool later." />
                  </div>
                  <Toggle
                    value={showExcludedInConfig}
                    onChange={setShowExcludedInConfig}
                    labelOn="Included + excluded"
                    labelOff="Included only"
                  />
                </div>

                <div className="col" style={{ minWidth: 220 }}>
                  <div className="labelRow">
                    <div className="label">Service matrix</div>
                    <Tip
                      title="Simple vs Advanced"
                      body="Simple shows the most common PPPC services. Advanced unlocks the fuller matrix from pppc_meta.py."
                      links={[{ label: 'DeviceManagement reference', href: 'https://developer.apple.com/documentation/devicemanagement/privacypreferencespolicycontrol' }]}
                    />
                  </div>
                  <Toggle
                    value={showAdvancedServices}
                    onChange={setShowAdvancedServices}
                    labelOn="Advanced"
                    labelOff="Simple"
                    title="Toggle full PPPC service matrix"
                  />
                </div>
              </div>

              <div className="help" style={{ marginTop: 10 }}>
                Included: <b>{selectionCount}</b> • Configured: <b>{configuredCount}</b>
              </div>
            </div>

            <div className="sidebarList">
              {Object.values(selected)
                .filter((c) => (showExcludedInConfig ? true : c.enabled))
                .filter((c) => {
                  const q = search.trim().toLowerCase()
                  if (!q) return true
                  const hay = `${c.scanned.name} ${c.scanned.bundle_id ?? ''} ${c.scanned.installed_path ?? ''} ${c.scanned.exec_path ?? ''} ${c.app.identifier} ${c.scanned.team_id ?? ''}`.toLowerCase()
                  return hay.includes(q)
                })
                .sort((a, b) => (a.scanned.name || '').localeCompare(b.scanned.name || ''))
                .map((c) => {
                  const pc = countConfigured(c.app)
                  const label = c.app.app_name || c.scanned.name || 'Identifier'
                  const idLabel = c.scanned.bundle_id || c.scanned.installed_path || c.scanned.exec_path || c.scanned.app_path
                  const on = c.id === activeId
                  return (
                    <button
                      key={c.id}
                      type="button"
                      className={`sidebarItem ${on ? 'sidebarItemOn' : ''}`}
                      onClick={() => setActiveId(c.id)}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center' }}>
                        <div>
                          <div style={{ fontWeight: 900 }}>{label}</div>
                          <div className="help monoSmall">{idLabel}</div>
                        </div>
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                          {pc ? <span className="badge badgeOk">{pc}</span> : <span className="badge">0</span>}
                          <Toggle
                            value={c.enabled}
                            onChange={(v) => setEnabled(c.id, v)}
                            labelOn="Included"
                            labelOff="Excluded"
                          />
                        </div>
                      </div>
                    </button>
                  )
                })}
            </div>

            <div className="actionBar">
              <button type="button" className="btn btnGhost" onClick={() => goStep(1)}>Back</button>
              <button type="button" className="btn btnPrimary" disabled={configuredCount === 0} onClick={() => goStep(3)}>
                Review & export
              </button>
            </div>
          </div>

          <div className="colStack">
            <div className="card">
              <div className="cardHeader">
                <div className="cardTitle">Profile metadata</div>
                <div className="cardSub">These values appear in Intune and in the profile.</div>
              </div>
              <div className="cardBody">
                <div className="grid2">
                  <div>
                    <div className="label">Display name</div>
                    <input className="input" {...register('display_name')} />
                  </div>
                  <div>
                    <div className="label">Identifier prefix</div>
                    <input className="input" {...register('identifier_prefix')} />
                  </div>
                  <div>
                    <div className="label">Organization (optional)</div>
                    <input className="input" {...register('organization')} />
                  </div>
                  <div>
                    <div className="label">Description (optional)</div>
                    <input className="input" {...register('description')} />
                  </div>
                </div>

                <div className="help" style={{ marginTop: 10 }}>
                  Authorization mode is recommended (macOS 11+). Legacy “Allow” options are available via advanced toggle if needed later.
                </div>
              </div>
            </div>

            {services.length === 0 ? (
              <div className="card"><div className="cardBody">Loading services…</div></div>
            ) : !activeCfg ? (
              <div className="card"><div className="cardBody">Select an identifier on the left.</div></div>
            ) : (
              <AppEditor
                app={activeCfg.app}
                onChange={(next) => updateConfig(activeCfg.id, (x) => ({ ...x, app: next }))}
                services={servicesForEditor}
                servicesMode={showAdvancedServices ? 'advanced' : 'simple'}
                scannedItem={activeCfg.scanned}
                scannedAll={found}
              />
            )}
          </div>
        </div>
      ) : null}

      {/* STEP 4: EXPORT */}
      {activeStep === 3 ? (
        <div className="card">
          <div className="cardHeader">
            <div className="cardTitle">Step 4 — Review & export</div>
            <div className="cardSub">One file, multiple identifiers — only those with configured permissions are included.</div>
          </div>

          <div className="cardBody">
            <div className="reviewGrid">
              <div className="reviewCard">
                <div className="reviewTitle">Overview</div>
                <div className="kv">
                  <div><b>Included identifiers</b><div>{selectionCount}</div></div>
                  <div><b>Configured identifiers</b><div>{configuredCount}</div></div>
                  <div><b>Total permissions</b><div>{enabledItems.reduce((n, c) => n + countConfigured(c.app), 0)}</div></div>
                </div>
                {warnings.length ? (
                  <div className="warn" style={{ marginTop: 10 }}>
                    <b>Checks:</b>
                    <ul style={{ marginTop: 6 }}>
                      {warnings.slice(0, 8).map((w, i) => <li key={i}>{w}</li>)}
                      {warnings.length > 8 ? <li>…and {warnings.length - 8} more</li> : null}
                    </ul>
                  </div>
                ) : (
                  <div className="ok" style={{ marginTop: 10 }}><b>Looks good.</b> No obvious problems detected.</div>
                )}

                {!warnings.length && hasImportedProfile && diffData?.stats ? (
                  diffData.stats.changedRows === 0 ? (
                    <div className="note" style={{ marginTop: 10 }}>
                      <b>No changes</b> detected vs the imported profile ({importCompareSource === 'normalized' ? 'formatted copy' : 'original import'}).
                    </div>
                  ) : (
                    <div className="note" style={{ marginTop: 10 }}>
                      <b>Changes</b> vs imported profile ({importCompareSource === 'normalized' ? 'formatted copy' : 'original import'}):
                      {' '}
                      {diffData.stats.replace} modified • {diffData.stats.insert} added • {diffData.stats.delete} removed
                    </div>
                  )
                ) : null}

                <div style={{ marginTop: 12, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btnSoft"
                    onClick={onPreview}
                    disabled={previewBusy || exportBusy || configuredCount === 0}
                  >
                    <Eye /> Refresh preview
                  </button>
                  <button
                    type="button"
                    className="btn btnPrimary"
                    disabled={exportBusy || configuredCount === 0}
                    onClick={onExport}
                  >
                    <Download /> Download .mobileconfig
                  </button>
                </div>

                <div className="help" style={{ marginTop: 10 }}>
                  Tip: If Intune rejects the profile, try turning on “Static code validation” only when required by your scenario.
                </div>
              </div>

              <div className="reviewCard">
                <div className="reviewTitle">Identifiers & permissions</div>
                <div className="help" style={{ marginTop: 6 }}>
                  Expand each row to see exactly what will be written into <code>Services</code>.
                </div>

                <div style={{ marginTop: 10, display: 'grid', gap: 10 }}>
                  {enabledItems
                    .slice()
                    .sort((a, b) => (a.scanned.name || '').localeCompare(b.scanned.name || ''))
                    .map((c) => {
                      const perms = Object.entries(c.app.permissions ?? {}).filter(([_, v]) => v !== 'unset')
                      const label = c.app.app_name || c.scanned.name || 'Identifier'
                      const idLabel = c.scanned.bundle_id || c.scanned.installed_path || c.scanned.exec_path || c.scanned.app_path
                      return (
                        <details key={c.id} className="reviewRow">
                          <summary className="reviewSummary">
                            <div className="reviewSummaryLeft">
                              <div style={{ fontWeight: 900 }}>{label}</div>
                              <div className="help monoSmall">{idLabel}</div>
                            </div>
                            <div className="reviewSummaryRight">
                              <span className={`badge ${perms.length ? 'badgeOk' : ''}`}>{perms.length} perms</span>
                              {c.scanned.team_id ? <span className="badge badgeSoft">Team {c.scanned.team_id}</span> : null}
                            </div>
                          </summary>

                          <div className="reviewDetails">
                            <div className="kv2">
                              <div><b>Identifier</b><div className="monoSmall">{c.app.identifier}</div></div>
                              <div><b>IdentifierType</b><div>{c.app.identifier_type}</div></div>
                              <div><b>Static code</b><div>{c.app.static_code ? 'ON' : 'OFF'}</div></div>
                            </div>

                            <div style={{ marginTop: 10 }}>
                              <div className="labelRow">
                                <div className="label">CodeRequirement</div>
                                <Tip title="Tip" body="This is the string used by PPPC. You can extract it with `codesign -dr - /path/to/App.app` on macOS." />
                              </div>
                              <pre className="codeBox" style={{ marginTop: 6 }}>{c.app.code_requirement || '—'}</pre>
                            </div>

                            <div style={{ marginTop: 10 }}>
                              <div className="label">Services</div>
                              {perms.length ? (
                                <div className="permTable">
                                  {perms.map(([k, v]) => (
                                    <div key={k} className="permRow">
                                      <div className="permName">{serviceByKey[k]?.label || k}</div>
                                      <div className="permPolicy">{policyLabel(v as Policy)}</div>
                                      {c.app.comments?.[k] ? <div className="permComment">{c.app.comments?.[k]}</div> : <div className="permComment help">—</div>}
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <div className="help" style={{ marginTop: 6 }}>No permissions configured (this identifier will be ignored).</div>
                              )}
                            </div>

                            {c.app.apple_events_receivers?.length ? (
                              <div style={{ marginTop: 10 }}>
                                <div className="label">AppleEvents receivers</div>
                                <div className="help">This section is only included when AppleEvents is configured.</div>
                                <div className="permTable" style={{ marginTop: 6 }}>
                                  {c.app.apple_events_receivers.map((r, i) => (
                                    <div key={i} className="permRow">
                                      <div className="permName">{r.identifier}</div>
                                      <div className="permPolicy">{r.identifier_type}</div>
                                      <div className="permComment monoSmall">{r.code_requirement}</div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            ) : null}
                          </div>
                        </details>
                      )
                    })}
                </div>
              </div>
            </div>

            <div className="previewBlock">
              <div className="reviewTitle">Preview (.mobileconfig)</div>
              <div className="help" style={{ marginTop: 6 }}>
                The preview refreshes automatically when you enter Step 4, or when you click <b>Refresh preview</b>.
              </div>
              {previewBusy ? (
                <div className="help" style={{ marginTop: 10 }}>Generating preview…</div>
              ) : null}
              {previewErr ? (
                <div className="warn" style={{ marginTop: 10 }}><b>Preview:</b> {previewErr}</div>
              ) : null}
              <pre className="codeBox codeBoxTall" style={{ marginTop: 10 }}>{previewXml || 'Preview will appear here.'}</pre>
            </div>

            {hasImportedProfile ? (
              <div className="previewBlock">
                <div className="reviewTitle">Compare to imported profile</div>
                <div className="help" style={{ marginTop: 6 }}>
                  Side-by-side diff against your imported .mobileconfig (highlighted changes).
                </div>

                {importXmlNormalized ? (
                  <div style={{ marginTop: 10, display: 'flex', alignItems: 'flex-end', gap: 10, flexWrap: 'wrap' }}>
                    <div style={{ minWidth: 260 }}>
                      <div className="label">Compare using</div>
                      <Segment<'original' | 'normalized'>
                        value={importCompareSource}
                        options={[
                          { value: 'original', label: 'Original import' },
                          { value: 'normalized', label: 'Formatted copy' },
                        ]}
                        onChange={setImportCompareSource}
                      />
                    </div>
                    <div className="help" style={{ marginTop: 0 }}>
                      Tip: the formatted copy improves readability, but the original import is always available in Step 1.
                    </div>
                  </div>
                ) : null}

                {!previewXml ? (
                  <div className="note" style={{ marginTop: 10 }}>
                    Generate a preview first to see the comparison.
                  </div>
                ) : (
                  <div style={{ marginTop: 10 }}>
                    <DiffView
                      leftTitle={`Imported (${importCompareSource === 'normalized' && importXmlNormalized ? 'formatted' : 'original'})`}
                      rightTitle="Current preview"
                      leftText={importedCompareText}
                      rightText={previewXml}
                      data={diffData}
                    />
                  </div>
                )}
              </div>
            ) : null}
          </div>

          <div className="actionBar">
            <button type="button" className="btn btnGhost" onClick={() => goStep(2)}>Back</button>
            <button type="button" className="btn btnPrimary" onClick={() => goStep(1)}>Change selection</button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
