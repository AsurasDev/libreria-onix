/**
 * Catálogo canónico compartido por bootstrap y pruebas de integración.
 * Los ISBN no cambian entre ejecuciones: el inventario de Medusa usa el ISBN
 * como SKU y debe poder correlacionarlo de forma determinista.
 */
export const canonicalBooks = [
  {
    isbn13: '9797553066508', title: 'Atlas de la lluvia quieta',
    subtitle: 'Crónicas de una ciudad que aprende a recordar',
    author: 'Alma Ríos', publisher: 'Ediciones Brújula', subjects: ['FBA', 'FQ'],
    description: 'Una archivista recorre barrios cambiantes para reconstruir una memoria colectiva borrada por décadas de silencio.',
    pageCount: 288, weight: 410, pvpSpain: 14.90
  },
  {
    isbn13: '9799514106193', title: 'El archivo de las mareas',
    subtitle: 'Bitácora de una expedición al borde del tiempo',
    author: 'Tomás Vélez', publisher: 'Sello Horizonte', subjects: ['FL', 'PDR'],
    description: 'Una oceanógrafa descubre que cada marea deposita mensajes enviados desde un futuro posible.',
    pageCount: 336, weight: 475, pvpSpain: 16.90
  },
  {
    isbn13: '9794436873628', title: 'Herbario de ciudades invisibles',
    subtitle: 'Ensayos sobre naturaleza, arquitectura y memoria',
    author: 'Vera Cárdenas', publisher: 'Taller Editorial del Norte', subjects: ['WN', 'JBF'],
    description: 'Doce recorridos leen la ciudad a través de las plantas que crecen en sus grietas.',
    pageCount: 224, weight: 360, pvpSpain: 13.50
  },
  {
    isbn13: '9794873489222', title: 'Manual para conversar con volcanes',
    subtitle: 'Ciencia cotidiana para habitantes de territorios vivos',
    author: 'Nicolás Salvatierra', publisher: 'Casa de la Montaña', subjects: ['PDZ', 'WNC'],
    description: 'Un recorrido accesible por la geología de los Andes y por las comunidades que viven junto a sus volcanes.',
    pageCount: 304, weight: 520, pvpSpain: 18.90
  },
  {
    isbn13: '9790074582601', title: 'Los días que caben en una maleta',
    subtitle: 'Memorias de cinco viajes y un regreso',
    author: 'Inés Valdivia', publisher: 'Editorial Pasaje', subjects: ['DNC', 'JBS'],
    description: 'Cinco viajes y un regreso componen estas memorias sobre migración, amistad y pertenencia.',
    pageCount: 256, weight: 390, pvpSpain: 15.50
  }
].map((book, index) => ({
  ...book,
  identityKey: `LIBRERIA-ONIX-${String(index + 1).padStart(2, '0')}`,
  recordReference: `LIBRERIA-ONIX-${String(index + 1).padStart(2, '0')}`,
  price: {
    amount: book.pvpSpain,
    currency: 'EUR',
    type: '02',
    territoryType: 'country',
    territoryCode: 'ES'
  }
}));

export const canonicalIsbns = canonicalBooks.map((book) => book.isbn13);

export const coverResourceForFile = ({ bookId, fileId, assetUrl, title }) => ({
  book_id: bookId,
  file_id: fileId,
  content_type: '01',
  resource_mode: '03',
  content_audience: '00',
  caption: `Portada de ${title}`,
  resource_format: '02',
  file_format: 'D502',
  resource_url: assetUrl
});
