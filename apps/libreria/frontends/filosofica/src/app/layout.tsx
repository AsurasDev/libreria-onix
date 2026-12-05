import { isSegundazo, isFilosofica, storeName, storeDescription } from "@lib/store-brand"
import { getSiteURL } from "@lib/util/env"
import { Metadata } from "next"
import Script from "next/script"
import {
  Bricolage_Grotesque,
  Newsreader,
  JetBrains_Mono,
  DM_Serif_Display,
  Source_Serif_4,
  IBM_Plex_Mono,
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

// Filosófica's own type system (docs/design/filosofica/vrin.css). The tokens in
// styles/filosofica.css read these variables inside .fi.
const dmSerif = DM_Serif_Display({
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  variable: "--font-dm-serif",
  display: "swap",
})
const sourceSerif = Source_Serif_4({
  subsets: ["latin"],
  axes: ["opsz"],
  style: ["normal", "italic"],
  variable: "--font-source-serif",
  display: "swap",
})
const plexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-plex-mono",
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
      className={`${bricolage.variable} ${newsreader.variable} ${jetbrains.variable} ${dmSerif.variable} ${sourceSerif.variable} ${plexMono.variable}`}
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
