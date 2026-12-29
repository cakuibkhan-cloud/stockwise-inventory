import { SHOP_NAME } from './receipt'

// A report is { title, date, fileDate, sections }. A section is
// { sheet, title, note, columns: [{ title, type }], rows, total, say }.
// say turns a row into a line of a WhatsApp message (whatsapp.js); whole means
// that no row may be left out of that message.
// Column types: 'text', 'number' or 'money'.

const escapeXml = text => String(text)
  // eslint-disable-next-line no-control-regex
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')

const isNumber = value => typeof value === 'number' && Number.isFinite(value)

export function show(value, type) {
  if (!isNumber(value)) return value ?? ''
  const text = value.toLocaleString('en-PK', { maximumFractionDigits: 2 })
  return type === 'money' ? 'Rs. ' + text : text
}

const allRows = section => section.total ? [...section.rows, section.total] : section.rows
const fileName = (report, ending) =>
  `${report.title} ${report.fileDate}.${ending}`

function download(content, type, name) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}

/* ---------- PDF: a print page, saved with "Save as PDF" ---------- */

export function exportPdf(report) {
  const page = window.open('', '_blank', 'width=1000,height=720')
  if (!page) throw new Error('Please allow pop-ups for this site to make the PDF.')

  const side = column => column.type === 'text' ? '' : ' class="num"'
  const sections = report.sections.map(section => `
  <section>
    <h2>${escapeXml(section.title)}</h2>
    ${section.note ? `<p>${escapeXml(section.note)}</p>` : ''}
    <table>
      <thead><tr>${section.columns.map(column => `<th${side(column)}>${escapeXml(column.title)}</th>`).join('')}</tr></thead>
      <tbody>${allRows(section).map(row => `
        <tr${row === section.total ? ' class="total"' : ''}>${row.map((value, i) =>
          `<td${side(section.columns[i])}>${escapeXml(show(value, section.columns[i].type))}</td>`).join('')}</tr>`).join('')}
      </tbody>
    </table>
  </section>`).join('')

  page.document.write(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeXml(fileName(report, 'pdf').slice(0, -4))}</title>
<style>
  @page { size: A4 landscape; margin: 12mm; }
  body { margin: 0 auto; max-width: 270mm; font: 12px/1.45 'Segoe UI', Arial, sans-serif; color: #111827; }
  h1 { margin: 0; font-size: 22px; color: #172554; }
  h2 { margin: 22px 0 6px; font-size: 15px; color: #172554; break-after: avoid; }
  p { margin: 2px 0 8px; color: #475569; }
  table { width: 100%; border-collapse: collapse; }
  thead { display: table-header-group; }
  tr { break-inside: avoid; }
  th { padding: 6px 8px; text-align: left; font-size: 11px; color: #172554; border-bottom: 2px solid #172554; }
  td { padding: 5px 8px; border-bottom: 1px solid #cbd5e1; }
  .num { text-align: right; white-space: nowrap; }
  th.num { white-space: normal; }
  .total td { font-weight: 700; border-top: 2px solid #172554; }
</style>
</head>
<body>
  <h1>${escapeXml(SHOP_NAME)}</h1>
  <p>${escapeXml(report.title)}, ${escapeXml(report.date)}</p>
  ${sections}
</body>
</html>`)
  page.document.close()
  page.focus()
  setTimeout(() => page.print(), 300)
}

/* ---------- CSV and Google Sheets: all sections, one under another ---------- */

// Text starting with = + - @ would run as a formula in a spreadsheet
const safeText = value => {
  const text = String(value ?? '').replace(/[\t\r\n]+/g, ' ')
  return /^\s*[=+\-@]/.test(text) && text !== '-' ? "'" + text : text
}

function textGrid(report) {
  const grid = [[SHOP_NAME], [`${report.title}, ${report.date}`]]
  report.sections.forEach(section => {
    grid.push([], [section.title])
    if (section.note) grid.push([section.note])
    grid.push(section.columns.map(column => column.title), ...allRows(section))
  })
  return grid.map(row => row.map(value => isNumber(value) ? String(value) : safeText(value)))
}

export function toCsv(report) {
  return textGrid(report)
    .map(row => row.map(value => /[",]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value).join(','))
    .join('\r\n')
}

export function exportCsv(report) {
  // The first character tells Excel that the file may contain Urdu text
  download('\ufeff' + toCsv(report), 'text/csv;charset=utf-8', fileName(report, 'csv'))
}

export async function exportGoogleSheets(report) {
  try {
    await navigator.clipboard.writeText(textGrid(report).map(row => row.join('\t')).join('\n'))
  } catch {
    throw new Error('The report could not be copied. Please use CSV and open that file in Google Sheets.')
  }
  window.open('https://sheets.new', '_blank', 'noopener')
}

/* ---------- Excel: one sheet per section ---------- */

const STYLE = { plain: 0, title: 1, head: 2, number: 3, money: 4, money2: 5 }
const BOLD = 4 // bold copies of plain, number, money and money2 are 6 to 9

const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="3"><numFmt numFmtId="164" formatCode="#,##0"/><numFmt numFmtId="165" formatCode="&quot;Rs. &quot;#,##0"/><numFmt numFmtId="166" formatCode="&quot;Rs. &quot;#,##0.00"/></numFmts>
<fonts count="4"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="14"/><color rgb="FF172554"/><name val="Calibri"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF172554"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="10">${[[0, 0, 0], [0, 3, 0], [0, 2, 2], [164, 0, 0], [165, 0, 0], [166, 0, 0], [0, 1, 0], [164, 1, 0], [165, 1, 0], [166, 1, 0]]
  .map(([format, font, fill]) => `<xf numFmtId="${format}" fontId="${font}" fillId="${fill}" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1"/>`).join('')}</cellXfs>
</styleSheet>`

const columnName = index => String.fromCharCode(65 + index)

function cellXml(value, reference, style) {
  if (isNumber(value)) return `<c r="${reference}" s="${style}"><v>${value}</v></c>`
  if (value === '' || value == null) return ''
  return `<c r="${reference}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`
}

function sheetXml(report, section) {
  const styleOf = (value, type, bold) => {
    let style = STYLE.plain
    if (isNumber(value) && type === 'number') style = STYLE.number
    if (isNumber(value) && type === 'money') style = Number.isInteger(value) ? STYLE.money : STYLE.money2
    if (!bold) return style
    return style === STYLE.plain ? 6 : style + BOLD
  }

  const lines = [
    [[section.title, STYLE.title]],
    [[[SHOP_NAME, report.date, section.note].filter(Boolean).join('. '), STYLE.plain]],
    [],
    section.columns.map(column => [column.title, STYLE.head]),
    ...allRows(section).map(row => row.map((value, i) =>
      [value, styleOf(value, section.columns[i].type, row === section.total)]))
  ]

  const widths = section.columns.map((column, i) => {
    const longest = Math.max(...[column.title, ...allRows(section).map(row => show(row[i], column.type))]
      .map(value => String(value).length))
    return `<col min="${i + 1}" max="${i + 1}" width="${Math.min(45, longest + 4)}" customWidth="1"/>`
  })

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="4" topLeftCell="A5" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.join('')}</cols><sheetData>${
    lines.map((cells, r) => `<row r="${r + 1}">${cells.map(([value, style], c) =>
      cellXml(value, columnName(c) + (r + 1), style)).join('')}</row>`).join('')
  }</sheetData></worksheet>`
}

export async function buildExcel(report) {
  const { zipSync, strToU8 } = await import('fflate')
  const sheets = report.sections
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
  const types = 'application/vnd.openxmlformats-officedocument.spreadsheetml.'
  const rels = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
  const packageRels = 'http://schemas.openxmlformats.org/package/2006/relationships'

  const files = {
    '[Content_Types].xml': `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${types}sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${types}styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${types}worksheet+xml"/>`).join('')}</Types>`,
    '_rels/.rels': `${head}<Relationships xmlns="${packageRels}"><Relationship Id="rId1" Type="${rels}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${head}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${rels}"><sheets>${sheets.map((section, i) => `<sheet name="${escapeXml(section.sheet)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${head}<Relationships xmlns="${packageRels}">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${rels}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${rels}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': STYLES_XML
  }
  sheets.forEach((section, i) => {
    files[`xl/worksheets/sheet${i + 1}.xml`] = sheetXml(report, section)
  })

  return zipSync(Object.fromEntries(Object.entries(files).map(([name, text]) => [name, strToU8(text)])))
}

export async function exportExcel(report) {
  download(
    await buildExcel(report),
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    fileName(report, 'xlsx')
  )
}
