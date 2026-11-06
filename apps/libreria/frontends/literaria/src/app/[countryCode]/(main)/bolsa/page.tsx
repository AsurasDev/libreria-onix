import { lineDelivery } from "@modules/literaria/lib/line-delivery"
import { storeName } from "@lib/store-brand"
import { cartBookPath } from "@modules/literaria/lib/book-url"
import CoverArtwork from "@modules/literaria/components/CoverArtwork"
import { Metadata } from "next"
import Link from "next/link"
import { retrieveCart } from "@lib/data/cart"
import {
  BagItemQty,
  BagItemRemove,
} from "@modules/literaria/components/BagItemControls"
import { fmtCOP, padNum } from "@modules/literaria/lib/util"

export const metadata: Metadata = {
  title: "Bolsa",
  description: `Tu bolsa en ${storeName}.`,
}

type Props = {
  params: Promise<{ countryCode: string }>
}

const COVER_PALETTE = [
  { bg: "#E0563A", fg: "#0F0F10" },
  { bg: "#D9C58A", fg: "#0F0F10" },
  { bg: "#A9B8A0", fg: "#0F0F10" },
  { bg: "#3F5A4A", fg: "#F5F1E8" },
  { bg: "#7A5C3E", fg: "#F5F1E8" },
  { bg: "#1C1815", fg: "#F5F1E8" },
]

const hashColor = (s: string) => {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0
  return COVER_PALETTE[Math.abs(h) % COVER_PALETTE.length]
}

export default async function BolsaPage(props: Props) {
  const { countryCode: _countryCode } = await props.params
  const cart = await retrieveCart().catch(() => null)

  const items = cart?.items ?? []
  const itemCount = items.reduce((s, i) => s + (i.quantity ?? 0), 0)
  const subtotal = items.reduce(
    (s, i) => s + (i.unit_price ?? 0) * (i.quantity ?? 0),
    0
  )

  if (items.length === 0) {
    return (
      <div className="page-bolsa">
        <section className="bag" style={{ gridTemplateColumns: "1fr" }}>
          <div className="bag__main">
            <div className="bag__title-row">
              <h1>
                Tu <em>bolsa</em>
              </h1>
            </div>
            <div className="bag__empty">
              <p>
                Tu bolsa está vacía. <br />
                Pero esto se arregla rápido.
              </p>
              <Link
                href={`/coleccion/todos`}
                className="cta"
              >
                Ver el catálogo →
              </Link>
            </div>
          </div>
        </section>
      </div>
    )
  }

  return (
    <div className="page-bolsa">
      <section className="bag">
        <div className="bag__main">
          <div className="bag__title-row">
            <h1>
              Tu <em>bolsa</em>
            </h1>
            <div className="bag__count">
              {itemCount} {itemCount === 1 ? "libro" : "libros"} ·{" "}
              {fmtCOP(subtotal)}
            </div>
          </div>

          <div className="bag__items">
            {items.map((item, idx) => {
              const palette = hashColor(item.product_id ?? item.id)
              const lineTotal =
                (item.unit_price ?? 0) * (item.quantity ?? 0)
              const href = item.product_handle
                ? cartBookPath(item)
                : `/coleccion/todos`
              return (
                <div className="bag-item" key={item.id}>
                  <Link
                    href={href}
                    className="bag-item__cover"
                    style={{
                      background: palette.bg,
                      color: palette.fg,
                    }}
                    data-cursor="Ver libro"
                  >
                    <CoverArtwork book={{ coverUrl: item.thumbnail ?? undefined, title: item.product_title || item.title }}>
                    <div className="bag-item__cover-foot">{storeName}</div>
                    <div>{item.product_title || item.title}</div>
                    <div
                      className="bag-item__cover-foot"
                      style={{ textAlign: "right" }}
                    >
                      № {padNum(idx + 1)}
                    </div>
                    </CoverArtwork>
                  </Link>
                  <div className="bag-item__body">
                    <Link href={href}>{item.product_title || item.title}</Link>
                    <span>
                      {item.variant_title
                        ? `${item.variant_title}`
                        : "Variante única"}
                    </span>
                    <p>{lineDelivery(item, cart?.shipping_address?.city)}</p>
                    <BagItemRemove lineId={item.id} />
                  </div>
                  <BagItemQty lineId={item.id} quantity={item.quantity ?? 1} />
                  <div className="bag-item__price">{fmtCOP(lineTotal)}</div>
                </div>
              )
            })}
          </div>
        </div>

        <aside className="summary">
          <h3>Resumen</h3>
          <div className="summary__row">
            <span>
              {itemCount} {itemCount === 1 ? "libro" : "libros"}
            </span>
            <span>{fmtCOP(subtotal)}</span>
          </div>
          <div className="summary__row">
            <span>Envío</span>
            <span>se calcula al pagar</span>
          </div>
          <div className="summary__row">
            <span>IVA (libros 0%)</span>
            <span>{fmtCOP(0)}</span>
          </div>
          <div className="summary__row total">
            <span>Subtotal</span>
            <span>{fmtCOP(subtotal)}</span>
          </div>
          <Link
            href={`/checkout?step=address`}
            className="summary__pay"
            data-cursor="Continuar"
          >
            <span>Continuar al pago</span>
            <span>→</span>
          </Link>
          <div className="summary__trust">
            <span>Compra segura — pagos por Medusa</span>
            <span>Devoluciones por 15 días</span>
            <span>Atención por WhatsApp y correo</span>
          </div>
        </aside>
      </section>
    </div>
  )
}
