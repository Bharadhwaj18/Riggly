/**
 * Handwriting and sketches in a note, kept as strokes (not pictures) so they stay sharp at any size and are small to
 * save. Same shape as the Rigly app (src/lib/drawing.ts there), where drawings are made. A drawing is 1000 units wide; its height grows as you
 * add room. A stroke's points are flat [x, y, x, y, …] in those units.
 */
export type Tool = 'pen' | 'marker' | 'highlighter'
export interface Stroke { t: Tool; c: string; w: number; p: number[] }
export interface Drawing { id: string; h: number; strokes: Stroke[] }

export const DRAW_W = 1000
// The first ink is white on a dark note and black on a light one; older black ink (#1f1f1f) still swaps too.
export const INK = ['#f2f2f2', '#8e4ec6', '#e5484d', '#3e8ef7', '#30a46c', '#f5a524']
export const TOOL_WIDTH: Record<Tool, number> = { pen: 4, marker: 10, highlighter: 26 }
export const toolOpacity = (t: Tool) => (t === 'highlighter' ? 0.35 : 1)

/** A smooth SVG path through the points (midpoint quadratic curves), so quick strokes don't look jagged. */
export function strokePath(p: number[]): string {
  if (p.length < 2) return ''
  if (p.length <= 4) {
    const [x, y] = p
    const x2 = p[2] ?? x, y2 = p[3] ?? y
    return `M${x} ${y}L${x2 + 0.1} ${y2 + 0.1}`
  }
  let d = `M${p[0]} ${p[1]}`
  for (let i = 2; i < p.length - 2; i += 2) {
    const mx = (p[i] + p[i + 2]) / 2, my = (p[i + 1] + p[i + 3]) / 2
    d += `Q${p[i]} ${p[i + 1]} ${mx} ${my}`
  }
  return d + `L${p[p.length - 2]} ${p[p.length - 1]}`
}

/** Does the stroke pass within r units of (x, y)? The eraser takes away whole strokes, like Apple Notes' object eraser. */
export function strokeNear(s: Stroke, x: number, y: number, r: number): boolean {
  const rr = (r + s.w / 2) ** 2
  for (let i = 0; i < s.p.length; i += 2) if ((s.p[i] - x) ** 2 + (s.p[i + 1] - y) ** 2 <= rr) return true
  return false
}

/** Ink that reads on the note: white ink on a light note shows as black, and black ink on a dark note as white. */
export function inkFor(c: string, dark: boolean): string {
  if (c === '#f2f2f2' && !dark) return '#1f1f1f'
  if (c === '#1f1f1f' && dark) return '#f2f2f2'
  return c
}

/** The band of the page that has ink, with a little margin, so a drawing shows without empty space above and below. */
export function inkBand(d: Drawing): { y: number; h: number } {
  let lo = Infinity, hi = -Infinity
  for (const s of d.strokes) for (let i = 1; i < s.p.length; i += 2) { lo = Math.min(lo, s.p[i] - s.w); hi = Math.max(hi, s.p[i] + s.w) }
  if (!isFinite(lo)) return { y: 0, h: d.h }
  const y = Math.max(0, lo - 40), end = Math.min(d.h, hi + 40)
  return { y, h: Math.max(120, end - y) }
}

export const newDrawingId = () => `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
