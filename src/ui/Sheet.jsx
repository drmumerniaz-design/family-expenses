import { useContext, useEffect, useImperativeHandle, useRef } from 'react'
import { createPortal } from 'react-dom'
import { Layers } from '../lib/back'
import { Icon } from './Icon'

/* A panel that slides up on a phone and opens in the middle on a computer.
   Closes with its button, Escape, the phone's back button, or by pulling its top down. light: a tap outside closes it too. */
export function Sheet({ title, onClose, onSubmit, foot, children, light, tall, ref }) {
  const box = useRef(), add = useContext(Layers), leave = useRef(() => {}), closing = useRef(false), drag = useRef(null)
  const close = () => {
    if (closing.current) return
    closing.current = true; leave.current()
    const d = box.current
    let over = false
    const done = () => { if (!over) { over = true; onClose() } }
    if (!d || matchMedia('(prefers-reduced-motion: reduce)').matches) return done()
    d.classList.add('closing'); d.addEventListener('animationend', (e) => e.target === d && done()); setTimeout(done, 260)
  }
  const latest = useRef(close)
  useEffect(() => { latest.current = close })
  useImperativeHandle(ref, () => ({ close: () => latest.current() }), [])
  useEffect(() => {
    const d = box.current, from = document.activeElement
    if (!d.open) d.showModal()
    d.querySelector('[data-focus]')?.focus() // the field to begin with, now that it is on screen
    leave.current = add(() => latest.current())
    return () => { leave.current(); if (from?.isConnected) from.focus({ preventScroll: true }) } // and back to the button that opened it
  }, [add])

  const start = (e) => { if (e.pointerType === 'touch' && !e.target.closest('button')) drag.current = e.clientY }
  const move = (e) => { if (drag.current !== null) box.current.style.translate = `0 ${Math.max(0, e.clientY - drag.current)}px` }
  const stop = (e) => {
    if (drag.current === null) return
    const far = e.clientY - drag.current > 110
    drag.current = null
    if (far) close(); else box.current.style.translate = ''
  }
  return createPortal(
    <dialog ref={box} className={tall ? 'tall' : ''} aria-label={title} onCancel={(e) => { e.preventDefault(); close() }} onClick={(e) => { if (light && e.target === box.current) close() }}>
      <form noValidate autoComplete="off" onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); onSubmit?.() }}>
        <div className="sheet-top" onPointerDown={start} onPointerMove={move} onPointerUp={stop} onPointerCancel={stop}>
          <i className="grip" /><h2>{title}</h2><button type="button" className="round" aria-label="Close" onClick={close}><Icon n="x" size={18} /></button>
        </div>
        <div className="sheet-body">{children}</div>
        {foot && <div className="sheet-foot">{foot}</div>}
      </form>
    </dialog>, document.body)
}
