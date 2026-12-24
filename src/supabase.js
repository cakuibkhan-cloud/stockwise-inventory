import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

export const supabase = createClient(supabaseUrl, supabaseKey)

// Loads every row of a table. One request returns at most 1,000 rows by
// default, so larger tables are read in several parts.
export async function fetchAll(table, orderBy, ascending) {
  const rows = new Map()
  let offset = 0
  let total = null

  while (total === null || offset < total) {
    const { data, error, count } = await supabase
      .from(table)
      .select('*', total === null ? { count: 'exact' } : undefined)
      .order(orderBy, { ascending })
      .order('id', { ascending })
      .range(offset, offset + 999)

    if (error) return { data: null, error }
    if (total === null) total = count ?? 0
    if (data.length === 0) break

    // Keyed by id: a row added meanwhile can shift others into the next part
    data.forEach(row => rows.set(row.id, row))
    offset += data.length
  }

  return { data: [...rows.values()], error: null }
}