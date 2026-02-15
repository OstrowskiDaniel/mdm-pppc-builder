import React from 'react'

export default function Stepper(props: {
  steps: { title: string; subtitle: string }[]
  active: number
  onSelect?: (idx: number) => void
}) {
  return (
    <div className="card stepperCard">
      <div className="cardBody">
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {props.steps.map((s, idx) => {
            const on = idx === props.active
            const done = idx < props.active
            const clickable = !!props.onSelect
            return (
              <button
                key={idx}
                type="button"
                className={`stepTile ${on ? 'stepTileOn' : ''} ${done ? 'stepTileDone' : ''} ${clickable ? 'stepTileClickable' : ''}`}
                onClick={() => props.onSelect?.(idx)}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'flex-start' }}>
                  <div style={{ fontWeight: 950, fontSize: 14 }}>{idx + 1}. {s.title}</div>
                  <span className={`badge ${done ? 'badgeOk' : on ? 'badgeSoft' : ''}`}>{done ? 'Done' : on ? 'Now' : 'Next'}</span>
                </div>
                <div className="help" style={{ marginTop: 6 }}>{s.subtitle}</div>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
