"use client"

import Link from "next/link"

export type ToastItem = { id: number; message: string; href?: string; linkLabel?: string; tone?: "info" | "error" }

/** Small live region for wishlist feedback (the starter's Toaster was removed). */
const Toast = ({ toasts, onDismiss }: { toasts: ToastItem[]; onDismiss: (id: number) => void }) => (
  <div className="wl-toasts" role="status" aria-live="polite">
    {toasts.map(toast => (
      <div key={toast.id} className={`wl-toast${toast.tone === "error" ? " wl-toast--error" : ""}`}>
        <span className="wl-toast__msg">{toast.message}</span>
        {toast.href && (
          <Link href={toast.href} className="wl-toast__link" onClick={() => onDismiss(toast.id)}>
            {toast.linkLabel ?? "Ver →"}
          </Link>
        )}
        <button type="button" className="wl-toast__close" aria-label="Cerrar aviso" onClick={() => onDismiss(toast.id)}>×</button>
      </div>
    ))}
  </div>
)

export default Toast
