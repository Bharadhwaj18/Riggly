'use client'

// A pedal as a real 3D model (three.js through React Three Fiber): a die-cast enclosure in the pedal's colour,
// chrome screws, two knobs, the input and output jacks, a red status LED and a footswitch you can press.
// The app screens sit on the pedal's display as live HTML (drei <Html transform>), so they stay sharp and
// clickable. The pedal leans a little toward the pointer and floats gently; it only renders while on screen,
// and holds still for people who turn on "reduce motion".

import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Environment, Lightformer, RoundedBox } from '@react-three/drei'
import { CanvasTexture, SRGBColorSpace, type Group, type Mesh, type MeshStandardMaterial } from 'three'
import { useInView, useReducedMotion, usePointer } from './three-hooks'
import { useKnob } from './knob'

/** Enclosure size in world units: width, height (along the board) and depth. */
const W = 3.6, H = 8.9, D = 1.0
const FACE = D / 2
/** Where the display sits, and how many CSS pixels of the app screen fit in one world unit. */
const SCREEN_Y = 0.05
const FOV = 30
const CAM_Z = 18.5
const CSS_PER_UNIT = 75

function Screw({ x, y }: { x: number; y: number }) {
  return (
    <group position={[x, y, FACE + 0.01]} rotation={[Math.PI / 2, 0, 0]}>
      <mesh><cylinderGeometry args={[0.13, 0.13, 0.05, 24]} /><meshStandardMaterial color="#d9d9d9" metalness={1} roughness={0.25} /></mesh>
      <mesh position={[0, 0.03, 0]} rotation={[0, Math.PI / 4, 0]}><boxGeometry args={[0.2, 0.02, 0.035]} /><meshStandardMaterial color="#2a2a2a" /></mesh>
      <mesh position={[0, 0.03, 0]} rotation={[0, -Math.PI / 4, 0]}><boxGeometry args={[0.2, 0.02, 0.035]} /><meshStandardMaterial color="#2a2a2a" /></mesh>
    </group>
  )
}

function Knob({ x, y, turn }: { x: number; y: number; turn: number }) {
  const { ref, handlers } = useKnob(turn)
  return (
    <group position={[x, y, FACE]} rotation={[Math.PI / 2, 0, 0]}>
      <group ref={ref} rotation={[0, turn, 0]} {...handlers}>
        <mesh position={[0, 0.17, 0]}><cylinderGeometry args={[0.3, 0.34, 0.34, 32]} /><meshStandardMaterial color="#141414" roughness={0.55} /></mesh>
        <mesh position={[0, 0.345, -0.15]}><boxGeometry args={[0.05, 0.01, 0.22]} /><meshStandardMaterial color="#f2f2f2" /></mesh>
      </group>
    </group>
  )
}

/** A 1/4" jack on the top or bottom edge: a hex nut round a dark socket. */
function Jack({ y }: { y: number }) {
  const out = y < 0
  return (
    <group position={[0, y, 0]} rotation={[out ? Math.PI : 0, 0, 0]}>
      <mesh position={[0, 0.03, 0]}><cylinderGeometry args={[0.32, 0.32, 0.1, 6]} /><meshStandardMaterial color="#cfcfcf" metalness={1} roughness={0.3} /></mesh>
      <mesh position={[0, 0.06, 0]}><cylinderGeometry args={[0.13, 0.13, 0.06, 24]} /><meshStandardMaterial color="#050505" /></mesh>
    </group>
  )
}

/** The stomp switch: a chrome dome in a hex nut. Pressing it pushes the dome down. */
function Footswitch({ y, onPress }: { y: number; onPress: () => void }) {
  const dome = useRef<Mesh>(null)
  const [down, setDown] = useState(false)
  useFrame(() => {
    if (!dome.current) return
    const target = down ? 0.12 : 0.24
    dome.current.position.y += (target - dome.current.position.y) * 0.35
  })
  return (
    <group position={[0, y, FACE]} rotation={[Math.PI / 2, 0, 0]}>
      <mesh position={[0, 0.05, 0]}><cylinderGeometry args={[0.58, 0.58, 0.1, 6]} /><meshStandardMaterial color="#d0d0d0" metalness={0.8} roughness={0.3} /></mesh>
      <mesh
        ref={dome}
        position={[0, 0.24, 0]}
        onPointerDown={e => { e.stopPropagation(); setDown(true); onPress() }}
        onPointerUp={() => setDown(false)}
        onPointerLeave={() => setDown(false)}
        onPointerOver={() => { document.body.style.cursor = 'pointer' }}
        onPointerOut={() => { document.body.style.cursor = '' }}
      >
        <cylinderGeometry args={[0.34, 0.38, 0.32, 40]} />
        <meshStandardMaterial color="#f4f4f4" metalness={0.75} roughness={0.22} />
      </mesh>
    </group>
  )
}

function Led({ on }: { on: boolean }) {
  const mat = useRef<MeshStandardMaterial>(null)
  useFrame(() => {
    if (!mat.current) return
    const target = on ? 4 : 0
    mat.current.emissiveIntensity += (target - mat.current.emissiveIntensity) * 0.12
  })
  return (
    <group position={[W / 2 - 0.72, H / 2 - 0.78, FACE]}>
      <mesh rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.17, 0.05, 12, 32]} /><meshStandardMaterial color="#e0e0e0" metalness={1} roughness={0.2} /></mesh>
      <mesh position={[0, 0, 0.04]}><sphereGeometry args={[0.15, 24, 16]} /><meshStandardMaterial ref={mat} color={on ? '#ff4040' : '#3a0b0b'} emissive="#ff2020" emissiveIntensity={0} roughness={0.25} /></mesh>
      {on && <pointLight position={[0, 0, 0.6]} color="#ff3030" intensity={1.4} distance={3} />}
    </group>
  )
}

/** The pedal's name, screen-printed in the top left: drawn once onto a texture in the page's display font. */
function NamePlate({ name }: { name: string }) {
  const texture = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = 512; c.height = 160
    const g = c.getContext('2d')!
    const probe = document.createElement('span')
    probe.className = 'font-display'
    document.body.appendChild(probe)
    const display = getComputedStyle(probe).fontFamily
    probe.remove()
    g.fillStyle = 'rgba(0,0,0,.5)'
    g.font = '900 26px system-ui, sans-serif'
    if ('letterSpacing' in g) (g as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '10px'
    g.fillText('RIGGLY', 4, 40)
    if ('letterSpacing' in g) (g as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '-1px'
    g.fillStyle = 'rgba(0,0,0,.82)'
    g.font = `italic 900 76px ${display}`
    g.fillText(name.toUpperCase(), 0, 122, 508)
    const t = new CanvasTexture(c)
    t.colorSpace = SRGBColorSpace
    t.anisotropy = 8
    return t
  }, [name])
  return (
    <mesh position={[-0.2, H / 2 - 0.62, FACE + 0.006]}>
      <planeGeometry args={[2.0, 0.625]} />
      <meshBasicMaterial map={texture} transparent toneMapped={false} />
    </mesh>
  )
}

function Model({ color, name, engaged, place, onPress, still }: {
  color: string; name: string; engaged: boolean; place: (transform: string, perspective: string) => void; onPress: () => void; still: boolean
}) {
  const group = useRef<Group>(null)
  const pointer = usePointer()
  const size = useThree(st => st.size)
  const camZ = useThree(st => st.camera.position.z)
  useFrame(({ clock }) => {
    const g = group.current
    if (!g) return
    const t = clock.getElapsedTime()
    const tx = still ? -0.12 : -0.12 + pointer.current.y * 0.08 + Math.sin(t * 0.7) * 0.015
    const ty = still ? 0 : pointer.current.x * 0.16 + Math.sin(t * 0.5) * 0.02
    g.rotation.x += (tx - g.rotation.x) * 0.06
    g.rotation.y += (ty - g.rotation.y) * 0.06
    g.position.y = still ? 0 : Math.sin(t * 0.9) * 0.05
    // Keep the HTML display glued to the model: the same perspective as the camera (set on the overlay),
    // the group's lean and float, then the display's place on the face. three.js y is up, CSS y is down.
    {
      const s = size.height / (2 * camZ * Math.tan((FOV / 2) * Math.PI / 180))
      place(`translateY(${-g.position.y * s}px) rotateX(${-g.rotation.x}rad) rotateY(${g.rotation.y}rad) translate3d(0, ${-SCREEN_Y * s}px, ${(FACE + 0.03) * s}px) scale(${s / CSS_PER_UNIT}) translate(-50%, -50%)`, `${s * camZ}px`)
    }
  })

  return (
    <group ref={group}>
      {/* The die-cast enclosure, painted */}
      <RoundedBox args={[W, H, D]} radius={0.32} smoothness={6} castShadow>
        <meshStandardMaterial color={color} metalness={0.35} roughness={0.42} />
      </RoundedBox>
      <Screw x={-W / 2 + 0.3} y={H / 2 - 0.3} /><Screw x={W / 2 - 0.3} y={H / 2 - 0.3} />
      <Screw x={-W / 2 + 0.3} y={-H / 2 + 0.3} /><Screw x={W / 2 - 0.3} y={-H / 2 + 0.3} />

      {/* Name plate, printed on the face */}
      <NamePlate name={name} />
      <Led on={engaged} />

      {/* The display: a black glass panel set into the face, with the app's screens on it */}
      <mesh position={[0, SCREEN_Y, FACE + 0.005]}>
        <boxGeometry args={[W - 0.5, 6.5, 0.04]} />
        <meshStandardMaterial color="#050505" metalness={0.2} roughness={0.15} />
      </mesh>

      <Knob x={-1.05} y={-3.72} turn={engaged ? 0.9 : -1.8} />
      <Knob x={1.05} y={-3.72} turn={0.4} />
      <Footswitch y={-3.72} onPress={onPress} />
      <Jack y={H / 2} />
      <Jack y={-H / 2} />
    </group>
  )
}

/** Studio light: softboxes for the chrome to reflect, made here rather than downloaded. */
export function StudioLight() {
  return (
    <>
      <ambientLight intensity={0.35} />
      <directionalLight position={[4, 6, 8]} intensity={1.6} />
      <directionalLight position={[-6, -2, 4]} intensity={0.4} color="#9fb8ff" />
      <Environment resolution={64} frames={1}>
        <Lightformer form="rect" intensity={3} position={[0, 5, 6]} scale={[10, 3, 1]} />
        <Lightformer form="rect" intensity={1.5} position={[-6, 0, 4]} rotation={[0, Math.PI / 3, 0]} scale={[4, 8, 1]} />
        <Lightformer form="rect" intensity={1} position={[6, -2, 3]} rotation={[0, -Math.PI / 3, 0]} scale={[4, 6, 1]} />
      </Environment>
    </>
  )
}

export default function Pedal3D({ color, name, engaged, screen, onPress }: {
  color: string; name: string; engaged: boolean; screen: ReactNode; onPress: () => void
}) {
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
      <Canvas
        frameloop={inView ? 'always' : 'never'}
        dpr={[1, 2]}
        camera={{ position: [0, 0, CAM_Z], fov: FOV }}
        gl={{ antialias: true, alpha: true }}
        style={{ touchAction: 'pan-y' }}
      >
        <StudioLight />
        <Model color={color} name={name} engaged={engaged} place={place} onPress={onPress} still={still} />
      </Canvas>
      {/* The live app screens, kept on the pedal's display by Model each frame */}
      <div ref={stage} className="pointer-events-none absolute inset-0 overflow-visible">
        <div className="absolute left-1/2 top-1/2 h-0 w-0" style={{ transformStyle: 'preserve-3d' }}>
          <div ref={face} className="pointer-events-auto absolute left-0 top-0" style={{ transformOrigin: '0 0' }}>{screen}</div>
        </div>
      </div>
    </div>
  )
}
