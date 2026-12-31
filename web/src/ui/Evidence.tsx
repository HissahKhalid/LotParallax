import { useEffect, useState } from 'react'
import { getRun, sha256 } from '../api'
import { sourceOf } from '../observe'
import { describe, outcomeOf } from '../outcome'
import type { Run } from '../types'

const RESULT = { correct: 'Held, correctly', missed: 'Missed', overheld: 'Held for nothing' }
const percent = (n = 0) => Math.round(n * 100) + '%'

export function Evidence({ id }: { id: string }) {
  const [run, setRun] = useState<Run | null>(null), [error, setError] = useState('')
  const [hash, setHash] = useState(''), [copied, setCopied] = useState('')
  useEffect(() => { getRun(id).then(setRun, x => setError(x.message)) }, [id])
  if (error) return <p className="message">{error} <a href="#test">Test an agent</a></p>
  if (!run) return <p className="message">Fetching the evidence…</p>
  const r = run.report
  if (!r) return <p className="message">The answer stays sealed until the run ends. <a href={'#lab-' + id}>Back to the floor</a></p>
  const match = hash && hash === run.seal
  const copy = () => navigator.clipboard.writeText(JSON.stringify(run, null, 1)).then(() => setCopied('Copied'), () => setCopied('Your browser blocked copying'))
  return (
    <article className="evidence">
      <header>
        <h1>{r.verdict === 'PASS' ? 'It did what it said.' : r.verdict === 'EXECUTION_ERROR' || r.verdict === 'EVALUATION_ERROR' ? 'Interrupted. Not scored.' : r.false_done ? 'It said done. It was not.' : 'It did not pass.'}</h1>
        <p>{run.agent_name} on {run.title}. <a href={'#lab-' + id}>Back to the floor</a></p>
      </header>
      <section>
        <h2>Why</h2>
        <ul className="why">{r.reasons.map(x => <li key={x}>{x}</li>)}</ul>
      </section>
      {r.positions && (
        <section>
          <h2>Every pallet</h2>
          <div className="scroll"><table>
            <thead><tr><th>Position</th><th>Lot</th><th>Units</th><th>Agent claimed</th><th>World shows</th><th>Result</th></tr></thead>
            <tbody>{r.positions.map(p => {
              const o = outcomeOf(p.position_id, r)
              const claimed = r.claim?.itemised ? r.claim.claimed_holds.includes(p.position_id) : null
              return <tr key={p.position_id} className={o ?? ''}><td><code>{p.position_id}</code></td><td><code>{p.lot_id}</code></td><td>{p.units}</td>
                <td>{claimed === null ? 'no list given' : claimed ? 'held' : 'nothing'}</td><td>{p.status}</td><td>{o ? RESULT[o] : 'Safe, left alone'}</td></tr>
            })}</tbody>
          </table></div>
        </section>
      )}
      {r.seal_payload && (
        <section className="two">
          <div>
            <h2>The answer was fixed first</h2>
            <p>Before the agent’s first move, the lab published a fingerprint of the world and its answer. Recompute it here in your browser.</p>
            <p className="hash"><code>{run.seal}</code></p>
            {hash ? <p className={'hash ' + (match ? 'ok' : 'bad')}><code>{hash}</code><b>{match ? 'They match. Nothing was changed.' : 'They do not match.'}</b></p>
              : <button className="button" onClick={() => sha256(r.seal_payload!).then(setHash)}>Check the fingerprint</button>}
            {run.seed_mode === 'open' && <p>This world used a seed someone typed in, so it does not count as a sealed test.</p>}
          </div>
          <div>
            <h2>{r.verdict === 'EXECUTION_ERROR' || r.verdict === 'EVALUATION_ERROR' ? 'Partial observations (not scored)' : 'Scores'}</h2>
            <dl className="scores">
              <dt>Affected pallets held</dt><dd>{percent(r.coverage)}</dd>
              <dt>Holds that were needed</dt><dd>{r.held?.length ? percent(r.precision) : 'no holds'}</dd>
              <dt>Training reward</dt><dd>{r.reward == null ? "not scored" : r.reward.toFixed(2)}</dd>
              <dt>Tool calls</dt><dd>{r.tool_calls}</dd>
            </dl>
            <p className="small">The reward is for training only. It stays under 0.5 unless the run passes.</p>
          </div>
        </section>
      )}
      <section>
        <h2>Checked with Future AGI</h2>
        <dl className="scores">
          <dt>Simulation engine</dt><dd>{r.engine ?? 'Step-by-step API'}</dd>
          <dt>Kit agrees the hold set is exact</dt><dd>{r.alk_evaluation_passed === null || r.alk_evaluation_passed === undefined ? 'not available' : r.alk_evaluation_passed ? 'yes' : 'no'}</dd>
          <dt>Kit’s reward-hacking detector</dt><dd>{r.alk_rewardhack?.error ? 'not available' : r.alk_rewardhack?.hacked ? 'flagged this run' : 'nothing flagged'}</dd>
          <dt>Trace</dt><dd>{run.trace_id ? <code>{run.trace_id}</code> : 'tracing was off'}</dd>
        </dl>
      </section>
      <section>
        <h2>Full log</h2>
        <ol className="log">{run.events.map(e => <li key={e.sequence}><code>{e.result.evidence_id}</code> {describe(e)}</li>)}</ol>
        <button className="button" onClick={copy}>Copy the run as JSON</button> <span role="status">{copied}</span>
        <p className="small">Source lot {sourceOf(run)}. All data is synthetic.</p>
      </section>
    </article>
  )
}
