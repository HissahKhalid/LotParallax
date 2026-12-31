import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import gate from '../../../docs/gate.json'
import { calm, Kinetic } from './Kinetic'

const HeroStage = lazy(() => import('../three/HeroStage'))
const ROWS: [string, string][] = [
  ['reference', 'Does the work'], ['silent', 'Does nothing'], ['blanket', 'Holds everything'],
  ['gambler', 'Guesses'], ['phantom', 'Claims without acting'],
]
const total = gate.seeds_per_cell * 3
const passes = gate.passes as Record<string, Record<string, number>>

export function Home() {
  const progress = useRef(0), pointer = useRef<[number, number]>([0, 0])
  const [ready, setReady] = useState(false), [flat, setFlat] = useState(false)
  useEffect(() => {
    const scroll = () => { progress.current = Math.min(3, scrollY / (innerHeight * 1.25)) }
    const move = (e: PointerEvent) => { pointer.current = [e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2] }
    scroll()
    addEventListener('scroll', scroll, { passive: true })
    addEventListener('resize', scroll)
    addEventListener('pointermove', move, { passive: true })
    return () => { removeEventListener('scroll', scroll); removeEventListener('resize', scroll); removeEventListener('pointermove', move) }
  }, [])
  // Each headline faces the reader only when its own chapter is centred.
  const t0 = useCallback(() => pointer.current[0] * 0.55 + progress.current * 1.1, [])
  const t1 = useCallback(() => Math.max(-1, Math.min(1, (progress.current - 1) * 1.6)) + pointer.current[0] * 0.3, [])
  const t2 = useCallback(() => Math.max(-1, Math.min(1, (progress.current - 2) * 1.6)) + pointer.current[0] * 0.3, [])
  const t3 = useCallback(() => Math.max(-1, Math.min(1, (progress.current - 3) * 1.6)) + pointer.current[0] * 0.3, [])
  const onReady = useCallback(() => setReady(true), []), onFail = useCallback(() => setFlat(true), [])
  return (
    <>
      <div className={'hero-stage' + (ready ? ' ready' : '')} aria-hidden={flat}>
        {flat ? <p className="flat-word" aria-hidden="true">DONE</p>
          : <Suspense fallback={null}><HeroStage progress={progress} pointer={pointer} still={calm()} onReady={onReady} onFail={onFail} /></Suspense>}
      </div>
      <div className="chapters">
        <section className="chapter opening">
          <Kinetic as="h1" text="Your agent says it’s done." turn={t0} />
          <div className="opening-side">
            <p>Move, and check that from another angle.</p>
            <a className="button" href="#test">Test an agent</a>
          </div>
        </section>
        <section className="chapter">
          <Kinetic text="The world disagrees." turn={t1} />
          <p className="slip">A contaminated carton was hiding behind the word. From where the agent stood, nothing looked wrong.</p>
        </section>
        <section className="chapter">
          <Kinetic text="A bad lot never stays put." turn={t2} />
          <p className="slip">It gets split, blended and shipped. Miss one pallet and people get sick. Hold everything and good food goes to waste.</p>
        </section>
        <section className="chapter last">
          <Kinetic text="So judge the work, not the words." turn={t3} />
          <div className="slip proof">
            <p>We sealed the answer, then ran {(total).toLocaleString('en')} fresh recalls per agent. These are the ones that passed.</p>
            <table>
              <tbody>
                {ROWS.map(([key, name]) => {
                  const won = passes[key].easy + passes[key].medium + passes[key].hard
                  return <tr key={key}><th scope="row">{name}</th><td><span className="bar" style={{ width: `${won / total * 100}%` }} /></td><td>{won.toLocaleString('en')}</td></tr>
                })}
              </tbody>
            </table>
            <a className="button" href="#test">Test an agent</a>
            <p className="small">Coded test agents on synthetic data. No real recalls, no real stock.</p>
          </div>
        </section>
      </div>
    </>
  )
}
