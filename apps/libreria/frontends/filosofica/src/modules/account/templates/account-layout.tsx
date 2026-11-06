"use client"

import Link from "next/link"
import { useParams, usePathname } from "next/navigation"
import { signout } from "@lib/data/customer"
import { HttpTypes } from "@medusajs/types"
import { INTEREST_ENABLED } from "@lib/wishlist-config"
import { useWishlist } from "@modules/literaria/lib/wishlist-store"

interface AccountLayoutProps {
  customer: HttpTypes.StoreCustomer | null
  children: React.ReactNode
}

const NAV_ITEMS = [
  { num: "01", label: "Resumen", path: "/account" },
  { num: "02", label: "Pedidos", path: "/account/orders" },
  { num: "03", label: "Direcciones", path: "/account/addresses" },
  { num: "04", label: "Perfil", path: "/account/profile" },
  { num: "05", label: "Guardados", path: "/account/saved", list: "saved" as const },
  ...(INTEREST_ENABLED
    ? [{ num: "06", label: "Quiero que lo traigan", path: "/account/import-interest", list: "interest" as const }]
    : []),
]

const AccountLayout = ({ customer, children }: AccountLayoutProps) => {
  const pathname = usePathname()
  const { countryCode } = useParams() as { countryCode: string }
  const { state } = useWishlist()
  const listCount = { saved: state.saved.size, interest: state.interest.size }

  const handleLogout = async () => {
    await signout(countryCode)
  }

  if (!customer) {
    return <div className="page-cuenta">{children}</div>
  }

  return (
    <div className="page-cuenta" data-testid="account-page">
      <div className="account">
        <div className="account__head">
          <h1 className="account__title">
            Hola, <em>{customer.first_name}</em>.
          </h1>
          <button
            className="account__logout"
            onClick={handleLogout}
            data-testid="logout-button"
          >
            Cerrar sesión
          </button>
        </div>
        <div className="account__layout">
          <nav className="account__nav">
            {NAV_ITEMS.map((item) => {
              const href = `${item.path}`
              const isActive = pathname === href
              return (
                <Link
                  key={item.path}
                  href={href}
                  className={isActive ? "is-active" : ""}
                >
                  <span className="account__nav-num">{item.num}</span>
                  <span>{item.label}</span>
                  {"list" in item && item.list && (
                    <span className="account__nav-count">{listCount[item.list]}</span>
                  )}
                  <span className="account__nav-arrow">→</span>
                </Link>
              )
            })}
          </nav>
          <div className="account__panel">{children}</div>
        </div>
      </div>
    </div>
  )
}

export default AccountLayout
