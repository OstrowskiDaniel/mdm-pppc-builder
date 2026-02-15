import React, { useMemo } from 'react'
import type { AppleEventReceiver, IdentifierType, ScannedApp } from '../types'
import { Segment } from '../ui/Segment'
import { Plus, Trash } from '../ui/Icon'
import Tip from '../ui/Tip'

function bestReq(a: ScannedApp): string {
  return (a.requirements.strict || a.requirements.standard || a.requirements.minimal || '') as string
}

export default function ReceiversEditor(props: {
  receivers: AppleEventReceiver[]
  onChange: (next: AppleEventReceiver[]) => void
  scanned?: ScannedApp[]
}) {
  const receivers = props.receivers ?? []
  const scanned = props.scanned ?? []

  const receiverOptions = useMemo(() => {
    return scanned
      .filter((a) => !!a.bundle_id)
      .map((a) => ({
        id: a.bundle_id as string,
        label: `${a.name} — ${a.bundle_id}`,
        req: bestReq(a),
      }))
  }, [scanned])

  const set = (i: number, next: Partial<AppleEventReceiver>) => {
    const copy = receivers.slice()
    copy[i] = { ...copy[i], ...next }
    props.onChange(copy)
  }

  return (
    <div style={{ marginTop: 10 }}>
      <div className="note" style={{ marginBottom: 10, display:'flex', justifyContent:'space-between', gap:10 }}>
        <div><b>AppleEvents</b> rules require a receiver (target process) per rule.</div>
        <Tip
          title="AppleEvents receiver"
          body="AppleEvents is special: you must specify which target process can receive events. You can select a receiver from scanned apps or fill it manually."
          links={[
            { label: 'Apple Docs', href: 'https://support.apple.com/guide/deployment/privacy-preferences-policy-control-payload-dep38df53c2a/web' },
          ]}
        />
      </div>

      {receivers.map((r, i) => (
        <div key={i} className="serviceCard" style={{ marginBottom: 10 }}>
          <div className="serviceTop">
            <div>
              <div className="serviceTitle">Receiver #{i + 1}</div>
              <div className="serviceNote">Define the target process that will receive AppleEvents.</div>
            </div>
            <button type="button" className="btn btnDanger btnSmall" onClick={() => props.onChange(receivers.filter((_, idx) => idx !== i))}>
              <Trash /> Remove
            </button>
          </div>

          {receiverOptions.length ? (
            <div style={{ marginTop: 12 }}>
              <div className="label">Pick receiver from scanned apps</div>
              <select
                className="select"
                value=""
                onChange={(e) => {
                  const v = e.target.value
                  const opt = receiverOptions.find((o) => o.id === v)
                  if (!opt) return
                  set(i, { identifier_type: 'bundleID', identifier: opt.id, code_requirement: opt.req })
                }}
              >
                <option value="">Select…</option>
                {receiverOptions.map((o) => (
                  <option key={o.id} value={o.id}>{o.label}</option>
                ))}
              </select>
              <div className="help">This fills receiver bundle id + code requirement automatically.</div>
            </div>
          ) : null}

          <div style={{ marginTop: 12 }}>
            <div className="label">Receiver identifier type</div>
            <Segment<IdentifierType>
              value={r.identifier_type}
              options={[
                { value: 'bundleID', label: 'Bundle ID' },
                { value: 'path', label: 'Path' },
              ]}
              onChange={(v) => set(i, { identifier_type: v })}
              small
            />
          </div>

          <div className="row" style={{ marginTop: 12 }}>
            <div className="col">
              <div className="label">Receiver identifier</div>
              <input className="input" value={r.identifier} onChange={(e) => set(i, { identifier: e.target.value })} placeholder="com.apple.Terminal" />
            </div>
            <div className="col">
              <div className="label">Receiver code requirement</div>
              <textarea
                className="textarea"
                value={r.code_requirement}
                onChange={(e) => set(i, { code_requirement: e.target.value })}
                placeholder='identifier "com.apple.Terminal" and anchor apple generic ...'
              />
            </div>
          </div>
        </div>
      ))}

      <button
        type="button"
        className="btn btnGhost btnSmall"
        onClick={() =>
          props.onChange([
            ...receivers,
            { identifier: '', identifier_type: 'bundleID', code_requirement: '' },
          ])
        }
      >
        <Plus /> Add receiver
      </button>
    </div>
  )
}
