import { memo } from './books'

/* Light, dark, or as the phone is set. The choice is kept on this phone. */
export function applyTheme() {
  const look = memo.get('look'), root = document.documentElement
  if (look === 'light' || look === 'dark') root.dataset.look = look; else delete root.dataset.look // read in styles.css
  const dark = look === 'dark' || (look !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches)
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#0f1814' : '#edf2ef')
}
export function watchTheme() {
  applyTheme()
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme)
}
