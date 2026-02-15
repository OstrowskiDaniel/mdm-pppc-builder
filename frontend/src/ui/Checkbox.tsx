import React from 'react'

export default function Checkbox(props: {
  checked: boolean
  onChange: (v: boolean) => void
  label: React.ReactNode
  sub?: React.ReactNode
  right?: React.ReactNode
  disabled?: boolean
}) {
  return (
    <label className="checkRow" style={{
      cursor: props.disabled ? 'not-allowed' : 'pointer',
      opacity: props.disabled ? 0.6 : 1,
    }}>
      <input
        type="checkbox"
        checked={props.checked}
        onChange={(e) => props.onChange(e.target.checked)}
        disabled={props.disabled}
        style={{ marginTop: 4 }}
      />
      <div style={{ flex: 1 }}>
        <div style={{ fontWeight: 900, fontSize: 13 }}>{props.label}</div>
        {props.sub ? <div className="help">{props.sub}</div> : null}
      </div>
      {props.right ? <div>{props.right}</div> : null}
    </label>
  )
}
