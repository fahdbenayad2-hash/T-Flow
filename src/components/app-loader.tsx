import { useLayoutEffect, useEffect, useState } from 'react'

const MIN_DISPLAY_MS = 2700
const SESSION_KEY = 'tflow-intro-shown-v1'

export function AppLoader() {
  const [show, setShow] = useState(true)
  const [hiding, setHiding] = useState(false)
  const [ready, setReady] = useState(false)

  useLayoutEffect(() => {
    try {
      if (
        sessionStorage.getItem(SESSION_KEY) ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ) {
        setShow(false)
        return
      }
      sessionStorage.setItem(SESSION_KEY, '1')
    } catch {
      // Browser privacy settings must not block access behind a decorative loader.
      setShow(false)
      return
    }
    setReady(true)
  }, [])

  useEffect(() => {
    if (!ready) return

    const hideTimer = window.setTimeout(() => setHiding(true), MIN_DISPLAY_MS)
    // Do not depend on every external resource loading or on a CSS animation event.
    const removeTimer = window.setTimeout(() => setShow(false), MIN_DISPLAY_MS + 1000)
    return () => {
      window.clearTimeout(hideTimer)
      window.clearTimeout(removeTimer)
    }
  }, [ready])

  if (!show) return null

  return (
    <div
      className={`tflow-loader${hiding ? ' is-hiding' : ''}`}
      aria-hidden="true"
      dir="ltr"
      onAnimationEnd={(e) => {
        if (e.animationName === 'loaderOut') setShow(false)
      }}
    >
      <div className="stage">
        <div className="glow" />
        <img className="logo" src="/logo.png" alt="" />
        <div className="speed-burst">
          <span />
          <span />
          <span />
          <span />
          <span />
        </div>
      </div>

      <div className="progress-track">
        <div className="progress-fill" />
      </div>
    </div>
  )
}
