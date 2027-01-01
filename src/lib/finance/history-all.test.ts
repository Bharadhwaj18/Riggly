import { describe, expect, it } from 'vitest'
import { loadAllHistory } from './ledger'

type Client = Parameters<typeof loadAllHistory>[0]
const client = (count: number) => {
  const asked: number[] = []
  const rpc = async (_: string, a: { p_limit: number; p_offset: number }) => {
    asked.push(a.p_offset)
    return { data: { count, rows: Array.from({ length: Math.max(0, Math.min(a.p_limit, count - a.p_offset)) }, (_, i) => ({ id: a.p_offset + i })) }, error: null }
  }
  return { asked, db: { rpc } as unknown as Client }
}

describe('loadAllHistory', () => {
  it('reads on until it has every entry, in order', async () => {
    const c = client(7)
    expect((await loadAllHistory(c.db, 'ws', {}, 3)).map(r => r.id)).toEqual([0, 1, 2, 3, 4, 5, 6])
    expect(c.asked).toEqual([0, 3, 6])
  })
  it('stops straight away when there is nothing', async () => {
    const c = client(0)
    expect(await loadAllHistory(c.db, 'ws', {}, 3)).toEqual([])
    expect(c.asked).toEqual([0])
  })
})
