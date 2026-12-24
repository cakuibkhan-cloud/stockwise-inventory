import { useEffect, useRef, useState } from 'react'
import { ClipboardCopy, Download, FileSpreadsheet, FileText, Table } from 'lucide-react'
import { exportCsv, exportExcel, exportGoogleSheets, exportPdf } from './exportReport'
import { PAGE_FILTERS, REPORT_CHOICES } from './salesReportData'

const CHOICES = [
  { name: 'PDF', hint: 'Choose "Save as PDF" in the print window', Icon: FileText, run: exportPdf, done: '' },
  { name: 'Excel', hint: 'One file, with a sheet for each table', Icon: FileSpreadsheet, run: exportExcel, done: 'Excel file downloaded.' },
  { name: 'Google Sheets', hint: 'Opens a new sheet, then press Ctrl+V', Icon: ClipboardCopy, run: exportGoogleSheets, done: 'Report copied. Click cell A1 in the new sheet and press Ctrl+V.' },
  { name: 'CSV', hint: 'Simple file for any spreadsheet app', Icon: Table, run: exportCsv, done: 'CSV file downloaded.' }
]

// Export button of the Reports page; getReport(choice) returns the report to export
function ExportMenu({ getReport }) {
  const [open, setOpen] = useState(false)
  const [reportFor, setReportFor] = useState(PAGE_FILTERS)
  const [message, setMessage] = useState(null)
  const boxRef = useRef(null)
  const buttonRef = useRef(null)

  // Close with a click anywhere else, or with the Escape key
  useEffect(() => {
    if (!open) return

    function handlePointer(event) {
      if (!boxRef.current?.contains(event.target)) setOpen(false)
    }

    function handleKey(event) {
      if (event.key !== 'Escape') return
      setOpen(false)
      buttonRef.current?.focus()
    }

    document.addEventListener('pointerdown', handlePointer)
    document.addEventListener('keydown', handleKey)

    return () => {
      document.removeEventListener('pointerdown', handlePointer)
      document.removeEventListener('keydown', handleKey)
    }
  }, [open])

  // The message goes away by itself; a problem stays longer so it can be read
  useEffect(() => {
    if (!message) return

    const timer = setTimeout(() => setMessage(null), message.failed ? 15000 : 8000)
    return () => clearTimeout(timer)
  }, [message])

  async function choose(choice) {
    setOpen(false)
    setMessage(null)

    try {
      await choice.run(getReport(reportFor))
      if (choice.done) setMessage({ text: choice.done })
    } catch (error) {
      setMessage({ text: error.message, failed: true })
    }
  }

  return (
    <div className="export-bar">
      <p role="status">{message?.text}</p>
      <div className="export-menu" ref={boxRef}>
        <button
          ref={buttonRef}
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(current => !current)}
        >
          <Download aria-hidden="true" /> Export
        </button>

        {open && (
          <div className="export-list">
            <label>
              Report for
              <select value={reportFor} onChange={event => setReportFor(event.target.value)}>
                {REPORT_CHOICES.map(name => <option key={name}>{name}</option>)}
              </select>
            </label>

            {CHOICES.map(choice => (
              <button key={choice.name} type="button" onClick={() => choose(choice)}>
                <choice.Icon aria-hidden="true" />
                <span>
                  <b>{choice.name}</b>
                  {choice.hint}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

export default ExportMenu
