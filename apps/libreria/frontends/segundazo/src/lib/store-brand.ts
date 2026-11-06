export const isSegundazo = String("segundazo-libros") === "segundazo-libros"
export const isFilosofica = String("segundazo-libros") === "filosofica"
export const isSeparateBookstore = isSegundazo || isFilosofica
export const storeName = isSegundazo ? "Segundazo Libros" : isFilosofica ? "Filosófica" : "Literaria"
export const storeDescription = isSegundazo
  ? "Libros de segunda mano, con fotografías de cada ejemplar y su condición real. Envíos a toda Colombia."
  : "Librería online de ficción, ensayo y poesía de distintas épocas y lugares. Envíos a toda Colombia."

export const storeSalesChannelId = process.env.NEXT_PUBLIC_SALES_CHANNEL_ID
