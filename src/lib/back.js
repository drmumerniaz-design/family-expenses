import { createContext, useCallback, useEffect, useRef, useState } from 'react'

/* Everything that opens on top of a screen registers here, so "back" closes the top one first. */
export const Layers = createContext(() => () => {})

export function useLayers() {
  const list = useRef([]), [open, setOpen] = useState(0)
  const add = useCallback((close) => {
    list.current.push(close); setOpen(list.current.length)
    return () => { list.current = list.current.filter((f) => f !== close); setOpen(list.current.length) }
  }, [])
  return { add, open, top: () => list.current.at(-1) }
}

let settled = false // once for each loading of the page

/* The phone's back button, back swipe, or the browser's back arrow: closes what is on top, then returns
   to the screen before, instead of leaving the app. depth = how many steps there are to go back. */
export function useBack(depth, back) {
  const at = useRef(0), own = useRef(0), fn = useRef(back)
  useEffect(() => { fn.current = back })
  useEffect(() => {
    const move = depth - at.current
    at.current = depth
    if (move > 0) for (let i = move - 1; i >= 0; i--) window.history.pushState({ depth: depth - i }, '')
    else if (move < 0) { own.current++; window.history.go(move) }
  }, [depth])
  useEffect(() => {
    const left = !settled && window.history.state?.depth
    settled = true
    if (left) { own.current++; window.history.go(-left) } // the page was reloaded: it starts on Home, so the steps from before are taken back
    const on = (e) => {
      if (own.current) { own.current--; return } // our own step back after something was closed on screen
      const to = e.state?.depth || 0
      for (; at.current > to; at.current--) fn.current()
    }
    window.addEventListener('popstate', on)
    return () => window.removeEventListener('popstate', on)
  }, [])
}
