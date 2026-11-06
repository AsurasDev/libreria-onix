"use client"

import { useEffect, useRef, useState } from "react"

export default function CustomCursor() {
  const cursorRef = useRef<HTMLDivElement>(null)
  const labelRef = useRef<HTMLDivElement>(null)
  const [show, setShow] = useState(false)
  const [label, setLabel] = useState("")
  const [isHover, setIsHover] = useState(false)

  useEffect(() => {
    // Check if cursor is enabled in tweaks
    const checkEnabled = () => {
      const enabled = document.body.classList.contains("has-cursor")
      return enabled
    }

    if (!checkEnabled()) return

    let tx = 0
    let ty = 0
    let targetX = 0
    let targetY = 0

    const move = (e: MouseEvent) => {
      tx = e.clientX
      ty = e.clientY
    }

    let frame = 0
    const tick = () => {
      targetX += (tx - targetX) * 0.2
      targetY += (ty - targetY) * 0.2

      if (cursorRef.current) {
        cursorRef.current.style.transform = `translate(${targetX}px, ${targetY}px)`
      }
      frame = requestAnimationFrame(tick)
    }

    const over = (e: MouseEvent) => {
      const a = (e.target as HTMLElement).closest("[data-cursor]")
      if (a) {
        const text = a.getAttribute("data-cursor")
        setLabel(text || "")
        setIsHover(true)
        setShow(true)
      }
    }

    const out = () => {
      setIsHover(false)
      setLabel("")
    }

    document.addEventListener("mousemove", move)
    document.addEventListener("mouseover", over)
    document.addEventListener("mouseout", out)
    tick()

    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener("mousemove", move)
      document.removeEventListener("mouseover", over)
      document.removeEventListener("mouseout", out)
    }
  }, [])

  return (
    <>
      <style>{`
        .cursor {
          position: fixed;
          pointer-events: none;
          z-index: 9999;
          transform: translate(-50%, -50%);
          mix-blend-mode: difference;
        }

        .cursor--dot {
          width: 14px;
          height: 14px;
          border-radius: 50%;
          background: var(--fg);
          transition: all 240ms cubic-bezier(0.2, 0.7, 0.1, 1);
        }

        .cursor.is-hover .cursor--dot {
          width: 72px;
          height: 72px;
          background: var(--accent);
          mix-blend-mode: normal;
        }

        .cursor__label {
          position: absolute;
          inset: 0;
          display: grid;
          place-items: center;
          font-family: var(--font-mono);
          font-size: 10px;
          text-transform: uppercase;
          letter-spacing: 0.1em;
          color: var(--bg);
          opacity: 0;
          transition: opacity 240ms cubic-bezier(0.2, 0.7, 0.1, 1);
          white-space: nowrap;
          font-weight: 700;
        }

        .cursor.is-hover .cursor__label {
          opacity: 1;
        }

        @media (hover: none), (pointer: coarse) {
          .cursor {
            display: none;
          }
        }
      `}</style>

      <div
        ref={cursorRef}
        className={`cursor ${isHover ? "is-hover" : ""}`}
        style={{ display: show ? "block" : "none" }}
      >
        <div className="cursor--dot">
          <div className="cursor__label" ref={labelRef}>
            {label}
          </div>
        </div>
      </div>
    </>
  )
}
