import React from 'react'

type Opt<T extends string> = { value: T; label: string; disabled?: boolean }

export function Segment<T extends string>(props: {
  value: T
  options: Opt<T>[]
  onChange: (v: T) => void
  small?: boolean
}) {
  const { value, options, onChange, small } = props
  return (
    <div className="pillRow" role="radiogroup" aria-label="option">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          className={`pill ${value === o.value ? 'pillOn' : ''}`}
          onClick={() => onChange(o.value)}
          disabled={o.disabled}
          style={small ? { padding: '7px 9px', fontSize: 12 } : undefined}
          aria-checked={value === o.value}
          role="radio"
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
