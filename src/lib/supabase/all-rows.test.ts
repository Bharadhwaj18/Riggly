import { describe, expect, it } from 'vitest'
import { allRows } from './all-rows'

const server = (total: number, cap: number, counted = true) => {
  const calls: [number, number][] = []
  const page = async (from: number, to: number) => {
    calls.push([from, to])
    const data = Array.from({ length: total }, (_, i) => i).slice(from, Math.min(to + 1, from + cap))
    return { data, error: null, count: counted ? total : null }
  }
  return { page, calls }
}

describe('allRows', () => {
  it('reads past the 1,000 row limit, in order, with no repeats', async () => {
    const s = server(2500, 1000)
    expect(await allRows(s.page)).toEqual(Array.from({ length: 2500 }, (_, i) => i))
    expect(s.calls).toHaveLength(3)
  })
  it('still gets everything when the server returns fewer rows than asked for', async () => {
    expect(await allRows(server(950, 400).page)).toHaveLength(950)
  })
  it('makes one request when it all fits, and handles nothing', async () => {
    const s = server(1000, 1000)
    expect(await allRows(s.page)).toHaveLength(1000)
    expect(s.calls).toHaveLength(1)
    expect(await allRows(server(0, 1000).page)).toEqual([])
  })
  it('works without a count', async () => {
    expect(await allRows(server(1500, 1000, false).page)).toHaveLength(1500)
  })
  it('throws when a page fails, instead of returning part of the list', async () => {
    await expect(allRows(async from => (from === 0 ? { data: [1], error: null, count: 2 } : { data: null, error: { message: 'offline' } }))).rejects.toThrow('offline')
  })
})
