"use client"

import CoverArtwork from "../../components/CoverArtwork"
import { useState } from "react"
import { HttpTypes } from "@medusajs/types"
import { fmtCOP } from "@modules/literaria/lib/util"

const STATUS_MAP: Record<string, string> = {
  pending: "Confirmado",
  processing: "Despachado",
  completed: "Entregado",
  cancelled: "Cancelado",
}

const COVER_COLORS = [
  "#1a1a2e",
  "#2d4a3e",
  "#4a1942",
  "#1b3a4b",
  "#3d2b1f",
  "#2c3e50",
]

interface OrderCardProps {
  order: HttpTypes.StoreOrder
}

export function OrderCard({ order }: OrderCardProps) {
  const [expanded, setExpanded] = useState(false)
  const statusLabel = STATUS_MAP[order.status] ?? order.status
  const items = order.items ?? []

  return (
    <div className="order-card">
      <button
        className="order-card__head"
        onClick={() => setExpanded(!expanded)}
        type="button"
      >
        <div className="order-card__covers">
          {items.slice(0, 3).map((item, i) => (
            <div
              key={item.id}
              className="order-card__mini"
              style={{ background: COVER_COLORS[i % COVER_COLORS.length] }}
            >
              <CoverArtwork book={{ coverUrl: item.thumbnail ?? undefined, title: item.product_title ?? item.title }}>
                <span>{item.product_title ?? item.title}</span>
              </CoverArtwork>
            </div>
          ))}
        </div>
        <span className="order-card__id">#{order.display_id}</span>
        <span className="order-card__status">{statusLabel}</span>
        <span className="order-card__total">{fmtCOP(order.total)}</span>
        <span className="order-card__chev">{expanded ? "↑" : "↓"}</span>
      </button>

      {expanded && (
        <div className="order-card__detail">
          <div className="order-timeline">
            {["Confirmado", "Despachado", "Entregado"].map((step) => (
              <div key={step} className="order-timeline__dot">
                {step}
              </div>
            ))}
          </div>
          <div>
            {items.map((item) => (
              <div key={item.id} className="order-line">
                <span className="order-line__qty">{item.quantity}×</span>
                <span className="order-line__title">
                  {item.product_title ?? item.title}
                </span>
                <span className="order-line__price">
                  {fmtCOP(item.unit_price)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
