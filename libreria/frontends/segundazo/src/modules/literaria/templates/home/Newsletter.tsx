"use client"

import { useState } from "react"

const Newsletter = ({ heading, note }: { heading: string; note: string }) => {
  const [email, setEmail] = useState("")
  const [sent, setSent] = useState(false)
  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (email) setSent(true)
  }

  return (
    <section className="newsletter" id="diario">
      <h2 className="reveal">{heading}</h2>
      <form className="newsletter__form" onSubmit={onSubmit}>
        <div className="newsletter__field">
          <input
            type="email"
            placeholder="tu correo electrónico"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <button type="submit" data-cursor="Suscribir">
            {sent ? "✓ Listo" : "Suscribir →"}
          </button>
        </div>
        <div className="newsletter__note">
          {sent ? "Gracias por unirte." : note}
        </div>
      </form>
    </section>
  )
}

export default Newsletter
