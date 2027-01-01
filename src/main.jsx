import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/archivo/standard.css'
import App from './App.jsx'
import { watchKeyboard } from './lib/keyboard'
import { watchTheme } from './lib/theme'
import './styles.css'

watchTheme()
watchKeyboard()
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>
)

// Keeps the app itself on the phone so it opens without internet
if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js')
