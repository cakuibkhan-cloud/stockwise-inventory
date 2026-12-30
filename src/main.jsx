import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './theme.css'
import './index.css'
import './background.css'
import './background'
import App from './App.jsx'
import MouseTrail from './MouseTrail.jsx'

// Keeps the app itself on this computer, so that it opens without internet
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js')
    .catch(error => console.error('StockWise will not open without internet:', error))
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
    <MouseTrail />
  </StrictMode>,
)
