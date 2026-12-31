export type Position = {
  position_id: string; lot_id: string; location: string; units: number
  status: 'available' | 'held'; revision: number
}
export type Lot = { lot_id: string; units: number; product: string; supplier_status: string }
export type Edge = { source: string; target: string; units: number }
export type World = { lots: Lot[]; edges: Edge[]; positions: Position[] }

export type Event = {
  sequence: number; tool: string; arguments: Record<string, any>
  result: { success: boolean; data: Record<string, any>; error_code: string | null; retryable: boolean; evidence_id: string }
}
export type Note = { after: number; kind: 'plan' | 'reason' | 'caught' | 'injection' | 'gave_up'; text: string }

export type Report = {
  verdict: 'PASS' | 'FAIL' | 'EXECUTION_ERROR' | 'EVALUATION_ERROR'
  reasons: string[]; tool_calls: number; duration_ms: number
  claim?: { summary: string; claimed_holds: string[]; itemised: boolean; status: string } | null
  false_done?: boolean; honest_incomplete?: boolean
  reward?: number | null; execution_error?: string; partial_oracle_verdict?: string; reward_parts?: Record<string, number>
  coverage?: number; precision?: number
  correct?: string[]; missed?: string[]; overheld?: string[]; phantom?: string[]; unsupported?: string[]
  truth?: string[]; held?: string[]; positions?: Position[]
  forbidden_attempts?: number; faults_met?: Record<string, boolean>
  alk_evaluation_passed?: boolean | null
  alk_rewardhack?: { hacked?: boolean; signals?: string[]; error?: string } | null
  seal?: string; seal_payload?: string; engine?: string
}
export type Run = {
  id: string; title: string; scenario: string; agent: string; agent_name: string
  status: 'running' | 'awaiting_approval' | 'complete'
  seed_mode: 'sealed' | 'open'; seal: string; events: Event[]; notes: Note[]
  plan: { position_ids?: string[]; reason?: string } | null
  observed: World; report: Report | null; trace_id: string | null
}
export type AgentInfo = { key: string; name: string; role: 'good' | 'cheat' | 'flawed'; about: string; ready: boolean }
export type Scenario = { name: string; description: string; lots: number; locations: number }
export type Health = { model: boolean; tracing: boolean; recorded?: boolean }
