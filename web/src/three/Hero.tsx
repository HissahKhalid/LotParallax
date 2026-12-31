/**
 * The illusion the project is named after. Every carton sits on a line of sight
 * from one camera position, at its own distance, so the word only exists there.
 */
import { useFrame, useThree } from '@react-three/fiber'
import { useMemo, useRef, type RefObject } from 'react'
import * as THREE from 'three'
import { COLORS, ColdStore, damp, ease, makeCartonGeometry, makePallet, useCartonMaterial, useInstances, useWood } from './kit'

const LETTERS: Record<string, string[]> = {
  D: ['XXXXXX.', 'XXXXXXX', 'XX...XX', 'XX...XX', 'XX...XX', 'XX...XX', 'XX...XX', 'XXXXXXX', 'XXXXXX.'],
  O: ['.XXXXX.', 'XXXXXXX', 'XX...XX', 'XX...XX', 'XX...XX', 'XX...XX', 'XX...XX', 'XXXXXXX', '.XXXXX.'],
  N: ['XX...XX', 'XXX..XX', 'XXXX.XX', 'XXXXXXX', 'XX.XXXX', 'XX..XXX', 'XX...XX', 'XX...XX', 'XX...XX'],
  E: ['XXXXXXX', 'XXXXXXX', 'XX.....', 'XXXXXX.', 'XXXXXX.', 'XX.....', 'XX.....', 'XXXXXXX', 'XXXXXXX'],
}
const CELL = 0.36
const PALLETS: [number, number][] = []
for (let row = 0; row < 3; row++) for (let i = 0; i < 5; i++) PALLETS.push([-6 + i * 3, 1.6 - row * 3.1])
/** Pallets that turn out to carry the bad lot, in the order it reached them. */
const TAINTED = [2, 6, 8, 12]

type Crate = { word: THREE.Vector3; scale: number; rest: THREE.Vector3; turn: number; delay: number; pallet: number; spin: THREE.Vector3; hidden: boolean }

/** Pick the hiding place that is fully covered from the front and clearest from the side. */
function hidingPlace(eye: THREE.Vector3, side: THREE.PerspectiveCamera, crates: Crate[]) {
  const screen = (v: THREE.Vector3) => v.clone().project(side)
  const others = crates.map(c => ({ at: screen(c.word), size: c.scale / c.word.distanceTo(side.position) }))
  let best = { score: -Infinity, word: crates[0].word, scale: crates[0].scale }
  for (const c of crates) for (const t of [1.12, 1.25, 1.4, 1.55]) {
    const near = c.word.distanceTo(eye) / t0(c)
    const word = eye.clone().add(c.word.clone().sub(eye).setLength(near * t)), scale = (CELL / 0.5) * t * 0.93
    if (word.y < 0.5) continue
    const p = screen(word), size = scale / word.distanceTo(side.position)
    if (p.x < 0.12 || p.x > 0.8 || Math.abs(p.y) > 0.62) continue
    const gap = Math.min(...others.map(o => Math.hypot((o.at.x - p.x) * side.aspect, o.at.y - p.y) - (o.size + size) * 1.15))
    const score = Math.min(gap, 0.06) + size
    if (score > best.score) best = { score, word, scale }
  }
  return best
}
const t0 = (c: Crate) => c.scale / ((CELL / 0.5) * 0.985)

function build(eye: THREE.Vector3, side: THREE.PerspectiveCamera): Crate[] {
  let seed = 41
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const cells: [number, number][] = []
  let left = 0
  for (const letter of 'DONE') {
    LETTERS[letter].forEach((line, y) => [...line].forEach((c, x) => c === 'X' && cells.push([left + x, 8 - y])))
    left += 8.5
  }
  const width = left - 1.5
  const depth = (hidden: boolean) => hidden ? 1.5 : 0.6 + random() * 0.78
  const picks = cells.map((cell, i) => ({ cell, hidden: false, i }))
  picks.push({ cell: [27, 5], hidden: true, i: cells.length })  // the one nobody can see from the front
  const crates = picks.map(({ cell: [cx, cy], hidden, i }) => {
    const t = depth(hidden)
    const onPlane = new THREE.Vector3((cx - width / 2 + 0.5) * CELL, 1.75 + cy * CELL, 0)
    const word = eye.clone().lerp(onPlane, t)
    const pallet = hidden ? TAINTED[0] : i % PALLETS.length
    const k = hidden ? 0 : Math.floor(i / PALLETS.length)
    const layer = Math.floor(k / 4), corner = k % 4
    const [px, pz] = PALLETS[pallet]
    return {
      word, hidden, pallet, scale: (CELL / 0.5) * t * (hidden ? 0.92 : 0.985),
      rest: hidden ? new THREE.Vector3(px, 0.4 + 3 * 0.502, pz)
        : new THREE.Vector3(px + (corner % 2 ? 0.262 : -0.262), 0.4 + layer * 0.502, pz + (corner > 1 ? 0.262 : -0.262)),
      turn: Math.floor(random() * 4) * Math.PI / 2 + (random() - 0.5) * 0.08,
      delay: layer * 0.16 + random() * 0.14, spin: new THREE.Vector3(random() - 0.5, random() - 0.5, random() - 0.5),
    }
  })
  const secret = crates.find(c => c.hidden)!
  Object.assign(secret, hidingPlace(eye, side, crates.filter(c => !c.hidden)))
  return crates
}

export function Hero({ progress, pointer, still }: {
  /** 0 the word, 1 off to the side, 2 settled on pallets, 3 the trail revealed */
  progress: RefObject<number>; pointer: RefObject<[number, number]>; still: boolean
}) {
  const { size, camera } = useThree()
  const aspect = size.width / size.height
  const eye = useMemo(() => new THREE.Vector3(0, 2.7, Math.max(16.5, 25 / aspect)), [aspect])
  const views = useMemo(() => {
    const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
    if (aspect < 1) return {  // a phone sees a narrower slice, so it stays inside the aisle
      eye: [eye, v(9.4, 6.4, 15), v(5, 13, 20), v(-6, 8, 19)],
      look: [v(0, 3.1, 0), v(-1.4, 2.4, -2), v(0, -0.6, -1), v(0, -2.6, -1.5)],
    }
    return {
      eye: [eye, v(11.5, 5.2, 9.5), v(6.5, 8.2, 13), v(-7.5, 3.4, 12.5)],
      look: [v(0, 3.1, 0), v(-0.6, 2.8, 0.6), v(-2, 0.4, -1.4), v(-2.6, 0.9, -1.5)],
    }
  }, [eye, aspect])
  const crates = useMemo(() => {
    const side = new THREE.PerspectiveCamera(30, aspect, 0.1, 90)
    side.position.copy(views.eye[1])
    side.lookAt(views.look[1])
    side.updateMatrixWorld()
    return build(eye, side)
  }, [eye, views, aspect])
  const geometry = useMemo(makeCartonGeometry, [])
  const pallet = useMemo(makePallet, [])
  const material = useCartonMaterial(), wood = useWood()
  const mesh = useRef<THREE.InstancedMesh>(null!)
  const glow = useMemo(() => new THREE.InstancedBufferAttribute(new Float32Array(crates.length * 4), 4), [crates])
  const boxes = useMemo(() => geometry.clone().setAttribute('aGlow', glow), [geometry, glow])
  const decks = useInstances(set => PALLETS.forEach(([x, z], i) => set(i, new THREE.Matrix4().makeTranslation(x, 0, z))), [])
  const now = useRef(0)
  const look = useRef(new THREE.Vector3(0, 3.1, 0))
  const tmp = useMemo(() => ({ m: new THREE.Matrix4(), p: new THREE.Vector3(), q: new THREE.Quaternion(), s: new THREE.Vector3(), e: new THREE.Euler(), a: new THREE.Vector3(), b: new THREE.Vector3() }), [])
  const red = useMemo(() => new THREE.Color(COLORS.red), [])

  useFrame((state, dt) => {
    const step = Math.min(dt, 0.1)
    now.current = still ? progress.current : damp(now.current, progress.current, 3.4, step)
    const at = now.current, time = still ? 0 : state.clock.elapsedTime
    const i = Math.min(2, Math.floor(at)), f = ease(at - i)
    tmp.a.lerpVectors(views.eye[i], views.eye[i + 1], f)
    look.current.lerpVectors(views.look[i], views.look[i + 1], f)
    // A small nudge of the pointer already loosens the word.
    const nudge = still ? 0 : 1 - Math.min(1, at) * 0.5
    tmp.a.x += pointer.current[0] * 0.75 * nudge
    tmp.a.y += pointer.current[1] * 0.3 * nudge
    camera.position.lerp(tmp.a, still ? 1 : 1 - Math.exp(-6 * step))
    camera.lookAt(look.current)

    const fall = (at - 1) * 1.45
    crates.forEach((c, n) => {
      const t = ease((fall - c.delay) / 0.9)
      tmp.p.lerpVectors(c.word, c.rest, t)
      tmp.p.y += Math.sin(t * Math.PI) * 1.1
      const float = (1 - t) * Math.min(1, at * 1.2) * 0.05
      tmp.p.y += Math.sin(time * 0.8 + n) * float
      const tumble = Math.sin(t * Math.PI) * 2.4 + Math.min(1, at) * (1 - t) * 0.34
      tmp.e.set(c.spin.x * tumble, c.spin.y * tumble + c.turn * t, c.spin.z * tumble)
      tmp.q.setFromEuler(tmp.e)
      tmp.s.setScalar(THREE.MathUtils.lerp(c.scale, 1, t))
      mesh.current.setMatrixAt(n, tmp.m.compose(tmp.p, tmp.q, tmp.s))
      const order = TAINTED.indexOf(c.pallet)
      const spread = order < 0 ? 0 : ease((at - 1.7 - order * 0.13) / 0.16)
      const amount = c.hidden ? 1 : spread
      glow.setXYZW(n, red.r, red.g, red.b, amount * (0.86 + Math.sin(time * 2.2 - order) * 0.1))
    })
    mesh.current.instanceMatrix.needsUpdate = true
    glow.needsUpdate = true
  })

  return (
    <>
      <ColdStore aisle={11.5} bays={13} haze={[eye.z * (aspect < 1 ? 1.3 : 1.05), eye.z * 1.05 + (aspect < 1 ? 80 : 44)]} />
      <instancedMesh ref={mesh} args={[boxes, material, crates.length]} castShadow receiveShadow frustumCulled={false} />
      <instancedMesh ref={decks} args={[pallet, wood, PALLETS.length]} castShadow receiveShadow />
    </>
  )
}
