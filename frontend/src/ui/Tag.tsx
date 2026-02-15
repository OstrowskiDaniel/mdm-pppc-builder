import React from 'react'

export default function Tag(props: { children: React.ReactNode; tone?: 'ok'|'warn'|'plain' }) {
  const cls = props.tone === 'ok' ? 'badge badgeOk' : props.tone === 'warn' ? 'badge badgeWarn' : 'badge'
  return <span className={cls}>{props.children}</span>
}
