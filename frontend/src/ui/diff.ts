export type DiffOp = 'equal' | 'insert' | 'delete'

export type DiffRow = {
  left?: string
  right?: string
  leftOp?: DiffOp
  rightOp?: DiffOp
}

export type DiffStats = {
  equal: number
  insert: number
  delete: number
  replace: number
  rows: number
  changedRows: number
}

type Op = { op: DiffOp; line: string }

function splitLines(s: string): string[] {
  // Keep this simple and predictable: split on \n and trim only trailing \r.
  return (s || '').split('\n').map((ln) => (ln.endsWith('\r') ? ln.slice(0, -1) : ln))
}

// Myers diff (line-based).
// Returns a forward-ordered list of operations.
function myers(a: string[], b: string[]): Op[] {
  const N = a.length
  const M = b.length
  const max = N + M

  // v maps diagonal k -> furthest x
  let v = new Map<number, number>()
  v.set(1, 0)
  const trace: Array<Map<number, number>> = []

  for (let d = 0; d <= max; d++) {
    const vNext = new Map<number, number>()
    for (let k = -d; k <= d; k += 2) {
      const down = k === -d
      const up = k !== d && (v.get(k - 1) ?? 0) < (v.get(k + 1) ?? 0)

      let x = 0
      if (down || up) {
        // insertion
        x = v.get(k + 1) ?? 0
      } else {
        // deletion
        x = (v.get(k - 1) ?? 0) + 1
      }
      let y = x - k

      // follow "snake"
      while (x < N && y < M && a[x] === b[y]) {
        x++
        y++
      }
      vNext.set(k, x)

      if (x >= N && y >= M) {
        trace.push(vNext)
        return backtrack(trace, a, b)
      }
    }
    trace.push(vNext)
    v = vNext
  }

  return backtrack(trace, a, b)
}

function backtrack(trace: Array<Map<number, number>>, a: string[], b: string[]): Op[] {
  const N = a.length
  const M = b.length
  let x = N
  let y = M
  const ops: Op[] = []

  for (let d = trace.length - 1; d >= 0; d--) {
    const v = trace[d]
    const k = x - y

    let prevK: number
    const isDown = k === -d
    const isUp = k !== d && (v.get(k - 1) ?? 0) < (v.get(k + 1) ?? 0)
    if (isDown || isUp) {
      prevK = k + 1
    } else {
      prevK = k - 1
    }

    const vPrev = d > 0 ? trace[d - 1] : new Map<number, number>([[1, 0]])
    const prevX = vPrev.get(prevK) ?? 0
    const prevY = prevX - prevK

    // walk back through equal "snake"
    while (x > prevX && y > prevY) {
      ops.push({ op: 'equal', line: a[x - 1] })
      x--
      y--
    }

    if (d === 0) break

    // one edit step
    if (x === prevX) {
      // insertion
      ops.push({ op: 'insert', line: b[y - 1] })
      y--
    } else {
      // deletion
      ops.push({ op: 'delete', line: a[x - 1] })
      x--
    }
  }

  ops.reverse()
  return ops
}

export function buildSideBySideDiff(leftText: string, rightText: string): { rows: DiffRow[]; stats: DiffStats } {
  const left = splitLines(leftText)
  const right = splitLines(rightText)
  const ops = myers(left, right)

  const rows: DiffRow[] = []
  let eq = 0
  let ins = 0
  let del = 0
  let rep = 0

  for (let i = 0; i < ops.length; i++) {
    const op = ops[i]
    if (op.op === 'equal') {
      rows.push({ left: op.line, right: op.line, leftOp: 'equal', rightOp: 'equal' })
      eq++
      continue
    }

    // group deletes/inserts to form replacements where possible
    if (op.op === 'delete') {
      const deletes: string[] = []
      const inserts: string[] = []
      while (i < ops.length && ops[i].op === 'delete') {
        deletes.push(ops[i].line)
        i++
      }
      while (i < ops.length && ops[i].op === 'insert') {
        inserts.push(ops[i].line)
        i++
      }
      i--

      const n = Math.max(deletes.length, inserts.length)
      for (let j = 0; j < n; j++) {
        const l = deletes[j]
        const r = inserts[j]
        if (l != null && r != null) {
          rows.push({ left: l, right: r, leftOp: 'delete', rightOp: 'insert' })
          rep++
        } else if (l != null) {
          rows.push({ left: l, right: '', leftOp: 'delete', rightOp: 'equal' })
          del++
        } else if (r != null) {
          rows.push({ left: '', right: r, leftOp: 'equal', rightOp: 'insert' })
          ins++
        }
      }
      continue
    }

    // insert not preceded by delete
    if (op.op === 'insert') {
      rows.push({ left: '', right: op.line, leftOp: 'equal', rightOp: 'insert' })
      ins++
      continue
    }
  }

  const changedRows = rows.filter((r) => r.leftOp !== 'equal' || r.rightOp !== 'equal').length

  return {
    rows,
    stats: {
      equal: eq,
      insert: ins,
      delete: del,
      replace: rep,
      rows: rows.length,
      changedRows,
    },
  }
}
