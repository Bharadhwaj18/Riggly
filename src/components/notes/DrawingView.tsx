import { DRAW_W, inkFor, strokePath, toolOpacity, type Drawing } from '@/lib/drawing'

/** A note's drawing, view only. Drawings are made in the Rigly app (with a stylus or a finger). */
export function DrawingView({ drawing, className }: { drawing: Drawing; className?: string }) {
  return (
    <svg viewBox={`0 0 ${DRAW_W} ${drawing.h}`} className={className} style={{ width: '100%', height: 'auto' }} role="img" aria-label="Drawing">
      {drawing.strokes.map((s, i) => (
        <path key={i} d={strokePath(s.p)} stroke={inkFor(s.c, false)} strokeOpacity={toolOpacity(s.t)} strokeWidth={s.w} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      ))}
    </svg>
  )
}

/** A note's drawings from the database (an untyped json column), or none. */
export const drawingsOf = (v: unknown): Drawing[] =>
  Array.isArray(v) ? v.filter((d): d is Drawing => !!d && typeof d === 'object' && Array.isArray((d as Drawing).strokes) && (d as Drawing).h > 0) : []
