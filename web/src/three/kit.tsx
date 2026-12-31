/** Shared materials, geometry and the cold store itself. */
import { MeshReflectorMaterial, useTexture } from '@react-three/drei'
import { useThree } from '@react-three/fiber'
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

export const COLORS = {
  frost: '#dfe7eb', ink: '#101927', blue: '#3157e8', amber: '#edb348', jade: '#078974', red: '#d84d50',
}
export const Quality = createContext<'high' | 'low'>('high')
export const damp = THREE.MathUtils.damp
export const ease = (t: number) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t) }

/** A 0.5 m carton. Each face maps to one tile of the printed card atlas. */
export function makeCartonGeometry() {
  const geometry = new RoundedBoxGeometry(0.5, 0.5, 0.5, 2, 0.014)
  // face order: +x, -x, +y, -y, +z, -z. tiles: label, print, top, plain
  const tiles = [[1, 1], [1, 1], [0, 0], [1, 0], [0, 1], [0, 1]]
  const uv = geometry.attributes.uv as THREE.BufferAttribute
  const per = uv.count / 6
  for (let i = 0; i < uv.count; i++) {
    const [tx, ty] = tiles[Math.min(5, Math.floor(i / per))]
    const inset = (v: number) => 0.004 + Math.min(1, Math.max(0, v)) * 0.492
    uv.setXY(i, tx * 0.5 + inset(uv.getX(i)), ty * 0.5 + inset(uv.getY(i)))
  }
  return geometry
}

/** Cartons can glow from their edges: used for contamination, holds and warnings. */
export function useCartonMaterial() {
  const [map, normalMap, orm] = useTexture(['./tex/carton.webp', './tex/carton-n.webp', './tex/carton-orm.webp'])
  return useMemo(() => {
    map.colorSpace = THREE.SRGBColorSpace
    map.anisotropy = normalMap.anisotropy = 8
    const material = new THREE.MeshStandardMaterial({
      map, normalMap, roughnessMap: orm, roughness: 1, normalScale: new THREE.Vector2(0.8, 0.8), envMapIntensity: 0.9,
    })
    material.onBeforeCompile = shader => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 aGlow; varying vec4 vGlow;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = aGlow;')
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec4 vGlow;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          float rim = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 2.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, vGlow.rgb * (0.35 + dot(diffuseColor.rgb, vec3(.45))), vGlow.a * 0.86);
          totalEmissiveRadiance += vGlow.rgb * vGlow.a * (0.16 + rim * 1.5);`)
    }
    return material
  }, [map, normalMap, orm])
}

export function useWood() {
  const [map, normalMap] = useTexture(['./tex/wood.webp', './tex/wood-n.webp'])
  return useMemo(() => {
    map.colorSpace = THREE.SRGBColorSpace
    return new THREE.MeshStandardMaterial({ map, normalMap, roughness: 0.82 })
  }, [map, normalMap])
}

const box = (w: number, h: number, d: number, x: number, y: number, z: number) =>
  new THREE.BoxGeometry(w, h, d).translate(x, y, z)

/** A 1.2 m four-way pallet: seven deck boards, nine blocks, three runners. */
export function makePallet() {
  const parts: THREE.BufferGeometry[] = []
  for (let i = 0; i < 7; i++) parts.push(box(1.2, 0.022, 0.125, 0, 0.139, -0.53 + i * 0.1767))
  for (const x of [-0.53, 0, 0.53]) {
    parts.push(box(0.1, 0.02, 1.18, x, 0.118, 0), box(0.1, 0.02, 1.18, x, 0.01, 0))
    for (const z of [-0.52, 0, 0.52]) parts.push(box(0.1, 0.09, 0.14, x, 0.064, z))
  }
  return mergeGeometries(parts)!
}

/** One rack bay, 2.7 m wide, origin at floor centre. `frame` is the uprights, `beams` the load bars. */
export function makeRack(levels: number, width = 2.7, height = 6, depth = 1.1) {
  const frame: THREE.BufferGeometry[] = [], beams: THREE.BufferGeometry[] = []
  for (const x of [-width / 2, width / 2]) {
    for (const z of [-depth / 2, depth / 2]) {
      frame.push(box(0.09, height, 0.07, x, height / 2, z), box(0.18, 0.02, 0.16, x, 0.01, z))
    }
    for (let y = 0.4; y < height - 0.6; y += 1.1) {
      const brace = new THREE.BoxGeometry(0.035, 0.035, Math.hypot(depth, 1.1))
      brace.rotateX(Math.atan2(1.1, depth) * (Math.round(y / 1.1) % 2 ? 1 : -1)).translate(x, y + 0.55, 0)
      frame.push(brace)
    }
  }
  for (let i = 1; i <= levels; i++)
    for (const z of [-depth / 2, depth / 2]) beams.push(box(width - 0.09, 0.12, 0.05, 0, i * 1.75, z))
  return { frame: mergeGeometries(frame)!, beams: mergeGeometries(beams)! }
}

export function useInstances(place: (set: (i: number, m: THREE.Matrix4, color?: THREE.Color) => void) => void, deps: unknown[]) {
  const ref = useRef<THREE.InstancedMesh>(null!)
  useLayoutEffect(() => {
    place((i, m, color) => { ref.current.setMatrixAt(i, m); if (color) ref.current.setColorAt(i, color) })
    ref.current.instanceMatrix.needsUpdate = true
    if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true
    ref.current.computeBoundingSphere()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  return ref
}

/** Light the room the way it is lit in life: rows of ceiling tubes and pale insulated walls. */
function RoomLight() {
  const { gl, scene } = useThree()
  useEffect(() => {
    const room = new THREE.Scene()
    const paint = (hex: string, power = 1) =>
      new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(power), side: THREE.DoubleSide })
    const wall = new THREE.Mesh(new THREE.BoxGeometry(40, 14, 60), paint('#93a4ae', 0.62))
    wall.position.y = 6
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 60).rotateX(-Math.PI / 2), paint('#77808a', 0.45))
    ground.position.y = -0.9
    room.add(wall, ground)
    for (const x of [-12, -4, 4, 12]) {
      const tube = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.1, 52), paint('#f3f8ff', 13))
      tube.position.set(x, 12.6, 0)
      room.add(tube)
    }
    const door = new THREE.Mesh(new THREE.PlaneGeometry(9, 7), paint('#ffe3bd', 4))
    door.position.set(-9, 4, 29)
    room.add(door)
    const pmrem = new THREE.PMREMGenerator(gl)
    const target = pmrem.fromScene(room, 0.02)
    scene.environment = target.texture
    scene.environmentIntensity = 0.62
    return () => { scene.environment = null; target.dispose(); pmrem.dispose() }
  }, [gl, scene])
  return null
}

function Floor() {
  const quality = useContext(Quality)
  const [map, orm] = useTexture(['./tex/floor.webp', './tex/floor-orm.webp'])
  useMemo(() => {
    map.colorSpace = THREE.SRGBColorSpace
    for (const t of [map, orm]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(35, 35); t.anisotropy = 8 }
  }, [map, orm])
  return (
    <mesh rotation-x={-Math.PI / 2} receiveShadow>
      <planeGeometry args={[240, 240]} />
      {quality === 'high'
        ? <MeshReflectorMaterial map={map} roughnessMap={orm} roughness={0.9} resolution={768} mixBlur={1.1} mixStrength={0.75}
            blur={[340, 90]} mirror={0} depthScale={0.9} minDepthThreshold={0.3} maxDepthThreshold={1.3} metalness={0} />
        : <meshStandardMaterial map={map} roughnessMap={orm} />}
    </mesh>
  )
}

/** Rack rows on both sides, stocked with cartons, dissolving into cold haze. */
function Racks({ aisle, bays }: { aisle: number; bays: number }) {
  const rack = useMemo(() => makeRack(3), [])
  const geometry = useMemo(makeCartonGeometry, [])
  const pallet = useMemo(makePallet, [])
  const material = useCartonMaterial(), wood = useWood()
  const spots = useMemo(() => {
    const at: [number, number][] = []
    for (const x of [-aisle, aisle, -aisle - 5.2, aisle + 5.2]) for (let i = 0; i < bays; i++) at.push([x, 5 - i * 2.8])
    return at
  }, [aisle, bays])
  const m = useMemo(() => new THREE.Matrix4(), [])
  const turn = useMemo(() => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2), [])
  const frames = useInstances(set => spots.forEach(([x, z], i) =>
    set(i, m.compose(new THREE.Vector3(x, 0, z), turn, new THREE.Vector3(1, 1, 1)))), [spots])
  const beams = useInstances(set => spots.forEach(([x, z], i) =>
    set(i, m.compose(new THREE.Vector3(x, 0, z), turn, new THREE.Vector3(1, 1, 1)))), [spots])

  const stock = useMemo(() => {
    let seed = 11
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    const cartons: THREE.Matrix4[] = [], decks: THREE.Matrix4[] = [], tints: THREE.Color[] = []
    const up = new THREE.Vector3(0, 1, 0)
    for (const [x, z] of spots) for (let level = 0; level < 4; level++) for (const side of [-0.66, 0.66]) {
      if (random() < 0.12) continue
      const y = level ? level * 1.75 + 0.06 : 0
      decks.push(new THREE.Matrix4().makeTranslation(x, y, z + side))
      const layers = 1 + Math.floor(random() * 2.5)
      for (let l = 0; l < layers; l++) for (const a of [-1, 1]) for (const b of [-1, 1]) {
        if (l === layers - 1 && random() < 0.2) continue
        const q = new THREE.Quaternion().setFromAxisAngle(up, Math.floor(random() * 4) * Math.PI / 2 + (random() - 0.5) * 0.07)
        cartons.push(new THREE.Matrix4().compose(
          new THREE.Vector3(x + a * 0.262, y + 0.4 + l * 0.502, z + side + b * 0.262), q, new THREE.Vector3(1, 1, 1)))
        const v = 0.78 + random() * 0.26
        tints.push(new THREE.Color(v, v * (0.97 + random() * 0.04), v * (0.93 + random() * 0.08)))
      }
    }
    return { cartons, decks, tints }
  }, [spots])
  const boxes = useInstances(set => stock.cartons.forEach((c, i) => set(i, c, stock.tints[i])), [stock])
  const decks = useInstances(set => stock.decks.forEach((d, i) => set(i, d)), [stock])
  const glow = useMemo(() => new Float32Array(stock.cartons.length * 4), [stock])
  const shelf = useMemo(() => geometry.clone().setAttribute('aGlow', new THREE.InstancedBufferAttribute(glow, 4)), [geometry, glow])

  return (
    <group>
      <instancedMesh ref={frames} args={[rack.frame, undefined, spots.length]} castShadow receiveShadow>
        <meshStandardMaterial color="#2a4fd0" roughness={0.42} metalness={0.25} />
      </instancedMesh>
      <instancedMesh ref={beams} args={[rack.beams, undefined, spots.length]} castShadow receiveShadow>
        <meshStandardMaterial color="#e58a2c" roughness={0.42} metalness={0.2} />
      </instancedMesh>
      <instancedMesh ref={boxes} args={[shelf, material, stock.cartons.length]} castShadow receiveShadow />
      <instancedMesh ref={decks} args={[pallet, wood, stock.decks.length]} castShadow receiveShadow />
    </group>
  )
}

function Tubes({ height, rows }: { height: number; rows: number[] }) {
  return (
    <group>
      {rows.map(x => Array.from({ length: 7 }, (_, i) => (
        <group key={x + '-' + i} position={[x, height, 9 - i * 6.4]}>
          <mesh><boxGeometry args={[0.16, 0.05, 4.6]} /><meshBasicMaterial color={[3.4, 3.6, 3.8]} toneMapped={false} fog={false} /></mesh>
          <mesh position-y={0.07}><boxGeometry args={[0.32, 0.08, 4.8]} /><meshStandardMaterial color="#c9d2d8" /></mesh>
        </group>
      )))}
    </group>
  )
}

export function ColdStore({ aisle = 9, bays = 12, haze = [16, 58] as [number, number], racks = true, tubes = true }) {
  const low = useContext(Quality) === 'low'
  return (
    <>
      <color attach="background" args={[COLORS.frost]} />
      <fog attach="fog" args={[COLORS.frost, ...haze]} />
      <RoomLight />
      <hemisphereLight args={['#f2f8ff', '#7d828a', 0.34]} />
      <directionalLight position={[7, 15, 9]} intensity={2.5} color="#fff6ea" castShadow
        shadow-mapSize={low ? [1024, 1024] : [2048, 2048]} shadow-bias={-0.0004} shadow-normalBias={0.03} shadow-radius={6}>
        <orthographicCamera attach="shadow-camera" args={[-19, 19, 16, -16, 1, 46]} />
      </directionalLight>
      <Floor />
      {racks && <Racks aisle={aisle} bays={low ? Math.ceil(bays / 2) : bays} />}
      {tubes && <Tubes height={9.4} rows={[-6, 0, 6]} />}
    </>
  )
}
