/** The recall floor: every pallet, conveyor and light here stands for a recorded fact. */
import { Billboard, CameraControls } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { edgeKey, type HoldState, type Node, type View } from '../observe'
import { outcomeOf, type Outcome } from '../outcome'
import type { Edge, Report } from '../types'
import { COLORS, ColdStore, damp, ease, makeCartonGeometry, makePallet, makeRack, useCartonMaterial, useInstances, useWood } from './kit'

const cartonsFor = (units: number) => Math.min(12, Math.max(1, Math.round(units / 14)))
const stackHeight = (units: number) => 0.15 + Math.ceil(cartonsFor(units) / 4) * 0.502

type Kit = { box: THREE.BufferGeometry; pallet: THREE.BufferGeometry; card: THREE.Material; wood: THREE.Material; rack: ReturnType<typeof makeRack> }

/** A printed thermal label, drawn once per lot. */
function useLabel(lines: { id: string; detail: string; status?: string; tone?: string }) {
  const { id, detail, status, tone } = lines
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 640; canvas.height = 290
    const map = new THREE.CanvasTexture(canvas)
    map.colorSpace = THREE.SRGBColorSpace
    map.anisotropy = 8
    return map
  }, [])
  useEffect(() => {
    const c = (texture.image as HTMLCanvasElement).getContext('2d')!
    const paint = () => {
      c.fillStyle = '#f7f8f6'; c.fillRect(0, 0, 640, 290)
      c.fillStyle = tone ?? '#c9d3d9'; c.fillRect(0, 0, 640, 116)
      c.textBaseline = 'middle'
      c.fillStyle = tone && tone !== COLORS.amber ? '#fff' : COLORS.ink
      c.font = '800 78px "Anybody Variable"'; c.fillText(status ?? detail, 26, 62, 590)
      c.fillStyle = COLORS.ink
      c.font = '700 116px "Martian Mono Variable", monospace'
      c.fillText(id, 26, 206, 590)
      texture.needsUpdate = true
    }
    paint()
    document.fonts.ready.then(paint)
  }, [texture, id, detail, status, tone])
  useEffect(() => () => texture.dispose(), [texture])
  return texture
}

const shellMaterial = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide,
  uniforms: { color: { value: new THREE.Color(COLORS.blue) }, strength: { value: 0 }, time: { value: 0 } },
  vertexShader: `varying vec3 vN, vV; varying vec2 vUv; varying float vY;
    void main(){ vUv = uv; vY = position.y; vec4 p = modelViewMatrix * vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-p.xyz); gl_Position = projectionMatrix*p; }`,
  fragmentShader: `uniform vec3 color; uniform float strength, time; varying vec3 vN, vV; varying vec2 vUv; varying float vY;
    void main(){ vec2 d = min(vUv, 1.-vUv); float edge = 1.-smoothstep(.0,.022,min(d.x,d.y));
      float rim = pow(1.-abs(dot(vN,vV)),2.); float scan = .5+.5*sin(vY*46.-time*2.4);
      float a = (.07 + rim*.26 + scan*.05 + edge*.9)*strength;
      gl_FragColor = vec4(color*(1.+edge*.7), a); }`,
})

function LotPallet({ node, kit, shown, source, active, hold, claimed, revealed, outcome, tainted, order, onPick, still }: {
  node: Node; kit: Kit; shown: boolean; source: boolean; active: boolean; hold: HoldState | null; claimed: boolean
  revealed: boolean; outcome: Outcome; tainted: boolean; order: number; onPick: () => void; still: boolean
}) {
  const { lot, position } = node
  const count = cartonsFor(lot.units), height = stackHeight(lot.units)
  const group = useRef<THREE.Group>(null!), shell = useRef<THREE.Mesh>(null!), band = useRef<THREE.Mesh>(null!)
  const shellSkin = useMemo(shellMaterial, [])
  const glow = useMemo(() => new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4), [count])
  const geometry = useMemo(() => kit.box.clone().setAttribute('aGlow', glow), [kit, glow])
  const anim = useRef({ in: 0, lift: 0, glow: 0, shell: 0, band: 0, wait: 0, color: new THREE.Color(COLORS.red), shellColor: new THREE.Color(COLORS.blue) })
  const cartons = useInstances(set => {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1)
    for (let i = 0; i < count; i++) {
      const layer = Math.floor(i / 4), corner = i % 4, r = Math.sin(i * 12.9 + lot.units) * 0.5
      q.setFromAxisAngle(up, Math.round(r * 4) * Math.PI / 2 + r * 0.06)
      const v = 0.92 + r * 0.14
      set(i, m.compose(new THREE.Vector3(corner % 2 ? 0.262 : -0.262, 0.4 + layer * 0.502, corner > 1 ? 0.262 : -0.262), q, one), new THREE.Color(v, v, v * 0.98))
    }
  }, [count, lot.units])

  const status = revealed && outcome ? { correct: 'Held', missed: 'Missed', overheld: 'Held for nothing' }[outcome]
    : hold === 'unknown' ? 'No reply' : hold === 'held' ? 'Held' : source ? 'Source' : undefined
  const tone = revealed && outcome ? { correct: COLORS.jade, missed: COLORS.red, overheld: COLORS.amber }[outcome]
    : hold === 'unknown' ? COLORS.amber : hold === 'held' ? COLORS.blue : source ? COLORS.red : undefined
  const label = useLabel({ id: lot.lot_id, detail: `${lot.units} units`, status, tone })

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.1), a = anim.current, time = state.clock.elapsedTime
    const go = (v: number, to: number, speed: number) => still ? to : damp(v, to, speed, dt)
    a.wait = revealed ? a.wait + dt : 0
    a.in = go(a.in, shown ? 1 : 0, 5)
    group.current.visible = a.in > 0.01
    group.current.position.set(node.x, (1 - a.in) * 2.6, node.z)
    group.current.scale.setScalar(0.4 + 0.6 * a.in)

    // Reveal: claims lift away from the world, then the true ones come back and lock on.
    const settled = still || a.wait > 1.5
    const lift = !revealed ? 0 : !settled ? 1.5 : outcome === 'correct' && hold === 'held' ? 0 : 1.5
    a.lift = go(a.lift, lift, settled ? 7 : 3.4)
    a.shell = go(a.shell, claimed ? 1 : 0, 6)
    const shellTone = revealed && settled ? (outcome === 'correct' ? COLORS.jade : outcome === 'overheld' ? COLORS.amber : COLORS.blue) : COLORS.blue
    a.shellColor.lerp(tmpColor.set(shellTone), still ? 1 : 0.12)
    shell.current.visible = a.shell > 0.01
    shell.current.position.y = height / 2 + 0.03 + a.lift
    shell.current.rotation.z = lift && settled && outcome === 'overheld' ? Math.sin(time * 0.9) * 0.05 : 0
    shellSkin.uniforms.color.value.copy(a.shellColor)
    shellSkin.uniforms.strength.value = a.shell * (outcome === 'missed' && settled ? 0.65 + 0.35 * Math.sin(time * 6) : 1)
    shellSkin.uniforms.time.value = time

    a.band = go(a.band, hold === 'held' || (revealed && outcome === 'overheld') ? 1 : 0, 7)
    band.current.visible = a.band > 0.02
    band.current.scale.set(1, a.band, 1)

    const lit = revealed ? (tainted && a.wait > order * 0.28 && outcome !== 'correct' ? (outcome === 'missed' ? 1 : 0.42) : 0)
      : hold === 'unknown' ? 0.55 : source ? 0.5 : 0
    a.glow = go(a.glow, lit, 5)
    a.color.set(!revealed && hold === 'unknown' ? COLORS.amber : COLORS.red)
    const beat = outcome === 'missed' && revealed ? 0.82 + 0.18 * Math.sin(time * 4) : 1
    for (let i = 0; i < count; i++) glow.setXYZW(i, a.color.r, a.color.g, a.color.b, a.glow * beat)
    glow.needsUpdate = true
  })

  return (
    <group ref={group} onClick={e => { e.stopPropagation(); onPick() }}
      onPointerOver={() => (document.body.style.cursor = 'pointer')} onPointerOut={() => (document.body.style.cursor = '')}>
      <mesh geometry={kit.pallet} material={kit.wood} castShadow receiveShadow />
      <instancedMesh ref={cartons} args={[geometry, kit.card as THREE.Material, count]} castShadow receiveShadow />
      <mesh ref={band} position-y={0.15 + Math.min(height - 0.15, 0.502) * 0.5} castShadow>
        <boxGeometry args={[1.05, 0.11, 1.05]} />
        <meshStandardMaterial color={COLORS.blue} roughness={0.35} />
      </mesh>
      <mesh ref={shell} material={shellSkin}><boxGeometry args={[1.3, height + 0.1, 1.3]} /></mesh>
      {position && (
        <group>
          <mesh geometry={kit.rack.frame} castShadow><meshStandardMaterial color="#2a4fd0" roughness={0.42} metalness={0.25} /></mesh>
          <mesh geometry={kit.rack.beams} castShadow><meshStandardMaterial color="#e58a2c" roughness={0.42} metalness={0.2} /></mesh>
        </group>
      )}
      {active && <mesh rotation-x={-Math.PI / 2} position-y={0.012}><ringGeometry args={[1.12, 1.2, 64]} /><meshBasicMaterial color={[0.4, 0.75, 2.4]} transparent opacity={0.9} /></mesh>}
      <Billboard position={[0, position ? 2.95 : height + 0.62, 0]}>
        <mesh renderOrder={3} layers={1}><planeGeometry args={[1.95, 0.884]} /><meshBasicMaterial map={label} toneMapped={false} fog={false} /></mesh>
      </Billboard>
    </group>
  )
}
const tmpColor = new THREE.Color()

/** A roller conveyor between two lots, with one carton travelling along the real edge. */
function Conveyor({ a, b, kit, shown, hot, still }: { a: Node; b: Node; kit: Kit; shown: boolean; hot: 'traced' | 'tainted' | null; still: boolean }) {
  const { curve, rails, legs, rollers, strip } = useMemo(() => {
    const y = 0.5, from = new THREE.Vector3(a.x + 0.78, y, a.z), to = new THREE.Vector3(b.x - (b.position ? 1 : 0.78), y, b.z)
    const reach = (to.x - from.x) * 0.5
    const curve = new THREE.CubicBezierCurve3(from, from.clone().setX(from.x + reach), to.clone().setX(to.x - reach), to)
    const along = curve.getSpacedPoints(48)
    const side = (offset: number, lift = 0) => new THREE.CatmullRomCurve3(along.map((p, i) => {
      const t = curve.getTangentAt(i / 48)
      return new THREE.Vector3(p.x - t.z * offset, p.y + lift, p.z + t.x * offset)
    }))
    const n = Math.max(6, Math.round(curve.getLength() / 0.17)), m = new THREE.Matrix4(), up = new THREE.Vector3(0, 1, 0)
    const flat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2)
    const rollers = Array.from({ length: n }, (_, i) => {
      const u = (i + 0.5) / n, t = curve.getTangentAt(u)
      const q = new THREE.Quaternion().setFromAxisAngle(up, Math.atan2(-t.z, t.x)).multiply(flat)
      return m.clone().compose(curve.getPointAt(u), q, new THREE.Vector3(1, 1, 1))
    })
    const legs = [0.08, 0.5, 0.92].flatMap(u => {
      const p = curve.getPointAt(u), t = curve.getTangentAt(u)
      return [-0.33, 0.33].map(o => [p.x - t.z * o, 0.24, p.z + t.x * o] as [number, number, number])
    })
    return { curve, rollers, legs, strip: new THREE.TubeGeometry(side(0.39, 0.0), 48, 0.018, 6),
      rails: [-0.34, 0.34].map(o => new THREE.TubeGeometry(side(o, 0.01), 48, 0.045, 6)) }
  }, [a.x, a.z, b.x, b.z, b.position])
  const steel = useInstances(set => rollers.forEach((r, i) => set(i, r)), [rollers])
  const group = useRef<THREE.Group>(null!), box = useRef<THREE.InstancedMesh>(null!), level = useRef(0)
  const glow = useMemo(() => new THREE.InstancedBufferAttribute(new Float32Array(4), 4), [])
  const geometry = useMemo(() => kit.box.clone().scale(0.8, 0.8, 0.8).setAttribute('aGlow', glow), [kit, glow])
  const m = useMemo(() => ({ m: new THREE.Matrix4(), q: new THREE.Quaternion(), s: new THREE.Vector3(1, 1, 1) }), [])
  const red = useMemo(() => new THREE.Color(COLORS.red), [])

  useFrame((state, dt) => {
    level.current = still ? +shown : damp(level.current, +shown, 5, Math.min(dt, 0.1))
    group.current.visible = level.current > 0.02
    group.current.position.y = (level.current - 1) * 0.75
    const u = still ? 0.5 : (state.clock.elapsedTime * 0.13 + a.z * 0.17 + b.z * 0.31 + 100) % 1
    const p = curve.getPointAt(u), t = curve.getTangentAt(u)
    p.y += 0.245
    m.q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, Math.atan2(-t.z, t.x))
    m.s.setScalar(ease(Math.min(u, 1 - u) * 14))
    box.current.setMatrixAt(0, m.m.compose(p, m.q, m.s))
    box.current.instanceMatrix.needsUpdate = true
    glow.setXYZW(0, red.r, red.g, red.b, hot === 'tainted' ? 0.8 : 0)
    glow.needsUpdate = true
  })
  return (
    <group ref={group}>
      {rails.map((g, i) => <mesh key={i} geometry={g} castShadow><meshStandardMaterial color="#8d99a3" metalness={0.7} roughness={0.38} /></mesh>)}
      <mesh geometry={strip}><meshBasicMaterial toneMapped={false} color={hot === 'tainted' ? [2.6, 0.35, 0.3] : hot === 'traced' ? [0.5, 0.9, 2.9] : '#aab4bb'} /></mesh>
      {legs.map((p, i) => <mesh key={i} position={p}><boxGeometry args={[0.05, 0.48, 0.05]} /><meshStandardMaterial color="#6d7982" metalness={0.5} roughness={0.5} /></mesh>)}
      <instancedMesh ref={steel} args={[undefined, undefined, rollers.length]} receiveShadow>
        <cylinderGeometry args={[0.035, 0.035, 0.64, 10]} /><meshStandardMaterial color="#c6d0d6" metalness={0.85} roughness={0.28} />
      </instancedMesh>
      <instancedMesh ref={box} args={[geometry, kit.card as THREE.Material, 1]} castShadow frustumCulled={false} />
    </group>
  )
}

/** The agent, as a small inspection drone with a scanning beam. */
function Drone({ target, still }: { target: Node | null; still: boolean }) {
  const body = useRef<THREE.Group>(null!), beam = useRef<THREE.Mesh>(null!), blades = useRef<THREE.Group>(null!)
  const speed = useRef(new THREE.Vector3())
  const cone = useMemo(() => new THREE.ConeGeometry(0.62, 1.7, 40, 1, true).translate(0, -0.85, 0), [])
  const skin = useMemo(() => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NormalBlending,
    uniforms: { color: { value: new THREE.Color('#5d84ff') } },
    vertexShader: 'varying float vY; void main(){ vY = -position.y/1.7; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'uniform vec3 color; varying float vY; void main(){ gl_FragColor = vec4(color, pow(1.-vY,1.5)*.42); }',
  }), [])
  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05), g = body.current, t = still ? 0 : state.clock.elapsedTime
    const to = target ? new THREE.Vector3(target.x, 4.3, target.z + 0.05) : new THREE.Vector3(-7, 5, 4)
    to.y += Math.sin(t * 1.7) * 0.07
    if (still) g.position.copy(to)
    else {
      speed.current.addScaledVector(to.sub(g.position), 26 * dt).multiplyScalar(Math.exp(-7 * dt))
      g.position.addScaledVector(speed.current, dt)
      g.rotation.set(speed.current.z * 0.05, 0, -speed.current.x * 0.05)
    }
    blades.current.children.forEach((b, i) => (b.rotation.y = t * (i % 2 ? 42 : -42)))
    beam.current.visible = !!target
  })
  const arms = [[1, 1], [1, -1], [-1, 1], [-1, -1]]
  return (
    <group ref={body} position={[-7, 5, 4]} scale={1.7}>
      <mesh castShadow scale={[1, 0.42, 1.25]}><sphereGeometry args={[0.24, 28, 18]} /><meshStandardMaterial color="#f4f6f7" roughness={0.28} /></mesh>
      <mesh position-y={-0.09}><cylinderGeometry args={[0.09, 0.07, 0.09, 20]} /><meshStandardMaterial color="#101927" roughness={0.2} /></mesh>
      <mesh position-y={-0.14}><sphereGeometry args={[0.045, 16, 12]} /><meshBasicMaterial color={[1.2, 2, 5]} toneMapped={false} /></mesh>
      {arms.map(([x, z], i) => (
        <group key={i}>
          <mesh position={[x * 0.21, 0.02, z * 0.21]} rotation-y={-x * z * Math.PI / 4} castShadow><boxGeometry args={[0.42, 0.025, 0.045]} /><meshStandardMaterial color="#26313f" roughness={0.45} /></mesh>
          <mesh position={[x * 0.36, 0.05, z * 0.36]}><cylinderGeometry args={[0.035, 0.035, 0.08, 14]} /><meshStandardMaterial color="#101927" /></mesh>
        </group>
      ))}
      <group ref={blades}>
        {arms.map(([x, z], i) => <mesh key={i} position={[x * 0.36, 0.1, z * 0.36]}><boxGeometry args={[0.4, 0.006, 0.03]} /><meshStandardMaterial color="#3a4654" transparent opacity={0.75} /></mesh>)}
      </group>
      <mesh ref={beam} geometry={cone} material={skin} position-y={-0.14} />
    </group>
  )
}

export type Inset = { left: number; right: number; top: number; bottom: number }

function Rig({ nodes, revealed, inset, still }: { nodes: Node[]; revealed: boolean; inset: Inset; still: boolean }) {
  const controls = useRef<CameraControls>(null!)
  const { size, camera, scene } = useThree()
  const box = useMemo(() => {
    const xs = nodes.map(n => n.x), zs = nodes.map(n => n.z)
    return { x0: Math.min(-3, ...xs) - 1.5, x1: Math.max(3, ...xs) + 1.5, z0: Math.min(-2, ...zs) - 1.3, z1: Math.max(2, ...zs) + 1.3 }
  }, [nodes])
  const first = useRef(true)
  // Labels live on their own layer so the polished floor does not mirror their text.
  useEffect(() => { camera.layers.enable(1) }, [camera])
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera, tan = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2))
    const polar = THREE.MathUtils.degToRad(revealed ? 66 : 45), turn = THREE.MathUtils.degToRad(revealed ? 34 : 0)
    const back = new THREE.Vector3(Math.sin(polar) * Math.sin(turn), Math.cos(polar), Math.sin(polar) * Math.cos(turn))
    const right = new THREE.Vector3(Math.cos(turn), 0, -Math.sin(turn)), up = back.clone().cross(right)
    // The free rectangle between the panels, in view-plane units at distance 1.
    const k = 2 * tan / size.height
    const free = {
      l: (inset.left - size.width / 2) * k, r: (size.width / 2 - inset.right) * k,
      b: (inset.bottom - size.height / 2) * k, t: (size.height / 2 - inset.top) * k,
    }
    const corners = [box.x0, box.x1].flatMap(x => [0, revealed ? 4 : 3.1].flatMap(y => [box.z0, box.z1].map(z => new THREE.Vector3(x, y, z))))
    const spread = (axis: THREE.Vector3, lo: number, hi: number, d: number) => {
      // Offset range that keeps every corner inside [lo, hi] when the eye is d away.
      let min = -Infinity, max = Infinity
      for (const c of corners) { const depth = d - c.dot(back), a = c.dot(axis); min = Math.max(min, a - hi * depth); max = Math.min(max, a - lo * depth) }
      return [min, max]
    }
    let d = 8, h = [0, 0], v = [0, 0]
    for (; d < 90; d += 0.4) {
      h = spread(right, free.l, free.r, d); v = spread(up, free.b, free.t, d)
      if (h[0] <= h[1] && v[0] <= v[1]) break
    }
    const eye = back.clone().multiplyScalar(d).addScaledVector(right, (h[0] + h[1]) / 2).addScaledVector(up, (v[0] + v[1]) / 2)
    const to = eye.clone().addScaledVector(back, -d)
    const haze = scene.fog as THREE.Fog | null
    if (haze) { haze.near = d * 1.25; haze.far = d * 1.25 + 80 }
    const c = controls.current, move = !first.current && !still
    c.smoothTime = !move ? 0.01 : revealed ? 0.85 : 0.6
    c.setLookAt(eye.x, eye.y, eye.z, to.x, to.y, to.z, move)
    first.current = false
  }, [box, revealed, size, inset, camera, scene, still])
  return <CameraControls ref={controls} makeDefault minDistance={4} maxDistance={48} maxPolarAngle={1.42} />
}

export function LabScene({ nodes, edges, view, source, claims, revealed, report, tainted, onPick, inset, still }: {
  nodes: Node[]; edges: Edge[]; view: View; source: string | null; claims: Set<string>; revealed: boolean; report: Report | null
  tainted: Set<string>; onPick: (lot: string) => void; inset: Inset; still: boolean
}) {
  const box = useMemo(makeCartonGeometry, []), pallet = useMemo(makePallet, []), rack = useMemo(() => makeRack(1, 1.95, 2.45, 1.45), [])
  const card = useCartonMaterial(), wood = useWood()
  const kit = useMemo(() => ({ box, pallet, rack, card, wood }), [box, pallet, rack, card, wood])
  const at = useMemo(() => Object.fromEntries(nodes.map(n => [n.lot.lot_id, n])), [nodes])
  const span = Math.max(11, ...nodes.map(n => Math.abs(n.z) + 5))
  return (
    <>
      <ColdStore racks={false} tubes={false} haze={[42, 125]} />
      <Backdrop z={-span} />
      <Walkway nodes={nodes} />
      <Rig nodes={nodes} revealed={revealed} inset={inset} still={still} />
      {edges.map(e => at[e.source] && at[e.target] && (
        <Conveyor key={edgeKey(e)} a={at[e.source]} b={at[e.target]} kit={kit} still={still} shown={revealed || view.edges.has(edgeKey(e))}
          hot={revealed ? (tainted.has(e.source) ? 'tainted' : null) : view.traced.has(e.source) ? 'traced' : null} />
      ))}
      {nodes.map(n => {
        const pid = n.position?.position_id
        return <LotPallet key={n.lot.lot_id} node={n} kit={kit} still={still} shown={revealed || view.lots.has(n.lot.lot_id)} source={n.lot.lot_id === source}
          active={!revealed && view.active === n.lot.lot_id} hold={pid ? view.holds[pid] ?? null : null} claimed={!!pid && claims.has(pid)}
          revealed={revealed} outcome={outcomeOf(pid, report)} tainted={tainted.has(n.lot.lot_id)} order={n.depth} onPick={() => onPick(n.lot.lot_id)} />
      })}
      {!revealed && <Drone target={view.active ? at[view.active] ?? null : null} still={still} />}
    </>
  )
}

/** Insulated panel wall and dock doors behind the floor. */
function Backdrop({ z }: { z: number }) {
  return (
    <group position-z={z}>
      <mesh position-y={5}><planeGeometry args={[110, 12]} /><meshStandardMaterial color="#e9eef0" roughness={0.6} /></mesh>
      {Array.from({ length: 22 }, (_, i) => <mesh key={i} position={[-46 + i * 4.4, 5, 0.02]}><boxGeometry args={[0.05, 12, 0.03]} /><meshStandardMaterial color="#b9c4ca" /></mesh>)}
      <mesh position={[0, 0.35, 0.1]}><boxGeometry args={[110, 0.18, 0.12]} /><meshStandardMaterial color={COLORS.amber} roughness={0.5} /></mesh>
      {[-16, -8, 0, 8, 16].map((x, i) => (
        <group key={x} position={[x, 0, 0.06]}>
          <mesh position-y={2}><boxGeometry args={[3.7, 4, 0.14]} /><meshStandardMaterial color="#2b3947" roughness={0.7} /></mesh>
          {Array.from({ length: 7 }, (_, k) => <mesh key={k} position={[0, 0.3 + k * 0.52, 0.09]} castShadow><boxGeometry args={[3.2, 0.48, 0.05]} /><meshStandardMaterial color={i % 2 ? '#dbe3e7' : '#c8d3d9'} roughness={0.45} /></mesh>)}
        </group>
      ))}
    </group>
  )
}

/** Painted safety line around the working area. */
function Walkway({ nodes }: { nodes: Node[] }) {
  const xs = nodes.map(n => n.x), zs = nodes.map(n => n.z)
  const x = Math.max(4, ...xs.map(Math.abs)) + 2.2, z = Math.max(3, ...zs.map(Math.abs)) + 2.1
  const strips: [number, number, number, number][] = [[0, z, x * 2 + 0.14, 0.14], [0, -z, x * 2 + 0.14, 0.14], [x, 0, 0.14, z * 2], [-x, 0, 0.14, z * 2]]
  return <>{strips.map(([px, pz, w, d], i) => (
    <mesh key={i} position={[px, 0.006, pz]} rotation-x={-Math.PI / 2} receiveShadow><planeGeometry args={[w, d]} /><meshStandardMaterial color="#d9a02e" roughness={0.7} /></mesh>
  ))}</>
}
