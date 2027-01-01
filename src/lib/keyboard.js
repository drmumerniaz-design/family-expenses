/* Keeps a sheet above the phone's keyboard: the height still visible, and the space the keyboard takes (used in styles.css) */
export function watchKeyboard() {
  const v = window.visualViewport, root = document.documentElement
  if (!v) return
  const set = () => {
    if (Math.abs(v.scale - 1) > 0.01) return // zoomed in with two fingers, not a keyboard
    root.style.setProperty('--vvh', Math.round(v.height) + 'px')
    root.style.setProperty('--kb', Math.max(0, Math.round(root.clientHeight - v.height - v.offsetTop)) + 'px')
  }
  v.addEventListener('resize', set); v.addEventListener('scroll', set); set()
}
