import { PerformanceMonitor } from '@react-three/drei'
import { Canvas, useThree } from '@react-three/fiber'
import { Bloom, EffectComposer, N8AO, SMAA, ToneMapping, Vignette } from '@react-three/postprocessing'
import { ToneMappingMode } from 'postprocessing'
import { Component, Suspense, useEffect, useState, type ReactNode } from 'react'
import { Quality } from './kit'

const asked = new URLSearchParams(location.search)

export function canUseWebGL() {
  try { return !!document.createElement('canvas').getContext('webgl2') } catch { return false }
}

class Fallback extends Component<{ children: ReactNode; onFail?: () => void }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch() { this.props.onFail?.() }
  render() { return this.state.failed ? null : this.props.children }
}

/** With ?capture the page draws only when asked, so film frames are evenly spaced. */
function Capture() {
  const advance = useThree(s => s.advance)
  useEffect(() => { (window as any).__frame = (seconds: number) => advance(seconds, true) }, [advance])
  return null
}

export function Stage({ children, fov = 32, onFail, onReady, label }: {
  children: ReactNode; fov?: number; onFail?: () => void; onReady?: () => void; label: string
}) {
  const small = matchMedia('(max-width: 760px)').matches
  const [quality, setQuality] = useState<'high' | 'low'>(asked.get('quality') === 'low' || small ? 'low' : 'high')
  const [dpr, setDpr] = useState(Math.min(devicePixelRatio, small ? 1.5 : 1.75))
  const capture = asked.has('capture')
  return (
    <Fallback onFail={onFail}>
      <Canvas shadows="soft" dpr={capture ? 1 : dpr} camera={{ fov, near: 0.1, far: 90, position: [0, 3, 16] }}
        gl={{ antialias: false, powerPreference: 'high-performance' }} flat frameloop={capture ? 'never' : 'always'}
        role="img" aria-label={label}
        onCreated={({ gl }) => gl.domElement.addEventListener('webglcontextlost', () => onFail?.())}>
        {capture && <Capture />}
        {!capture && <PerformanceMonitor onDecline={() => { setDpr(1); setQuality('low') }} flipflops={2} />}
        <Quality.Provider value={quality}>
          <Suspense fallback={null}>
            {children}
            <Ready onReady={onReady} />
            {quality === 'high'
              ? <EffectComposer multisampling={0}>
                  <N8AO aoRadius={0.9} intensity={2.6} distanceFalloff={0.6} quality="medium" halfRes color="#22303c" />
                  <Bloom luminanceThreshold={1.05} intensity={0.55} mipmapBlur radius={0.7} />
                  <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
                  <Vignette offset={0.32} darkness={0.42} />
                  <SMAA />
                </EffectComposer>
              : <EffectComposer multisampling={2}><ToneMapping mode={ToneMappingMode.ACES_FILMIC} /></EffectComposer>}
          </Suspense>
        </Quality.Provider>
      </Canvas>
    </Fallback>
  )
}

function Ready({ onReady }: { onReady?: () => void }) {
  useEffect(() => { onReady?.() }, [onReady])
  return null
}
