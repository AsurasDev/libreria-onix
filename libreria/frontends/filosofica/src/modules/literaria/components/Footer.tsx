"use client"

import Link from "next/link"
import { useParams, usePathname } from "next/navigation"
import FooterSearch from "./FooterSearch"

const Footer = () => {
  const { countryCode } = useParams<{ countryCode: string }>()
  const cc = countryCode || "co"
  const pathname = usePathname()
  const isHome = pathname === `/` || pathname === `/`

  return (
    <footer className="footer">
      {isHome && <FooterSearch trigger />}
      <div className="footer__cols footer__cols--compact">
        <div className="footer__col">
          <h4>Tienda</h4>
          <ul>
            <li><Link href={`/coleccion/todos`}>Catálogo</Link></li>
            <li><Link href={`/#colecciones`}>Colecciones</Link></li>
            <li><Link href={`/autor`}>Autores</Link></li>
            <li><Link href={`/editorial`}>Editoriales</Link></li>
            <li><Link href={`/bolsa`}>Bolsa</Link></li>
          </ul>
        </div>
        <div className="footer__col">
          <h4>Oficinas</h4>
          <ul>
            <li>Calle 130C # 59D 75 Torre 2 Apto 208</li>
            <li>Bogotá, Colombia</li>
            <li>Atención con cita previa</li>
            <li>Librería exclusivamente online</li>
          </ul>
        </div>
      </div>
      <div className="footer__bottom">
        <span>© Leviathan SAS · 2018—2026</span>
        <span>Tienda potenciada por Medusa · Pagos por PSE, Nequi y tarjeta</span>
      </div>
    </footer>
  )
}

export default Footer
