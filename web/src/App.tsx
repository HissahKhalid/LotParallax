import { lazy, Suspense, useEffect, useState } from 'react'
import { connect } from './api'
import type { AgentInfo, Health, Scenario } from './types'
import { Arena } from './ui/Arena'
import { Evidence } from './ui/Evidence'
import { Home } from './ui/Home'
import { Judge } from './ui/Judge'
import { TestAgent } from './ui/TestAgent'

const Lab = lazy(() => import('./ui/Lab').then(m => ({ default: m.Lab })))
export type Setup = { health: Health; agents: AgentInfo[]; scenarios: Record<string, Scenario> }

const read = () => {
  const [, page = 'home', id = ''] = location.hash.match(/^#(home|test|arena|judge|lab|evidence)(?:-(.+))?$/) ?? []
  return { page, id }
}

export function App() {
  const [route, setRoute] = useState(read)
  const [setup, setSetup] = useState<Setup | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => { connect().then(setSetup, () => setFailed(true)) }, [])
  useEffect(() => {
    const go = () => { setRoute(read()); scrollTo(0, 0) }
    addEventListener('hashchange', go)
    return () => removeEventListener('hashchange', go)
  }, [])
  const { page, id } = route
  const link = (to: string, text: string) => <a href={'#' + to} aria-current={page === to ? 'page' : undefined}>{text}</a>
  return (
    <>
      <header className="top">
        <a className="brand" href="#home">LotParallax</a>
        {setup?.health.recorded && page !== 'home' && <p className="notice">Recorded runs of the real engine</p>}
        <nav aria-label="Main">{link('test', 'Test an agent')}{link('arena', 'Compare')}{link('judge', 'Bring your own')}</nav>
      </header>
      <main key={page + id} className={'page-' + page}>
        {page === 'home' ? <Home />
          : failed ? <p className="message">The lab is not reachable. Check that the server is running, then reload.</p>
          : !setup ? <p className="message">Opening the lab…</p>
          : page === 'test' ? <TestAgent {...setup} />
          : page === 'arena' ? <Arena {...setup} />
          : page === 'judge' ? <Judge {...setup} />
          : page === 'evidence' ? <Evidence id={id} />
          : <Suspense fallback={<p className="message">Opening the recall floor…</p>}><Lab id={id} /></Suspense>}
      </main>
    </>
  )
}
