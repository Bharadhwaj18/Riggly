'use client'

// Turnable knobs for the 3D pedals and the amp: drag to turn, or tap to step it round.

import { useEffect, useRef } from 'react'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import type { Group } from 'three'

const MIN = -2.6, MAX = 2.6

/** A knob's angle and the pointer handlers that turn it. `start` resets the knob whenever it changes. */
export function useKnob(start: number) {
  const ref = useRef<Group>(null)
  const angle = useRef(start)
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null)
  useEffect(() => { angle.current = start }, [start])
  useFrame(() => { if (ref.current) ref.current.rotation.y += (angle.current - ref.current.rotation.y) * 0.25 })

  const turn = (by: number) => { angle.current = Math.max(MIN, Math.min(MAX, angle.current + by)) }
  const handlers = {
    onPointerDown(e: ThreeEvent<PointerEvent>) {
      e.stopPropagation()
      ;(e.target as Element | null)?.setPointerCapture?.(e.pointerId)
      drag.current = { x: e.clientX, y: e.clientY, moved: false }
      document.body.style.cursor = 'grabbing'
    },
    onPointerMove(e: ThreeEvent<PointerEvent>) {
      const d = drag.current
      if (!d) return
      e.stopPropagation()
      const dx = e.clientX - d.x, dy = e.clientY - d.y
      if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true
      // Up or right turns it up, like a real knob.
      turn(-(dx - dy) * 0.03)
      d.x = e.clientX; d.y = e.clientY
    },
    onPointerUp(e: ThreeEvent<PointerEvent>) {
      const d = drag.current
      if (!d) return
      e.stopPropagation()
      ;(e.target as Element | null)?.releasePointerCapture?.(e.pointerId)
      if (!d.moved) angle.current = angle.current - 0.8 < MIN ? MAX : angle.current - 0.8
      drag.current = null
      document.body.style.cursor = 'grab'
    },
    onPointerOver() { if (!drag.current) document.body.style.cursor = 'grab' },
    onPointerOut() { if (!drag.current) document.body.style.cursor = '' },
  }
  return { ref, handlers }
}
