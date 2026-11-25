"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import UniversalSearch from "./UniversalSearch"

/**
 * Pie de Filosófica (docs/design/filosofica/shared.jsx, Footer): en el inicio
 * abre con el buscador universal grande, sin textos explicativos. Las columnas
 * y los datos son los del pie de la tienda; los del prototipo no se copian.
 */
const Footer = () => {
  const isHome = usePathname() === "/"

  return (
    <footer className="footer fi fi-footer">
      {isHome && <UniversalSearch mode="trigger" />}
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
