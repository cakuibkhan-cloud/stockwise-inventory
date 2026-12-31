// Makes setup.sql from the result of read_structure.sql:
//
//   node customer-setup/make_setup.mjs "C:/Users/you/Downloads/the file.csv"
//
// It only writes setup.sql in this folder. It does not contact any database.
import { readFileSync, writeFileSync } from 'node:fs'

const stop = message => {
  console.error('setup.sql was not changed. ' + message)
  process.exit(1)
}

const file = process.argv[2]
if (!file) stop('Give the path of the CSV file from Supabase.')

// A CSV file with the heading "structure" and one cell; "" in it means "
const csv = readFileSync(file, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')
const cell = csv.match(/^structure\n"([\s\S]*)"\s*$/)
if (!cell) stop('This is not the CSV file of read_structure.sql.')

const structure = cell[1].replaceAll('""', '"')
if (!structure.endsWith('-- END OF STRUCTURE')) stop('The end is missing, so the result was cut off.')

const notes = structure.match(/^-- (CHECK BY HAND|WARNING).*$/gm)
if (notes) stop('Look at these first:\n' + notes.join('\n'))

// These are in every Supabase project already
const BUILT_IN = ['pg_stat_statements', 'pgcrypto', 'supabase_vault', '"uuid-ossp"']
const USED = ['delete', 'insert', 'select', 'update']

const lines = structure.split('\n').flatMap(line => {
  if (BUILT_IN.some(name => line.startsWith(`create extension if not exists ${name} `))) return []

  if (line === 'set check_function_bodies = off;') return ['set local check_function_bodies = off;']

  // The name of a new shop, until the Administrator changes it in Settings
  if (line.startsWith('alter table public.app_settings alter column shop_name set default ')) {
    return ["alter table public.app_settings alter column shop_name set default 'My Shop'::text;"]
  }

  // Only the rights that the app uses. Supabase gives more by itself, such as
  // emptying a whole table.
  const grant = line.match(/^grant ([a-z, ]+) on (public\.\S+) to (\w+);$/)
  if (grant) {
    const rights = grant[1].split(', ').filter(right => USED.includes(right))
    return rights.length ? [`grant ${rights.join(', ')} on ${grant[2]} to ${grant[3]};`] : []
  }

  return [line]
})

const setup = `-- StockWise: the database of a new customer
-- Made by make_setup.mjs. Do not change it by hand; see GUIDE.md.
--
-- Run all of it ONCE in the SQL Editor of a new, empty Supabase project.
-- Either everything is made or, after an error, nothing.

begin;

do $$
begin
  if to_regclass('public.products') is not null then
    raise exception 'This project already has the StockWise tables. Nothing was changed.';
  end if;
end
$$;

${lines.slice(0, -1).join('\n')}

-- The settings of the shop. The app cannot save them without this row.
insert into public.app_settings (id) values (1);

commit;

select 'StockWise is ready. Next: first_administrator.sql' as result;
`

writeFileSync(new URL('./setup.sql', import.meta.url), setup)
console.log('setup.sql is ready.')
