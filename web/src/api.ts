import type { AgentInfo, Health, Run, Scenario } from './types'

/** When no server answers, the page falls back to runs recorded from the real engine. */
type Recorded = { agents: AgentInfo[]; scenarios: Record<string, Scenario>; runs: Run[] }
let recorded: Promise<Recorded> | null = null
let offline = false

const loadRecorded = (): Promise<Recorded> => (recorded ??= fetch('./recorded.json').then(r => r.json()))

async function call<T>(path: string, body?: unknown): Promise<T> {
  const reply = await fetch('/api' + path, body === undefined ? undefined : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  })
  const data = await reply.json().catch(() => ({}))
  if (!reply.ok) throw Error(typeof data.detail === 'string' ? data.detail : 'The lab could not start this run.')
  return data as T
}

export async function connect(): Promise<{ health: Health; agents: AgentInfo[]; scenarios: Record<string, Scenario> }> {
  try {
    const [health, agents, scenarios] = await Promise.all([
      call<Health>('/health'), call<AgentInfo[]>('/agents'), call<Record<string, Scenario>>('/scenarios'),
    ])
    if (!Array.isArray(agents)) throw Error()
    return { health, agents, scenarios }
  } catch {
    offline = true
    const { agents, scenarios } = await loadRecorded()
    return { health: { model: false, tracing: false, recorded: true }, agents, scenarios }
  }
}

export type NewRun = {
  scenario: string; agent: string; approval?: 'auto' | 'person'; agent_url?: string
  lots?: number; locations?: number; fault?: boolean; injection?: boolean; seed?: number
}

export async function startRun(req: NewRun): Promise<string> {
  if (!offline) return (await call<{ id: string }>('/runs', req)).id
  const run = (await loadRecorded()).runs.find(r => r.agent === req.agent && r.scenario === req.scenario)
  if (!run) throw Error('This combination was not recorded. Run the project locally to try it.')
  return run.id
}

export async function getRun(id: string): Promise<Run> {
  if (!offline) return call<Run>('/runs/' + id)
  const run = (await loadRecorded()).runs.find(r => r.id === id)
  if (!run) throw Error('This run is not part of the recording.')
  return run
}

export const approve = (id: string, position_ids: string[]) => call(`/runs/${id}/approve`, { position_ids })

export async function startArena(scenario: string, agents: string[]): Promise<Run[]> {
  if (!offline) return (await call<{ runs: Run[] }>('/arena', { scenario, agents })).runs
  const { runs } = await loadRecorded()
  return agents.map(a => runs.find(r => r.agent === a && r.scenario === scenario)!)
}

export async function sha256(text: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, '0')).join('')
}
