import { isSegundazo, isFilosofica, storeName, storeDescription } from "@lib/store-brand"
import { getSiteURL } from "@lib/util/env"
import { Metadata } from "next"
import Script from "next/script"
import {
  Bricolage_Grotesque,
  Newsreader,
  JetBrains_Mono,
} from "next/font/google"
import "styles/globals.css"

// The design loads the optical-size axis (opsz 12..96 / 6..72) from Google
// Fonts. Without `axes`, next/font only fetches wght and the browser cannot
// apply optical sizing, so large titles render ~13% wider than the original.
const bricolage = Bricolage_Grotesque({
  subsets: ["latin"],
  axes: ["opsz"],
  variable: "--font-bricolage",
  display: "swap",
})
const newsreader = Newsreader({
  subsets: ["latin"],
  axes: ["opsz"],
  style: ["normal", "italic"],
  variable: "--font-newsreader",
  display: "swap",
})
const jetbrains = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains",
  display: "swap",
})

export const metadata: Metadata = {
  metadataBase: new URL(getSiteURL()),
  title: {
    default: `${storeName} — Librería · Bogotá`,
    template: `%s · ${storeName}`,
  },
  description:
    storeDescription,
}

export default function RootLayout(props: { children: React.ReactNode }) {
  return (
    <html
      lang="es"
      data-mode="dark"
      data-bookstore={isSegundazo ? "segundazo-libros" : isFilosofica ? "filosofica" : "literaria"}
      className={`${bricolage.variable} ${newsreader.variable} ${jetbrains.variable}`}
    >
      <body>
        {process.env.STORE_TELEMETRY_ENABLED === "true" && (
          <Script src="/api/telemetry/client.js" strategy="afterInteractive" />
        )}
        <main className="relative">{props.children}</main>
      </body>
    </html>
  )
}
