// One request returns at most 1,000 rows, and says nothing when it leaves some out. Anything that needs a whole list
// (an export, a report, stock added up from the log) reads it here, page by page, until it has every row.

const PAGE = 1000

interface Page<T> { data: T[] | null; error: { message: string } | null; count?: number | null }

/**
 * Every row of a query. Build it with `{ count: 'exact' }`, an order that ends in a unique column (so pages can't
 * overlap) and `.range(from, to)`:
 *   allRows((from, to) => supabase.from('songs').select('*', { count: 'exact' }).order('title').order('id').range(from, to))
 * Throws if any page fails: part of a list must never pass for all of it.
 */
export async function allRows<T>(page: (from: number, to: number) => PromiseLike<Page<T>>): Promise<T[]> {
  const out: T[] = []
  for (;;) {
    const { data, error, count } = await page(out.length, out.length + PAGE - 1)
    if (error) throw new Error(error.message)
    if (!data?.length) return out
    out.push(...data)
    // The count, not the page's length, says when it's done: the server's own limit may be lower than ours.
    if (count != null && out.length >= count) return out
  }
}
