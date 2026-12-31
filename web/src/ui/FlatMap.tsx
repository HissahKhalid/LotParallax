import { edgeKey, type Node, type View } from '../observe'
import { outcomeOf } from '../outcome'
import type { Edge, Report } from '../types'

const WORD = { correct: 'Held', missed: 'Missed', overheld: 'Held for nothing' }

/** The same floor as a flat, keyboard-friendly map. */
export function FlatMap({ nodes, edges, view, claims, revealed, report, source, onPick, title }: {
  nodes: Node[]; edges: Edge[]; view: View; claims: Set<string>; revealed: boolean; report: Report | null
  source: string | null; onPick?: (lot: string) => void; title: string
}) {
  const sx = 34, sz = 24, w = 132, h = 50
  const xs = nodes.map(n => n.x * sx), ys = nodes.map(n => n.z * sz)
  const x0 = Math.min(...xs, 0) - w / 2 - 10, y0 = Math.min(...ys, 0) - h / 2 - 10
  const W = Math.max(...xs, 0) + w / 2 + 10 - x0, H = Math.max(...ys, 0) + h / 2 + 10 - y0
  const at = Object.fromEntries(nodes.map(n => [n.lot.lot_id, n]))
  return (
    <svg className="flatmap" viewBox={`${x0} ${y0} ${W} ${H}`} role="group" aria-label={title}>
      {edges.map(e => {
        const a = at[e.source], b = at[e.target]
        if (!a || !b) return null
        const [ax, ay, bx, by] = [a.x * sx + w / 2, a.z * sz, b.x * sx - w / 2, b.z * sz], mid = (ax + bx) / 2
        const seen = revealed || view.edges.has(edgeKey(e))
        return <path key={edgeKey(e)} d={`M${ax} ${ay}C${mid} ${ay} ${mid} ${by} ${bx} ${by}`}
          className={seen ? (view.traced.has(e.source) && !revealed ? 'traced' : 'seen') : 'unseen'} />
      })}
      {nodes.map(n => {
        const pid = n.position?.position_id, hold = pid ? view.holds[pid] : undefined
        const seen = revealed || view.lots.has(n.lot.lot_id)
        const outcome = revealed ? outcomeOf(pid, report) : null
        const state = outcome ?? (hold === 'held' ? 'held' : hold === 'unknown' ? 'unknown' : pid && claims.has(pid) ? 'claimed' : n.lot.lot_id === source ? 'source' : 'plain')
        const word = outcome ? WORD[outcome] : { held: 'Held', unknown: 'No reply', claimed: 'Claimed', source: 'Source', plain: `${n.lot.units} units` }[state as string]
        if (!seen) return null
        const pick = () => onPick?.(n.lot.lot_id)
        return (
          <g key={n.lot.lot_id} transform={`translate(${n.x * sx - w / 2} ${n.z * sz - h / 2})`} className={'node ' + state + (view.active === n.lot.lot_id && !revealed ? ' active' : '')}
            {...(onPick ? { role: 'button', tabIndex: 0, onClick: pick, onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick() } } } : {})}
            aria-label={`${n.lot.lot_id}, ${word}`}>
            <rect width={w} height={h} /><text x="11" y="21">{n.lot.lot_id}</text><text x="11" y="39" className="word">{word}</text>
          </g>
        )
      })}
    </svg>
  )
}
