import { useEffect, useRef } from 'react'

/** Reads as a sentence, moves as letters. */
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * Type that behaves like an object seen from the side: letters narrow as they turn
 * away and widen as they face you. `turn` returns the viewing angle, about -1 to 1.
 */
export function Kinetic({ text, turn, as: Tag = 'h2', className = '' }: {
  text: string; turn: () => number; as?: 'h1' | 'h2' | 'p'; className?: string
}) {
  const root = useRef<HTMLElement>(null!)
  useEffect(() => {
    const letters = [...root.current.querySelectorAll<HTMLElement>('i')]
    if (calm()) return
    let frame = 0, now = turn(), last = NaN
    const tick = () => {
      now += (turn() - now) * 0.09
      if (Math.abs(now - last) > 0.0008) {
        last = now
        letters.forEach((el, i) => {
          const u = letters.length > 1 ? i / (letters.length - 1) * 2 - 1 : 0
          const face = 1 - Math.min(1, Math.abs(now * 1.25 - u * 0.9 * Math.min(1, Math.abs(now) * 2)))
          const width = 100 + Math.abs(now) * (face * 100 - 50)
          el.style.fontVariationSettings = `"wdth" ${Math.max(50, Math.min(150, width)).toFixed(1)}, "wght" ${(760 + face * 140 * Math.abs(now)).toFixed(0)}`
        })
      }
      frame = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(frame)
  }, [text, turn])
  return (
    <Tag ref={root as any} className={'kinetic ' + className} aria-label={text}>
      {text.split(' ').map((word, w) => <span key={w} aria-hidden="true">{[...word].map((c, i) => <i key={i}>{c}</i>)} </span>)}
    </Tag>
  )
}
