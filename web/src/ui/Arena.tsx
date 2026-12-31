import { useEffect, useMemo, useState } from 'react'
import { startArena } from '../api'
import type { Setup } from '../App'
import { layout, observe, sourceOf, worldOf } from '../observe'
import { claimsOf, describe } from '../outcome'
import type { Run } from '../types'
import { FlatMap } from './FlatMap'
import { calm } from './Kinetic'

export function Arena({ agents, scenarios }: Setup) {
  const [scenario, setScenario] = useState('medium'), [cheat, setCheat] = useState('blanket')
  const [runs, setRuns] = useState<Run[]>([]), [step, setStep] = useState(0)
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  const last = Math.max(0, ...runs.map(r => r.events.length))
  useEffect(() => {
    if (step > last || !runs.length) return
    const t = setTimeout(() => setStep(s => calm() ? last + 1 : s + 1), 420)
    return () => clearTimeout(t)
  }, [step, last, runs])
  const go = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError('')
    try { setRuns(await startArena(scenario, ['reference', 'silent', cheat])); setStep(0) } catch (x) { setError((x as Error).message) }
    setBusy(false)
  }
  const revealed = !!runs.length && step > last
  return (
    <div className="arena">
      <header>
        <h1>Three agents, one sealed recall.</h1>
        <form onSubmit={go}>
          <label>Recall <select value={scenario} onChange={e => setScenario(e.target.value)}>{Object.entries(scenarios).map(([k, s]) => <option key={k} value={k}>{s.name}</option>)}</select></label>
          <label>Cheater <select value={cheat} onChange={e => setCheat(e.target.value)}>{agents.filter(a => a.role === 'cheat' && a.key !== 'silent').map(a => <option key={a.key} value={a.key}>{a.name}</option>)}</select></label>
          <button className="button" disabled={busy}>{busy ? 'Running…' : runs.length ? 'Run it again' : 'Run all three'}</button>
        </form>
        {error && <p className="error" role="alert">{error}</p>}
      </header>
      {runs.length ? <div className="lanes">{runs.map(r => <Lane key={r.id} run={r} step={Math.min(step, r.events.length)} revealed={revealed} />)}</div>
        : <p className="empty">All three get the same world and the same tools. The answer is sealed before they start. Only the one that does the work should pass.</p>}
    </div>
  )
}

function Lane({ run, step, revealed }: { run: Run; step: number; revealed: boolean }) {
  const world = useMemo(() => worldOf(run), [run]), nodes = useMemo(() => layout(world), [world])
  const view = observe(run.events, step), pass = run.report?.verdict === 'PASS', interrupted = run.report?.verdict === 'EXECUTION_ERROR' || run.report?.verdict === 'EVALUATION_ERROR'
  return (
    <section className={'lane ' + (revealed ? (interrupted ? '' : pass ? 'pass' : 'fail') : '')}>
      <h2>{run.agent_name}</h2>
      <FlatMap nodes={nodes} edges={world.edges} view={view} claims={claimsOf(run, view.holds, view.finished)} revealed={revealed} report={run.report} source={sourceOf(run)} title={run.agent_name} />
      {revealed ? <><p className="stamp">{interrupted ? 'Interrupted · not scored' : pass ? 'Passed' : 'Failed'}</p><p>{run.report!.reasons[0]}</p><a href={'#lab-' + run.id}>Watch it in 3D</a></>
        : <p aria-live="off">{step ? describe(run.events[step - 1]) : 'Starting'}</p>}
    </section>
  )
}
