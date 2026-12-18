import React from 'react'
import ReactDOM from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import AppRouter from './AppRouter.tsx'
import './index.css'

registerSW({ immediate: true })

// Ignore uncaught errors originating solely from injected browser extensions
// (e.g., conflicting Web3 wallet extensions overwriting window.ethereum).
if (typeof window !== 'undefined') {
  // Automatically reload once when a new deployment invalidates a lazy-loaded Vite chunk hash
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault()
    const key = 'lynda_chunk_reload_ts'
    const lastReload = Number(window.sessionStorage.getItem(key) || '0')
    if (Date.now() - lastReload > 15_000) {
      window.sessionStorage.setItem(key, String(Date.now()))
      window.location.reload()
    }
  })

  window.addEventListener(
    'error',
    (event) => {
      const filename = event.filename || ''
      const stack = event.error instanceof Error ? event.error.stack || '' : ''
      const isExtensionSource =
        filename.startsWith('chrome-extension://') ||
        filename.startsWith('moz-extension://') ||
        filename.startsWith('safari-extension://') ||
        (event.message.includes('Cannot set property ethereum') &&
          stack.includes('chrome-extension://'))

      if (isExtensionSource) {
        event.preventDefault()
        event.stopImmediatePropagation()
      }
    },
    true
  )
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppRouter />
  </React.StrictMode>,
)
