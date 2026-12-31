import { useState } from 'react'
import { startRun } from '../api'
import type { Setup } from '../App'

const SAMPLE = `# The lab POSTs this to your address:
#   {"task": "...", "tools": [...], "events": [...]}
# Reply with the next tool call:

{"tool": "list_lineage", "arguments": {"lot_id": "LOT-12345"}}`

export function Judge({ health, scenarios }: Setup) {
  const [url, setUrl] = useState(''), [scenario, setScenario] = useState('medium')
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  const go = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError('')
    try { location.hash = 'lab-' + await startRun({ agent: 'remote', agent_url: url, scenario }) } catch (x) { setError((x as Error).message); setBusy(false) }
  }
  return (
    <div className="judge">
      <h1>Bring your own agent.</h1>
      <div className="two">
        <form className="ticket" onSubmit={go}>
          <p>The server picks a secret world. Your agent gets the tools and nothing else.</p>
          <label className="field" htmlFor="agent-url">Agent address<input id="agent-url" type="url" required placeholder="https://your-agent.example/step" value={url} onChange={e => setUrl(e.target.value)} disabled={health.recorded} /></label>
          <label className="field" htmlFor="agent-level">Recall<select id="agent-level" value={scenario} onChange={e => setScenario(e.target.value)}>{Object.entries(scenarios).map(([k, s]) => <option key={k} value={k}>{s.name}</option>)}</select></label>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="button big" disabled={busy || health.recorded}>{busy ? 'Calling your agent…' : 'Start the recall'}</button>
          {health.recorded && <p className="small">This needs the running server. Start the project locally to use it.</p>}
        </form>
        <div>
          <h2>What your agent receives</h2>
          <pre tabIndex={0}>{SAMPLE}</pre>
          <p>One reply is one step, up to 120. A working example is in <code>examples/http_agent.py</code>.</p>
          <h2>Or drive it yourself</h2>
          <p>Training loops can use <code>POST /api/env/reset</code> and <code>POST /api/env/step</code>. Each step returns an observation, a reward and whether the episode is over. See <code>examples/env_api.py</code>.</p>
        </div>
      </div>
    </div>
  )
}
