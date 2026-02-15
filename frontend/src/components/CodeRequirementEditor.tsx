import React, { useEffect, useMemo, useState } from 'react'
import type { AppConfig, ScannedApp } from '../types'
import { Copy, Pencil } from '../ui/Icon'
import Tip from '../ui/Tip'

function copy(text: string) {
  navigator.clipboard?.writeText(text).catch(() => {})
}

function best(reqs: ScannedApp['requirements']): string {
  return (reqs.strict || reqs.standard || reqs.minimal || '') as string
}

export default function CodeRequirementEditor(props: {
  app: AppConfig
  onChange: (next: AppConfig) => void
  scannedItem?: ScannedApp
}) {
  const { app, onChange, scannedItem } = props
  const [mode, setMode] = useState<'auto'|'manual'>('auto')
  const [level, setLevel] = useState<'strict'|'standard'|'minimal'>('strict')

  // If we don't have auto-generated requirements (or this is a custom/manual identifier),
  // default to Manual to reduce confusion.
  useEffect(() => {
    if (!scannedItem) {
      setMode('manual')
      return
    }
    const k = (scannedItem.kind || '').toLowerCase()
    const hasAuto = !!best(scannedItem.requirements).trim()
    if (k === 'custom' || !hasAuto) setMode('manual')
    else setMode('auto')
  }, [scannedItem])

  const auto = useMemo(() => {
    if (!scannedItem) return ''
    const reqs = scannedItem.requirements
    const chosen =
      (level === 'strict' ? reqs.strict : level === 'standard' ? reqs.standard : reqs.minimal) || ''
    return chosen || best(reqs)
  }, [scannedItem, level])

  return (
    <div style={{ marginTop: 12 }}>
      <div className="labelRow">
        <div className="label">
          Code requirement
          <Tip
            title="CodeRequirement"
            body="The PPPC payload uses a code-signing requirement to match the app. Upload scanning tries to build strict/standard/minimal options automatically. Strict is selected by default."
            links={[
              { label: 'Apple PPPC payload', href: 'https://support.apple.com/guide/deployment/privacy-preferences-policy-control-payload-dep38df53c2a/web' },
              { label: 'Requirement language', href: 'https://developer.apple.com/library/archive/documentation/Security/Conceptual/CodeSigningGuide/RequirementLang/RequirementLang.html' },
            ]}
          />
        </div>
        <div className="pillRow">
          <button type="button" className={`pill ${mode==='auto' ? 'pillOn':''}`} onClick={() => setMode('auto')}>Auto</button>
          <button type="button" className={`pill ${mode==='manual' ? 'pillOn':''}`} onClick={() => setMode('manual')}><Pencil /> Manual</button>
        </div>
      </div>

      {mode === 'auto' ? (
        <div>
          <div className="pillRow" style={{ marginBottom: 8 }}>
            <button type="button" className={`pill ${level==='strict' ? 'pillOn':''}`} onClick={() => setLevel('strict')}>Strict (default)</button>
            <button type="button" className={`pill ${level==='standard' ? 'pillOn':''}`} onClick={() => setLevel('standard')}>Standard</button>
            <button type="button" className={`pill ${level==='minimal' ? 'pillOn':''}`} onClick={() => setLevel('minimal')}>Minimal</button>
          </div>

          <div className="codeBox">{auto || 'No auto requirement available. Switch to Manual.'}</div>
          <div className="codeActions">
            <button type="button" className="btn btnSecondary btnSmall" onClick={() => copy(auto || '')} disabled={!auto}><Copy /> Copy</button>
            <button type="button" className="btn btnPrimary btnSmall" onClick={() => onChange({ ...app, code_requirement: auto })} disabled={!auto}>
              Use this requirement
            </button>
          </div>

          {scannedItem?.team_id ? (
            <div className="help">Team ID detected: <b>{scannedItem.team_id}</b></div>
          ) : (
            <div className="help">No Team ID detected; you may need Manual mode.</div>
          )}
        </div>
      ) : (
        <div>
          <div className="help" style={{ marginBottom: 8 }}>
            Paste or edit the requirement string manually (no “designated =&gt;” prefix).
          </div>
          <textarea
            className="textarea"
            value={app.code_requirement}
            onChange={(e) => onChange({ ...app, code_requirement: e.target.value })}
            placeholder={'identifier "com.example.app" and anchor apple generic and ...'}
          />
        </div>
      )}
    </div>
  )
}
