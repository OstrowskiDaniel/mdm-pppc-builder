import React, { useMemo } from 'react'
import { buildSideBySideDiff } from './diff'

type Props = {
  leftTitle: string
  rightTitle: string
  leftText: string
  rightText: string
  maxRows?: number
  data?: ReturnType<typeof buildSideBySideDiff> | null
}

function classForCell(op: 'equal' | 'insert' | 'delete'): string {
  if (op === 'insert') return 'diffCellIns'
  if (op === 'delete') return 'diffCellDel'
  return 'diffCellEq'
}

export default function DiffView({ leftTitle, rightTitle, leftText, rightText, maxRows = 3500, data }: Props) {
  const computed = useMemo(() => {
    if (data) return null
    return buildSideBySideDiff(leftText, rightText)
  }, [data, leftText, rightText])
  const effective = data ?? computed ?? buildSideBySideDiff(leftText, rightText)
  const rows = effective.rows
  const stats = effective.stats

  const clipped = rows.length > maxRows
  const shown = clipped ? rows.slice(0, maxRows) : rows

  let lnL = 0
  let lnR = 0

  return (
    <div className="diffBox">
      <div className="diffBar">
        <div className="diffBarLeft">
          <div className="diffTitle">{leftTitle}</div>
          <div className="diffMeta">
            {stats.changedRows === 0 ? (
              <span className="badge badgeOk">No changes</span>
            ) : (
              <>
                <span className="badge badgeSoft">{stats.replace} modified</span>
                <span className="badge badgeSoft">{stats.insert} added</span>
                <span className="badge badgeSoft">{stats.delete} removed</span>
              </>
            )}
            {clipped ? <span className="badge badgeWarn">Showing first {maxRows} rows</span> : null}
          </div>
        </div>
        <div className="diffTitle" style={{ opacity: 0.9 }}>{rightTitle}</div>
      </div>

      <div className="diffTable" role="table" aria-label="diff">
        {shown.map((r, idx) => {
          const leftOp = r.leftOp || 'equal'
          const rightOp = r.rightOp || 'equal'
          const hasLeft = (r.left ?? '') !== ''
          const hasRight = (r.right ?? '') !== ''
          if (hasLeft) lnL++
          if (hasRight) lnR++

          return (
            <div key={idx} className="diffRow" role="row">
              <div className={`diffCell ${classForCell(leftOp)}`} role="cell">
                <div className="diffLn">{hasLeft ? lnL : ''}</div>
                <pre className="diffTxt">{r.left ?? ''}</pre>
              </div>
              <div className={`diffCell ${classForCell(rightOp)}`} role="cell">
                <div className="diffLn">{hasRight ? lnR : ''}</div>
                <pre className="diffTxt">{r.right ?? ''}</pre>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
