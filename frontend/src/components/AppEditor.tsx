import React, { useMemo } from 'react'
import type { AppConfig, IdentifierType, Policy, ServiceMeta, ScannedApp } from '../types'
import { Segment } from '../ui/Segment'
import Tip from '../ui/Tip'
import ServiceCard from './ServiceCard'
import CodeRequirementEditor from './CodeRequirementEditor'
import Tag from '../ui/Tag'

const GROUP_ORDER = ['Personal data', 'Hardware', 'Security & input', 'Files & folders', 'Other']

export default function AppEditor(props: {
  app: AppConfig
  onChange: (next: AppConfig) => void
  services: ServiceMeta[]
  scannedItem?: ScannedApp
  scannedAll?: ScannedApp[]
  servicesMode?: 'simple' | 'advanced'
}) {
  const { app, onChange, services, scannedItem, scannedAll, servicesMode } = props

  const set = (patch: Partial<AppConfig>) => onChange({ ...app, ...patch })

  const setPolicy = (key: string, value: Policy) => {
    set({ permissions: { ...(app.permissions ?? {}), [key]: value } })
  }

  const setComment = (key: string, value: string | undefined) => {
    const next = { ...(app.comments ?? {}) }
    if (value === undefined) delete next[key]
    else next[key] = value
    set({ comments: next })
  }

  const groups = useMemo(() => {
    const map = new Map<string, ServiceMeta[]>()
    for (const s of services) {
      const g = s.group || 'Other'
      if (!map.has(g)) map.set(g, [])
      map.get(g)!.push(s)
    }
    const out: { group: string; items: ServiceMeta[] }[] = []
    for (const g of GROUP_ORDER) if (map.has(g)) out.push({ group: g, items: map.get(g)! })
    for (const [g, items] of map.entries()) if (!GROUP_ORDER.includes(g)) out.push({ group: g, items })
    return out
  }, [services])

  const permissionCount = useMemo(() => {
    return Object.values(app.permissions ?? {}).filter((v) => v !== 'unset').length
  }, [app.permissions])

  return (
    <div className="card">
      <div className="cardHeader">
        <div className="cardTitle">
          Identifier configuration
          <Tip
            title="Per-identifier config"
            body="Each identifier (bundle id or path) can have its own CodeRequirement and permission set. Leave permissions as Not set if you do not want to manage them."
            links={[
              { label: 'Apple PPPC payload', href: 'https://support.apple.com/guide/deployment/privacy-preferences-policy-control-payload-dep38df53c2a/web' },
            ]}
          />
        </div>
        <div className="cardSub">
          {permissionCount ? <Tag tone="ok">{permissionCount} permissions configured</Tag> : <Tag tone="warn">No permissions yet</Tag>}
        </div>
      </div>

      <div className="cardBody">
        <div className="row">
          <div className="col">
            <div className="label">App label (optional)</div>
            <input className="input" value={app.app_name ?? ''} onChange={(e) => set({ app_name: e.target.value })} placeholder="Firefox / Bomgar / ..." />
          </div>
          <div className="col">
            <div className="label">Identifier type</div>
            <Segment<IdentifierType>
              value={app.identifier_type}
              options={[
                { value: 'bundleID', label: 'Bundle ID' },
                { value: 'path', label: 'Path' },
              ]}
              onChange={(v) => set({ identifier_type: v })}
            />
          </div>
        </div>

        <div className="row" style={{ marginTop: 12 }}>
          <div className="col">
            <div className="label">Identifier</div>
            <input className="input" value={app.identifier} onChange={(e) => set({ identifier: e.target.value })} placeholder="com.vendor.product" />
            {scannedItem?.installed_path ? <div className="help">Installed path detected: <code>{scannedItem.installed_path}</code></div> : null}
          </div>
          <div className="col">
            <div className="label">Static code validation</div>
            <div className="pillRow">
              <button type="button" className={`pill ${app.static_code ? 'pillOn' : ''}`} onClick={() => set({ static_code: !app.static_code })}>
                {app.static_code ? 'On' : 'Off'}
              </button>
            </div>
            <div className="help">Usually OFF for normal apps.</div>
          </div>
        </div>

        <CodeRequirementEditor app={app} onChange={onChange} scannedItem={scannedItem} />

        <div className="labelRow" style={{ marginTop: 12 }}>
          <div className="label">
            Permission list
            <Tip
              title="Service matrix"
              body="This list is controlled by the Service matrix toggle in the Configure step. Simple shows common PPPC services; Advanced unlocks the full matrix."
              links={[
                { label: 'DeviceManagement reference', href: 'https://developer.apple.com/documentation/devicemanagement/privacypreferencespolicycontrol' },
              ]}
            />
          </div>
          <div className="pillRow">
            <span className="badge">{servicesMode === 'advanced' ? 'Advanced matrix' : 'Simple matrix'}</span>
          </div>
        </div>

        <div className="warn" style={{ marginTop: 10 }}>
          Some services can't be granted by profile (e.g., Camera/Microphone, Screen Recording). The tool limits options accordingly.
        </div>
      </div>

      <div className="cardBody">
        {groups.map(({ group, items }) => (
          <div key={group} style={{ marginBottom: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
              <div style={{ fontWeight: 900 }}>{group}</div>
              <div className="badge">{items.length} items</div>
            </div>
            <div className="serviceGrid">
              {items.map((s) => (
                <ServiceCard
                  key={s.key}
                  service={s}
                  value={(app.permissions?.[s.key] ?? 'unset') as any}
                  onChange={(v) => setPolicy(s.key, v)}
                  comment={app.comments?.[s.key]}
                  onCommentChange={(v) => setComment(s.key, v)}
                  onCommentRemove={() => setComment(s.key, undefined)}
                  appleEventsReceivers={app.apple_events_receivers}
                  onAppleEventsReceiversChange={(next) => set({ apple_events_receivers: next })}
                  scanned={scannedAll}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
