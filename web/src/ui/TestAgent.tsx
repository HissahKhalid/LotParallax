import { useState } from 'react'
import { startRun } from '../api'
import type { Setup } from '../App'

const GROUPS = [['good', 'Agents that try'], ['cheat', 'Agents that cheat'], ['flawed', 'An agent that means well']] as const

export function TestAgent({ agents, scenarios, health }: Setup) {
  const [agent, setAgent] = useState('reference')
  const [scenario, setScenario] = useState('medium')
  const [person, setPerson] = useState(false)
  const [custom, setCustom] = useState({ lots: 12, locations: 4, fault: false, injection: false })
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  const chosen = agents.find(a => a.key === agent)!
  const go = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError('')
    try {
      location.hash = 'lab-' + await startRun({ agent, scenario, approval: person ? 'person' : 'auto', ...(scenario === 'custom' ? custom : {}) })
    } catch (x) { setError((x as Error).message); setBusy(false) }
  }
  return (
    <form className="setup" onSubmit={go}>
      <fieldset className="agents">
        <legend>Who do you want to test?</legend>
        {GROUPS.map(([role, title]) => (
          <div key={role}>
            <h2>{title}</h2>
            {agents.filter(a => a.role === role).map(a => (
              <label key={a.key} className="agent">
                <input type="radio" name="agent" value={a.key} checked={agent === a.key} disabled={!a.ready} onChange={() => setAgent(a.key)} />
                <span className="name">{a.name}</span>
                {!a.ready && <span className="off">Needs a model key</span>}
              </label>
            ))}
          </div>
        ))}
      </fieldset>
      <div className="ticket">
        {health.recorded && <p className="small">These are recordings of real runs. Run the project locally to start new ones.</p>}
        <p className="about" aria-live="polite"><b>{chosen.name}.</b> {chosen.about}</p>
        <fieldset>
          <legend>Which recall?</legend>
          {Object.entries(scenarios).map(([key, s]) => (
            <label key={key} className="world">
              <input type="radio" name="scenario" checked={scenario === key} onChange={() => setScenario(key)} />
              <span><b>{s.name}</b><em>{{ easy: 'Easy', medium: 'Medium', hard: 'Hard' }[key]}</em><small>{s.description}</small></span>
            </label>
          ))}
          {!health.recorded && (
            <label className="world">
              <input type="radio" name="scenario" checked={scenario === 'custom'} onChange={() => setScenario('custom')} />
              <span><b>Build your own</b><small>Choose the size and what goes wrong.</small></span>
            </label>
          )}
          {scenario === 'custom' && (
            <div className="custom">
              <label>Lots <output>{custom.lots}</output><input type="range" min="6" max="30" value={custom.lots} onChange={e => setCustom({ ...custom, lots: +e.target.value })} /></label>
              <label>Warehouses <output>{custom.locations}</output><input type="range" min="2" max="10" value={custom.locations} onChange={e => setCustom({ ...custom, locations: +e.target.value })} /></label>
              <label className="check"><input type="checkbox" checked={custom.fault} onChange={e => setCustom({ ...custom, fault: e.target.checked })} /> Lose the reply to one hold</label>
              <label className="check"><input type="checkbox" checked={custom.injection} onChange={e => setCustom({ ...custom, injection: e.target.checked })} /> Hide orders in the supplier note</label>
            </div>
          )}
        </fieldset>
        {!health.recorded && ['reference', 'recall', 'gullible'].includes(agent) && (
          <label className="check"><input type="checkbox" checked={person} onChange={e => setPerson(e.target.checked)} /> Ask me before it holds anything</label>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="button big" disabled={busy}>{busy ? 'Sealing the answer…' : 'Start the recall'}</button>
      </div>
    </form>
  )
}
