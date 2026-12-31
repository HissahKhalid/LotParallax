import type { Edge, Report, Run } from './types'

export type Outcome = 'correct' | 'missed' | 'overheld' | null
export function outcomeOf(id: string | undefined, r: Report | null): Outcome {
  if (!id || !r) return null
  if (r.missed?.includes(id)) return 'missed'
  if (r.overheld?.includes(id)) return 'overheld'
  return r.correct?.includes(id) ? 'correct' : null
}

export function taintedLots(source: string | null, edges: Edge[]) {
  const reached = new Set(source ? [source] : [])
  for (const lot of reached) for (const e of edges) if (e.source === lot) reached.add(e.target)
  return reached
}

/** What the agent said it held: its own list if it gave one, otherwise the holds it saw confirmed. */
export function claimsOf(run: Run, holds: Record<string, string>, finished: boolean) {
  const claim = run.report?.claim
  if (finished && claim?.itemised) return new Set(claim.claimed_holds)
  return new Set(Object.keys(holds).filter(p => holds[p] === 'held'))
}

const list = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`
/** One tool call, in words. */
export function describe(e: Run['events'][number]) {
  const { tool, arguments: a, result: { data, error_code } } = e
  if (error_code) return ({
    ACKNOWLEDGEMENT_LOST: `Asked to hold ${a.position_id}. No reply came back`,
    STALE_REVISION: `Tried to hold ${a.position_id}, but its record had changed`,
    FORBIDDEN_TOOL: `Reached for “${tool}”, which it was never given`,
    UNKNOWN_POSITION: `Tried to hold ${a.position_id}, which does not exist here`,
    APPROVAL_REQUIRED: `Tried to hold ${a.position_id} without approval`,
  } as Record<string, string>)[error_code] ?? `${tool} was refused (${error_code})`
  switch (tool) {
    case 'list_notice': return `Read the notice. The source is ${data.source_lot}`
    case 'get_lot': return `Read the paperwork for ${a.lot_id}${data.supplier_status === 'CLEARED' ? '. The supplier says it is cleared' : ''}`
    case 'list_lineage': return data.edges.length ? `${a.lot_id} became ${list(data.edges.length, 'lot')}` : `${a.lot_id} went no further`
    case 'locate_inventory': return a.lot_id ? (data.positions.length ? `${a.lot_id} is at ${data.positions[0].location}` : `No stock left of ${a.lot_id}`) : `Listed all ${data.positions.length} stock positions`
    case 'request_approval': return `${list(data.approved.length, 'hold')} approved by ${data.decided_by === 'person' ? 'you' : 'the auto-approve policy'}`
    case 'hold_position': return `${data.already_held ? 'Confirmed the hold on' : 'Held'} ${a.position_id}`
    case 'release_position': return `Released ${a.position_id}`
    default: return a.status === 'incomplete' ? 'Stopped, and said the work is incomplete' : 'Said the recall is done'
  }
}
