import React from 'react'

export default function Tip(props: {
  title: string
  body: string
  links?: { label: string; href: string }[]
}) {
  return (
    <details className="tip">
      <summary aria-label="Help">?</summary>
      <div className="tipBox">
        <h4>{props.title}</h4>
        <p>{props.body}</p>
        {props.links?.length ? (
          <div className="tipLinks">
            {props.links.map((l) => (
              <a key={l.href} href={l.href} target="_blank" rel="noreferrer">
                {l.label}
              </a>
            ))}
          </div>
        ) : null}
      </div>
    </details>
  )
}
