import type { RefObject } from 'react'
import { Hero } from './Hero'
import { Stage } from './Stage'

export default function HeroStage(p: {
  progress: RefObject<number>; pointer: RefObject<[number, number]>; still: boolean; onReady: () => void; onFail: () => void
}) {
  return (
    <Stage fov={30} onReady={p.onReady} onFail={p.onFail} label="Cartons in a cold store line up to spell DONE, then fall apart as the view moves. This is an illustration.">
      <Hero progress={p.progress} pointer={p.pointer} still={p.still} />
    </Stage>
  )
}
