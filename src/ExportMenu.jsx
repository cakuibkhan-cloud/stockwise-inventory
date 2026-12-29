import { useEffect, useRef, useState } from 'react'
import { ClipboardCopy, Download, FileSpreadsheet, FileText, MessageCircle, Table } from 'lucide-react'
import { exportCsv, exportExcel, exportGoogleSheets, exportPdf } from './exportReport'
import { PAGE_FILTERS, REPORT_CHOICES } from './salesReportData'
import { openWhatsApp, reportText } from './whatsapp'

const CHOICES = [
  { name: 'PDF', hint: 'Choose "Save as PDF" in the print window', Icon: FileText, run: exportPdf, done: '' },
  { name: 'Excel', hint: 'One file, with a sheet for each table', Icon: FileSpreadsheet, run: exportExcel, done: 'Excel file downloaded.' },
  { name: 'Google Sheets', hint: 'Opens a new sheet, then press Ctrl+V', Icon: ClipboardCopy, run: exportGoogleSheets, done: 'Report copied. Click cell A1 in the new sheet and press Ctrl+V.' },
  { name: 'CSV', hint: 'Simple file for any spreadsheet app', Icon: Table, run: exportCsv, done: 'CSV file downloaded.' }
]

const WHATSAPP_CHOICES = [
  {
    name: 'Open WhatsApp',
    hint: 'The main figures as a message. Choose who gets it, then press Send',
    Icon: MessageCircle,
    run: report => openWhatsApp(reportText(report)),
    done: 'For the full report, export a PDF or Excel file and attach it in the chat.'
  }
]

const MENUS = [
  { name: 'WhatsApp', Icon: MessageCircle, choices: WHATSAPP_CHOICES, className: 'whatsapp' },
  { name: 'Export', Icon: Download, choices: CHOICES }
]

// WhatsApp and Export buttons of the Reports page; getReport(choice) returns the report to export
function ExportMenu({ getReport }) {
  // Name of the open menu, or empty
  const [open, setOpen] = useState('')
  const [reportFor, setReportFor] = useState(PAGE_FILTERS)
  const [message, setMessage] = useState(null)
  const boxRef = useRef(null)
  const buttonRef = useRef(null)

  // Close with a click anywhere else, or with the Escape key
  useEffect(() => {
    if (!open) return

    function handlePointer(event) {
      if (!boxRef.current?.contains(event.target)) setOpen('')
    }

    function handleKey(event) {
      if (event.key !== 'Escape') return
      setOpen('')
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
    setOpen('')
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
      <div className="export-menus" ref={boxRef}>
        {MENUS.map(({ name, Icon, choices, className }) => (
          <div key={name} className="export-menu">
            <button
              ref={open === name ? buttonRef : undefined}
              type="button"
              className={className}
              aria-expanded={open === name}
              onClick={() => setOpen(current => current === name ? '' : name)}
            >
              <Icon aria-hidden="true" /> {name}
            </button>

            {open === name && (
              <div className="export-list">
                <label>
                  Report for
                  <select value={reportFor} onChange={event => setReportFor(event.target.value)}>
                    {REPORT_CHOICES.map(choice => <option key={choice}>{choice}</option>)}
                  </select>
                </label>

                {choices.map(choice => (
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
        ))}
      </div>
    </div>
  )
}

export default ExportMenu
