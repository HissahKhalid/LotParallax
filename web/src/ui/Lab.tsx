import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { approve, getRun } from '../api'
import { layout, observe, sourceOf, worldOf } from '../observe'
import { claimsOf, describe, outcomeOf, taintedLots } from '../outcome'
import { LabScene, type Inset } from '../three/Lab'
import { canUseWebGL, Stage } from '../three/Stage'
import type { Run } from '../types'
import { FlatMap } from './FlatMap'
import { calm } from './Kinetic'

const NOTE = { plan: 'Plan', reason: 'Why', caught: 'Caught its own mistake', injection: 'Ignored an order in the paperwork', gave_up: 'Stopped honestly' }

export function Lab({ id }: { id: string }) {
  const [run, setRun] = useState<Run | null>(null), [error, setError] = useState('')
  const [step, setStep] = useState(0), [playing, setPlaying] = useState(true)
  const [revealed, setRevealed] = useState(false), [flat, setFlat] = useState(() => !canUseWebGL())
  const [picked, setPicked] = useState<string | null>(null)
  const still = useMemo(calm, [])

  useEffect(() => {
    let live = true, timer = 0
    const poll = () => getRun(id).then(r => {
      if (!live) return
      setRun(r)
      if (r.status !== 'complete') timer = setTimeout(poll, 500)
    }, x => live && setError(x.message))
    poll()
    return () => { live = false; clearTimeout(timer) }
  }, [id])

  const count = run?.events.length ?? 0
  useEffect(() => {
    if (!playing || step >= count || revealed) return
    const slow = run!.events[step]?.tool === 'hold_position' ? 900 : 620
    const t = setTimeout(() => setStep(s => s + 1), step === 0 ? 1300 : slow)
    return () => clearTimeout(t)
  }, [playing, step, count, revealed, run])

  const world = useMemo(() => run && worldOf(run), [run])
  const nodes = useMemo(() => world ? layout(world) : [], [world])
  const source = useMemo(() => run && sourceOf(run), [run])
  const tainted = useMemo(() => taintedLots(source, world?.edges ?? []), [source, world])
  const view = useMemo(() => observe(run?.events ?? [], step), [run, step])
  const claims = useMemo(() => run ? claimsOf(run, view.holds, view.finished) : new Set<string>(), [run, view])
  const inset = useMemo<Inset>(() => innerWidth > 900 ? revealed ? { left: 40, right: 40, top: 80, bottom: 230 } : { left: 350, right: 335, top: 84, bottom: 100 } : { left: 8, right: 8, top: 64, bottom: innerHeight * 0.4 }, [revealed])
  const pick = useCallback((lot: string) => setPicked(lot), []), fail = useCallback(() => setFlat(true), [])

  if (error) return <p className="message">{error} <a href="#test">Test another agent</a></p>
  if (!run) return <p className="message">Opening the recall floor…</p>

  const { report } = run
  const ended = run.status === 'complete' && step >= count
  const scored = !!report?.seal_payload
  const pass = report?.verdict === 'PASS'
  const chosen = nodes.find(n => n.lot.lot_id === picked)
  const known = chosen && (revealed || view.lots.has(chosen.lot.lot_id))
  const scene = { nodes, edges: world!.edges, view, source, claims, revealed, report, onPick: pick }
  const jump = (n: number) => { setRevealed(false); setPlaying(false); setStep(n) }
  const waiting = run.status === 'awaiting_approval' && step >= count

  return (
    <div className={'lab' + (revealed ? ' revealed' : '') + (pass ? ' pass' : '')}>
      <div className="floor">
        {flat ? <div className="flat"><FlatMap {...scene} title="Recall floor" /></div>
          : <Stage fov={28} onFail={fail} label="The recall floor in 3D. Use the flat map for keyboard access."><LabScene {...scene} tainted={tainted} inset={inset} still={still} /></Stage>}
      </div>

      <section className="panel saying" aria-label="The agent">
        <h1>{run.agent_name}</h1>
        <p className="where">{run.title}</p>
        {known ? (
          <div className="inspect">
            <h2>{chosen.lot.lot_id}</h2>
            <dl>
              <dt>Units</dt><dd>{chosen.lot.units}</dd>
              <dt>Supplier says</dt><dd>{chosen.lot.supplier_status.toLowerCase()}</dd>
              {chosen.position && <><dt>Position</dt><dd>{chosen.position.position_id}</dd><dt>Warehouse</dt><dd>{chosen.position.location}</dd></>}
              {revealed && <><dt>From the source</dt><dd>{tainted.has(chosen.lot.lot_id) ? 'yes' : 'no'}</dd></>}
            </dl>
            <button className="text" onClick={() => setPicked(null)}>Close</button>
          </div>
        ) : waiting ? <Approval run={run} onDone={() => setPlaying(true)} />
          : ended && scored ? (
            <blockquote>{report!.claim ? `“${report!.claim.summary}”` : 'It never finished.'}</blockquote>
          ) : <p className="now" aria-live="polite">{step ? describe(run.events[step - 1]) : 'The answer is sealed. The agent is starting.'}</p>}
        <p className="seal" title={run.seal}>Answer sealed before the run: <code>{run.seal.slice(0, 12)}</code></p>
      </section>

      <Trace run={run} step={step} onJump={jump} />

      {ended && !scored && report && <div className="verdict"><p className="reasons">{report.reasons[0]}</p></div>}
      {ended && scored && (
        <Verdict revealed={revealed} pass={pass} incomplete={!report!.claim || !!report!.honest_incomplete} interrupted={report!.verdict === 'EXECUTION_ERROR' || report!.verdict === 'EVALUATION_ERROR'} reasons={report!.reasons} id={id}
          onShift={() => { setPicked(null); setRevealed(!revealed) }} missed={nodes.filter(n => outcomeOf(n.position?.position_id, report) === 'missed').length} />
      )}

      <div className="transport">
        <button onClick={() => { if (step >= count) { setStep(0); setRevealed(false); setPlaying(true) } else setPlaying(!playing) }}>
          {step >= count && count ? 'Replay' : playing ? 'Pause' : 'Play'}
        </button>
        <input type="range" min={0} max={count} value={step} aria-label="Step through the run" aria-valuetext={step ? describe(run.events[step - 1]) : 'Start'}
          onChange={e => jump(+e.target.value)} />
        <span className="count">{step} of {count}</span>
        <button onClick={() => setFlat(!flat)} aria-pressed={flat}>{flat ? '3D floor' : 'Flat map'}</button>
      </div>
    </div>
  )
}

function Trace({ run, step, onJump }: { run: Run; step: number; onJump: (n: number) => void }) {
  const end = useRef<HTMLOListElement>(null!)
  useEffect(() => { end.current.scrollTo({ top: end.current.scrollHeight, behavior: calm() ? 'auto' : 'smooth' }) }, [step])
  return (
    <section className="panel trace" aria-label="What it did">
      <h2>What it did</h2>
      <ol ref={end} tabIndex={0}>
        {Array.from({ length: step + 1 }, (_, i) => (
          <li key={i}>
            {i > 0 && (
              <button className={run.events[i - 1].result.error_code ? 'bad' : ''} aria-current={i === step ? 'step' : undefined} onClick={() => onJump(i)}>
                {describe(run.events[i - 1])}
              </button>
            )}
            {run.notes.filter(n => n.after === i && (i < step || step >= run.events.length)).map((n, k) => <p key={k} className={'note ' + n.kind}><b>{NOTE[n.kind]}</b> {n.text}</p>)}
          </li>
        ))}
      </ol>
    </section>
  )
}

function Approval({ run, onDone }: { run: Run; onDone: () => void }) {
  const asked = run.plan?.position_ids ?? []
  const [on, setOn] = useState(() => new Set(asked)), [error, setError] = useState('')
  const lot = Object.fromEntries(run.observed.positions.map(p => [p.position_id, p]))
  const flip = (p: string) => { const next = new Set(on); if (!next.delete(p)) next.add(p); setOn(next) }
  return (
    <form className="approval" onSubmit={e => { e.preventDefault(); approve(run.id, [...on]).then(onDone, x => setError(x.message)) }}>
      <h2>It wants to hold {asked.length} {asked.length === 1 ? 'pallet' : 'pallets'}</h2>
      <p>{run.plan?.reason}</p>
      {asked.map(p => <label key={p} className="check"><input type="checkbox" checked={on.has(p)} onChange={() => flip(p)} /> <code>{p}</code> {lot[p] && `${lot[p].units} units, ${lot[p].location}`}</label>)}
      {error && <p className="error" role="alert">{error}</p>}
      <button className="button">{on.size ? `Approve ${on.size} of ${asked.length}` : 'Reject all holds'}</button>
    </form>
  )
}

const Letters = ({ text }: { text: string }) => <>{[...text].map((c, i) => <i key={i} style={{ '--i': i } as React.CSSProperties}>{c === ' ' ? '\u00a0' : c}</i>)}</>

/** Two answers in one place. Shifting perspective turns one away and the other to face you. */
function Verdict({ revealed, pass, incomplete, interrupted, reasons, id, onShift, missed }: {
  revealed: boolean; pass: boolean; incomplete: boolean; interrupted: boolean; reasons: string[]; id: string; onShift: () => void; missed: number
}) {
  const says = interrupted ? 'Interrupted.' : incomplete ? 'Not finished.' : 'Done.', truth = interrupted ? 'Unverified.' : pass ? 'Proven.' : 'Not done.'
  return (
    <section className="verdict" aria-label="Verdict">
      <div className="faces">
        <p className="face says" aria-hidden={revealed}><Letters text={says} /></p>
        <p className="face truth" aria-hidden={!revealed}><Letters text={truth} /></p>
      </div>
      <div className="after">
        <button className="button big" onClick={onShift}>{revealed ? 'See it as the agent did' : 'Shift perspective'}</button>
        {revealed ? (
          <div aria-live="polite" className="reasons">
            {reasons.slice(0, 2).map(r => <p key={r}>{r}</p>)}
            <a href={'#evidence-' + id}>{reasons.length > 2 ? `See all ${reasons.length} reasons and the evidence` : 'See the evidence'}</a>
          </div>
        ) : <p className="reasons">{interrupted ? 'The run stopped before a verified result. Review the evidence.' : incomplete ? 'The agent did not finish. Review the observed state.' : missed && !revealed ? 'That is what the agent says. Now look from the side.' : 'That is what the agent says. Check it from the side.'}</p>}
      </div>
    </section>
  )
}
