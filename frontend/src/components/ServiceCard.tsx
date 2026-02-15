import React, { useState } from 'react'
import type { AppleEventReceiver, Policy, ScannedApp, ServiceMeta } from '../types'
import { Segment } from '../ui/Segment'
import ReceiversEditor from './ReceiversEditor'
import Tip from '../ui/Tip'

export default function ServiceCard(props: {
  service: ServiceMeta
  value: Policy
  onChange: (v: Policy) => void

  comment?: string
  onCommentChange?: (v: string) => void
  onCommentRemove?: () => void

  appleEventsReceivers?: AppleEventReceiver[]
  onAppleEventsReceiversChange?: (next: AppleEventReceiver[]) => void
  scanned?: ScannedApp[]
}) {
  const s = props.service
  const [commentOpen, setCommentOpen] = useState<boolean>(props.comment !== undefined)

  const options = (() => {
    if (s.restriction === 'deny_only') {
      return [
        { value: 'unset' as const, label: 'Not set' },
        { value: 'deny' as const, label: 'Deny' },
      ]
    }
    if (s.restriction === 'deny_or_std_user') {
      return [
        { value: 'unset' as const, label: 'Not set' },
        { value: 'deny' as const, label: 'Deny' },
        { value: 'allow_std_user' as const, label: 'Let user decide' },
      ]
    }
    return [
      { value: 'unset' as const, label: 'Not set' },
      { value: 'allow' as const, label: 'Allow' },
      { value: 'deny' as const, label: 'Deny' },
    ]
  })()

  const showComment = props.value !== 'unset' && commentOpen

  return (
    <div className="serviceCard">
      <div className="serviceTop">
        <div>
          <div className="serviceTitle">
            {s.label}
            <Tip
              title={s.label}
              body={s.note}
              links={[
                { label: 'Apple PPPC docs', href: 'https://support.apple.com/guide/deployment/privacy-preferences-policy-control-payload-dep38df53c2a/web' },
              ]}
            />
          </div>
          <div className="serviceNote">{s.note}</div>
        </div>
        {s.restriction !== 'allow_deny' ? <div className="badge badgeWarn">Restricted</div> : <div className="badge badgeOk">Configurable</div>}
      </div>

      <div style={{ marginTop: 12 }}>
        <Segment value={props.value} options={options} onChange={(v) => {
          props.onChange(v)
          if (v === 'unset') {
            props.onCommentRemove?.()
          }
        }} />
      </div>

      {props.value !== 'unset' ? (
        <div style={{ marginTop: 10 }}>
          <div className="pillRow">
            <button
              type="button"
              className={`pill ${commentOpen ? 'pillOn' : ''}`}
              onClick={() => {
                const next = !commentOpen
                setCommentOpen(next)
                if (next && props.comment === undefined) props.onCommentChange?.('')
              }}
            >
              📝 Comment
            </button>
            {props.comment !== undefined ? (
              <button
                type="button"
                className="pill"
                onClick={() => {
                  setCommentOpen(false)
                  props.onCommentRemove?.()
                }}
              >
                Remove
              </button>
            ) : null}
          </div>

          {showComment ? (
            <div style={{ marginTop: 8 }}>
              <input
                className="input"
                value={props.comment ?? ''}
                onChange={(e) => props.onCommentChange?.(e.target.value)}
                placeholder="Optional comment (stored in payload as Comment)"
              />
              <div className="help">Common admin note. Apple documents Comment as “not used”, but it is allowed.</div>
            </div>
          ) : null}
        </div>
      ) : null}

      {s.key === 'AppleEvents' && props.value !== 'unset' ? (
        <ReceiversEditor receivers={props.appleEventsReceivers ?? []} onChange={props.onAppleEventsReceiversChange ?? (() => {})} scanned={props.scanned as any} />
      ) : null}
    </div>
  )
}
