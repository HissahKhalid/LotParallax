import type { Event, Lot, Position, Run, World } from './types'

export type HoldState = 'stock' | 'held' | 'unknown'
export type View = {
  lots: Set<string>; edges: Set<string>; holds: Record<string, HoldState>
  active: string | null; traced: Set<string>; finished: boolean
}
export const edgeKey = (e: { source: string; target: string }) => e.source + '>' + e.target

/** Rebuild what the agent knew after its first `n` calls, from tool results only. */
export function observe(events: Event[], n: number): View {
  const view: View = { lots: new Set(), edges: new Set(), holds: {}, active: null, traced: new Set(), finished: false }
  const home: Record<string, string> = {}
  const see = (p: Position) => {
    view.lots.add(p.lot_id)
    home[p.position_id] = p.lot_id
    view.holds[p.position_id] = p.status === 'held' ? 'held' : 'stock'
  }
  for (const { tool, arguments: args, result } of events.slice(0, n)) {
    const { data, success } = result
    if (tool === 'finish') view.finished = true
    if (tool === 'hold_position') {
      view.active = home[args.position_id] ?? view.active
      if (!success && result.retryable) view.holds[args.position_id] = 'unknown'
    }
    if (!success) continue
    if (tool === 'list_notice') { view.lots.add(data.source_lot); view.traced.add(data.source_lot); view.active = data.source_lot }
    if (tool === 'get_lot') { view.lots.add(data.lot_id); view.active = data.lot_id }
    if (tool === 'list_lineage') {
      view.active = args.lot_id
      view.lots.add(args.lot_id)
      for (const e of data.edges) {
        view.edges.add(edgeKey(e)); view.lots.add(e.target)
        if (view.traced.has(e.source)) view.traced.add(e.target)
      }
    }
    if (tool === 'locate_inventory') {
      data.positions.forEach(see)
      view.active = args.lot_id ?? view.active
    }
    if (data.position) see(data.position)
  }
  return view
}

/** The full world once it is unsealed; until then, only what the agent has found. */
export function worldOf(run: Run): World {
  const sealed = run.report?.seal_payload
  return sealed ? JSON.parse(sealed).world : run.observed
}
export const sourceOf = (run: Run): string | null =>
  run.report?.seal_payload ? JSON.parse(run.report.seal_payload).world.source
    : run.events.find(e => e.tool === 'list_notice')?.result.data.source_lot ?? null

export type Node = { lot: Lot; position?: Position; x: number; z: number; depth: number }

/** Lay lots out left to right by processing step, ordered to keep conveyors from crossing. */
export function layout(world: World): Node[] {
  const depth: Record<string, number> = {}
  const parents: Record<string, string[]> = {}, children: Record<string, string[]> = {}
  for (const l of world.lots) { depth[l.lot_id] = 0; parents[l.lot_id] = []; children[l.lot_id] = [] }
  const edges = world.edges.filter(e => e.source in depth && e.target in depth)
  for (const e of edges) { parents[e.target].push(e.source); children[e.source].push(e.target) }
  for (let i = 0; i < world.lots.length; i++)
    for (const e of edges) depth[e.target] = Math.max(depth[e.target], depth[e.source] + 1)
  for (const l of world.lots)  // late joiners sit just before the lot they feed
    if (!parents[l.lot_id].length && children[l.lot_id].length)
      depth[l.lot_id] = Math.min(...children[l.lot_id].map(c => depth[c])) - 1

  const rows: string[][] = []
  for (const l of world.lots) (rows[depth[l.lot_id]] ??= []).push(l.lot_id)
  const slot: Record<string, number> = {}
  const place = () => rows.forEach(r => r?.forEach((id, i) => (slot[id] = i - (r.length - 1) / 2)))
  place()
  for (let pass = 0; pass < 8; pass++) {
    const near = pass % 2 ? children : parents
    const pull = (id: string) => near[id].length ? near[id].reduce((s, x) => s + slot[x], 0) / near[id].length : slot[id]
    rows.forEach(r => { const at = Object.fromEntries(r.map(id => [id, pull(id)])); r.sort((a, b) => at[a] - at[b]) })
    place()
  }
  const last = rows.length - 1
  const at = Object.fromEntries(world.positions.map(p => [p.lot_id, p]))
  return world.lots.map(lot => ({
    lot, position: at[lot.lot_id], depth: depth[lot.lot_id],
    x: (depth[lot.lot_id] - last / 2) * 5, z: slot[lot.lot_id] * 3.3,
  }))
}
