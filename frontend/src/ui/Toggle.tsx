import React from 'react'

export default function Toggle(props: {
  value: boolean
  onChange: (v: boolean) => void
  labelOn: string
  labelOff: string
  title?: string
}) {
  return (
    <button
      type="button"
      className={`pill ${props.value ? 'pillOn' : ''}`}
      onClick={() => props.onChange(!props.value)}
      title={props.title}
    >
      {props.value ? props.labelOn : props.labelOff}
    </button>
  )
}
