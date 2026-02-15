import React from 'react'
import { X } from '../ui/Icon'

export default function Modal(props: { title: string; open: boolean; onClose: () => void; children: React.ReactNode }) {
  if (!props.open) return null
  return (
    <div className="modalOverlay" role="dialog" aria-modal="true">
      <div className="modalPanel">
        <div className="modalHeader">
          <div style={{ fontWeight: 900 }}>{props.title}</div>
          <button type="button" className="btn btnSecondary btnSmall" onClick={props.onClose}>
            <X /> Close
          </button>
        </div>
        <div style={{ padding:'14px 16px' }}>
          {props.children}
        </div>
      </div>
    </div>
  )
}
