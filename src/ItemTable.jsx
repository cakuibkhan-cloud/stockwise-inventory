import { useLayoutEffect, useRef } from 'react'
import { useItemView } from './itemView'
import ViewToggle from './ViewToggle'

// A table that can also be shown as cards. In cards every value needs its
// column name next to it, so the names are copied from the table heading.
function ItemTable({ page, className = '', children }) {
  const [view, setView] = useItemView(page, 'list')
  const boxRef = useRef(null)

  // After every drawing: the rows or the language may have changed
  useLayoutEffect(() => {
    const names = [...boxRef.current.querySelectorAll('thead th')].map(cell => cell.textContent)

    boxRef.current.querySelectorAll('tbody tr').forEach(row => {
      let column = 0

      for (const cell of row.cells) {
        cell.dataset.label = names[column] ?? ''
        column += cell.colSpan
      }
    })
  })

  return (
    <>
      <ViewToggle view={view} onChange={setView} />
      <div ref={boxRef} className={`table-box ${className} ${view === 'cards' ? 'item-cards' : ''}`}>
        {children}
      </div>
    </>
  )
}

export default ItemTable
