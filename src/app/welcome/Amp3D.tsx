'use client'

// The end of the signal chain as a 3D combo amp: black tolex cabinet, leather handle, a brushed-metal control
// panel with an input jack, knobs and a red jewel light, and a cloth grille that glows when the signal
// arrives. The sign-up line sits on the grille as real HTML, kept on the model each frame (same approach as
// Pedal3D). The amp leans a little toward the pointer, renders only while on screen, and holds still for
// "reduce motion".

import { useCallback, useMemo, useRef, type ReactNode } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { RoundedBox } from '@react-three/drei'
import { CanvasTexture, RepeatWrapping, SRGBColorSpace, type Group, type MeshStandardMaterial } from 'three'
import { StudioLight } from './Pedal3D'
import { useInView, useReducedMotion, usePointer } from './three-hooks'

const W = 9, H = 6.2, D = 3.4
const FRONT = D / 2
const FOV = 30
const CAM_Z = 17
const GRILLE_Y = -0.75
const PANEL_Y = 2.2
/** CSS pixels of the grille's words per world unit. */
const CSS_PER_UNIT = 72

/** A woven cloth texture for the grille, drawn once. */
function useCloth() {
  return useMemo(() => {
    const c = document.createElement('canvas')
    c.width = c.height = 64
    const g = c.getContext('2d')!
    g.fillStyle = '#1d1915'
    g.fillRect(0, 0, 64, 64)
    for (let i = -64; i < 128; i += 4) {
      g.strokeStyle = 'rgba(255,240,215,.07)'; g.lineWidth = 1.4
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 64, 64); g.stroke()
      g.strokeStyle = 'rgba(0,0,0,.35)'
      g.beginPath(); g.moveTo(i + 64, 0); g.lineTo(i, 64); g.stroke()
    }
    const t = new CanvasTexture(c)
    t.wrapS = t.wrapT = RepeatWrapping
    t.repeat.set(18, 9)
    t.colorSpace = SRGBColorSpace
    return t
  }, [])
}

/** The panel's printed labels. */
function usePanelLabels() {
  return useMemo(() => {
    const c = document.createElement('canvas')
    c.width = 1024; c.height = 64
    const g = c.getContext('2d')!
    g.fillStyle = 'rgba(0,0,0,.6)'
    g.font = '800 22px system-ui, sans-serif'
    g.textAlign = 'center'
    const at = (x: number) => ((x + 4.2) / 8.4) * 1024
    ;([['INPUT', -3.4], ['VOLUME', -1.9], ['TREBLE', -0.7], ['MIDDLE', 0.5], ['BASS', 1.7], ['POWER', 3.3]] as const)
      .forEach(([label, x]) => g.fillText(label.split('').join(String.fromCharCode(8202)), at(x), 44))
    const t = new CanvasTexture(c)
    t.colorSpace = SRGBColorSpace
    return t
  }, [])
}

function Knob({ x, turn }: { x: number; turn: number }) {
  const ref = useRef<Group>(null)
  useFrame(() => { if (ref.current) ref.current.rotation.y += (turn - ref.current.rotation.y) * 0.06 })
  return (
    <group position={[x, PANEL_Y + 0.12, FRONT + 0.05]} rotation={[Math.PI / 2, 0, 0]}>
      <group ref={ref}>
        <mesh position={[0, 0.16, 0]}><cylinderGeometry args={[0.28, 0.32, 0.32, 32]} /><meshStandardMaterial color="#111" roughness={0.5} /></mesh>
        <mesh position={[0, 0.325, -0.13]}><boxGeometry args={[0.05, 0.01, 0.2]} /><meshStandardMaterial color="#f2f2f2" /></mesh>
      </group>
    </group>
  )
}

function Jewel({ on }: { on: boolean }) {
  const mat = useRef<MeshStandardMaterial>(null)
  useFrame(() => { if (mat.current) mat.current.emissiveIntensity += ((on ? 5 : 0) - mat.current.emissiveIntensity) * 0.08 })
  return (
    <group position={[3.3, PANEL_Y + 0.12, FRONT + 0.06]}>
      <mesh rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.24, 0.06, 12, 32]} /><meshStandardMaterial color="#cfcfcf" metalness={0.9} roughness={0.25} /></mesh>
      <mesh position={[0, 0, 0.06]}><sphereGeometry args={[0.2, 24, 16]} /><meshStandardMaterial ref={mat} color={on ? '#ff5050' : '#3a0b0b'} emissive="#ff2020" emissiveIntensity={0} roughness={0.2} /></mesh>
      {on && <pointLight position={[0, 0, 0.8]} color="#ff3030" intensity={2} distance={4} />}
    </group>
  )
}

function Model({ on, place, still }: { on: boolean; place: (transform: string, perspective: string) => void; still: boolean }) {
  const group = useRef<Group>(null)
  const glow = useRef<MeshStandardMaterial>(null)
  const pointer = usePointer()
  const size = useThree(st => st.size)
  const cloth = useCloth()
  const labels = usePanelLabels()

  useFrame(({ clock }) => {
    const g = group.current
    if (!g) return
    const t = clock.getElapsedTime()
    const tx = still ? 0.08 : 0.08 + pointer.current.y * 0.05
    const ty = still ? 0 : pointer.current.x * 0.12 + Math.sin(t * 0.4) * 0.015
    g.rotation.x += (tx - g.rotation.x) * 0.05
    g.rotation.y += (ty - g.rotation.y) * 0.05
    if (glow.current) glow.current.emissiveIntensity += ((on ? 0.06 : 0) - glow.current.emissiveIntensity) * 0.04
    const s = size.height / (2 * CAM_Z * Math.tan((FOV / 2) * Math.PI / 180))
    place(`rotateX(${-g.rotation.x}rad) rotateY(${g.rotation.y}rad) translate3d(0, ${-GRILLE_Y * s}px, ${(FRONT + 0.04) * s}px) scale(${s / CSS_PER_UNIT}) translate(-50%, -50%)`, `${s * CAM_Z}px`)
  })

  return (
    <group ref={group}>
      {/* Cabinet in black tolex */}
      <RoundedBox args={[W, H, D]} radius={0.35} smoothness={5}>
        <meshStandardMaterial color="#151515" roughness={0.85} />
      </RoundedBox>
      {/* Leather carry handle */}
      <mesh position={[0, H / 2, 0]} rotation={[0, 0, 0]}>
        <torusGeometry args={[1.1, 0.14, 12, 40, Math.PI]} />
        <meshStandardMaterial color="#3a2a1c" roughness={0.6} />
      </mesh>
      {/* Brushed metal control panel */}
      <mesh position={[0, PANEL_Y, FRONT + 0.02]}>
        <boxGeometry args={[8.4, 1.25, 0.06]} />
        <meshStandardMaterial color="#d6d6d6" metalness={0.85} roughness={0.35} />
      </mesh>
      <mesh position={[0, PANEL_Y - 0.4, FRONT + 0.056]}>
        <planeGeometry args={[8.4, 0.525]} />
        <meshBasicMaterial map={labels} transparent toneMapped={false} />
      </mesh>
      {/* The input jack */}
      <group position={[-3.4, PANEL_Y + 0.12, FRONT + 0.05]} rotation={[Math.PI / 2, 0, 0]}>
        <mesh><cylinderGeometry args={[0.24, 0.24, 0.08, 6]} /><meshStandardMaterial color="#bdbdbd" metalness={0.9} roughness={0.3} /></mesh>
        <mesh position={[0, 0.03, 0]}><cylinderGeometry args={[0.12, 0.12, 0.06, 24]} /><meshStandardMaterial color="#050505" /></mesh>
      </group>
      <Knob x={-1.9} turn={on ? 0.7 : -2} />
      <Knob x={-0.7} turn={0.35} />
      <Knob x={0.5} turn={-0.2} />
      <Knob x={1.7} turn={0.5} />
      <Jewel on={on} />
      {/* Pale piping round the grille, then the cloth, glowing from the valves when on */}
      <mesh position={[0, GRILLE_Y, FRONT + 0.005]}>
        <boxGeometry args={[8.55, 4.45, 0.04]} />
        <meshStandardMaterial color="#cfc6ad" roughness={0.6} />
      </mesh>
      <mesh position={[0, GRILLE_Y, FRONT + 0.03]}>
        <boxGeometry args={[8.35, 4.25, 0.04]} />
        <meshStandardMaterial ref={glow} map={cloth} color="#6e6e6e" emissive="#ff8a3a" emissiveIntensity={0} roughness={1} />
      </mesh>
      {/* Feet */}
      {[-3.6, 3.6].map(x => (
        <mesh key={x} position={[x, -H / 2 - 0.08, 0.8]}><boxGeometry args={[1.1, 0.18, 0.9]} /><meshStandardMaterial color="#0a0a0a" roughness={0.7} /></mesh>
      ))}
    </group>
  )
}

export default function Amp3D({ on, grille }: { on: boolean; grille: ReactNode }) {
  const [box, inView] = useInView<HTMLDivElement>()
  const still = useReducedMotion()
  const face = useRef<HTMLDivElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const place = useCallback((transform: string, perspective: string) => {
    if (face.current) face.current.style.transform = transform
    if (stage.current) stage.current.style.perspective = perspective
  }, [])
  return (
    <div ref={box} className="absolute inset-0">
      <Canvas frameloop={inView ? 'always' : 'never'} dpr={[1, 2]} camera={{ position: [0, 0, CAM_Z], fov: FOV }} gl={{ antialias: true, alpha: true }} style={{ touchAction: 'pan-y' }}>
        <StudioLight />
        <Model on={on} place={place} still={still} />
      </Canvas>
      <div ref={stage} className="pointer-events-none absolute inset-0">
        <div className="absolute left-1/2 top-1/2 h-0 w-0" style={{ transformStyle: 'preserve-3d' }}>
          <div ref={face} className="absolute left-0 top-0" style={{ transformOrigin: '0 0' }}>{grille}</div>
        </div>
      </div>
    </div>
  )
}
