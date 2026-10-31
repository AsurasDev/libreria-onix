export const LOCATION_CODE = 'warehouse-co';
export const EUR_TO_COP_RATE = 3_800;

export const catalogFixtures = [
  {
    isbn13: '9797553066508',
    title: 'Atlas de la lluvia quieta',
    subtitle: 'Crónicas de una ciudad que aprende a recordar',
    author: {
      displayName: 'Alma Ríos',
      namesBeforeKey: 'Alma',
      keyNames: 'Ríos',
      biography: 'Novelista colombiana que explora la memoria urbana, los archivos y las geografías afectivas.',
      assetPath: 'authors/alma-rios.jpg'
    },
    publisher: 'Ediciones Brújula',
    publisherAssetPath: 'publishers/ediciones-brujula.svg',
    coverAssetPath: 'covers/atlas-lluvia.jpg',
    sampleAssetPath: 'samples/atlas-lluvia.pdf',
    price: { type: '02', amount: 14.90, currency: 'EUR', territory: 'ES' },
    frontendPriceCop: Math.round(14.90 * EUR_TO_COP_RATE),
    stock: 7,
    genre: 'Ficción',
    collectionSlug: 'ficcion',
    pageCount: 288,
    weight: 410,
    subjects: [
      { code: 'FBA', heading: 'Ficción moderna y contemporánea' },
      { code: 'FQ', heading: 'Mitos y leyendas narrados como ficción' }
    ],
    sourceDescription: 'Una archivista dibuja el mapa de una ciudad cuyos recuerdos reaparecen cada vez que llueve.',
    description: 'Una archivista recorre barrios cambiantes para reconstruir una memoria colectiva borrada por décadas de silencio. Una novela sobre los mapas, la lluvia y las historias que una ciudad decide conservar.'
  },
  {
    isbn13: '9799514106193',
    title: 'El archivo de las mareas',
    subtitle: 'Bitácora de una expedición al borde del tiempo',
    author: {
      displayName: 'Tomás Vélez',
      namesBeforeKey: 'Tomás',
      keyNames: 'Vélez',
      biography: 'Narrador colombiano y antiguo investigador marino; escribe sobre ciencia, océanos y futuros posibles.',
      assetPath: 'authors/tomas-velez.jpg'
    },
    publisher: 'Sello Horizonte',
    publisherAssetPath: 'publishers/sello-horizonte.svg',
    coverAssetPath: 'covers/archivo-mareas.jpg',
    sampleAssetPath: 'samples/archivo-mareas.pdf',
    price: { type: '02', amount: 16.90, currency: 'EUR', territory: 'ES' },
    frontendPriceCop: Math.round(16.90 * EUR_TO_COP_RATE),
    stock: 11,
    genre: 'Ficción',
    collectionSlug: 'ficcion',
    pageCount: 336,
    weight: 475,
    subjects: [
      { code: 'FL', heading: 'Ciencia ficción' },
      { code: 'PDR', heading: 'Impacto social de la ciencia y la tecnología' }
    ],
    sourceDescription: 'Una oceanógrafa encuentra mensajes fechados cien años en el futuro dentro de boyas abandonadas.',
    description: 'Una oceanógrafa descubre que cada marea deposita mensajes enviados desde un futuro posible. La expedición deberá decidir si advertir al presente o proteger una línea temporal que apenas comienza a existir.'
  },
  {
    isbn13: '9794436873628',
    title: 'Herbario de ciudades invisibles',
    subtitle: 'Ensayos sobre naturaleza, arquitectura y memoria',
    author: {
      displayName: 'Vera Cárdenas',
      namesBeforeKey: 'Vera',
      keyNames: 'Cárdenas',
      biography: 'Ensayista y botánica urbana colombiana; investiga las relaciones entre naturaleza, arquitectura y memoria.',
      assetPath: 'authors/vera-cardenas.jpg'
    },
    publisher: 'Taller Editorial del Norte',
    publisherAssetPath: 'publishers/taller-norte.svg',
    coverAssetPath: 'covers/herbario-ciudades.jpg',
    sampleAssetPath: 'samples/herbario-ciudades.pdf',
    price: { type: '02', amount: 13.50, currency: 'EUR', territory: 'ES' },
    frontendPriceCop: Math.round(13.50 * EUR_TO_COP_RATE),
    stock: 5,
    genre: 'Ensayo',
    collectionSlug: 'ensayo',
    pageCount: 224,
    weight: 360,
    subjects: [
      { code: 'WN', heading: 'Naturaleza y mundo natural' },
      { code: 'JBF', heading: 'Cuestiones sociales y éticas' }
    ],
    sourceDescription: 'Doce ensayos observan las plantas espontáneas que sobreviven entre edificios, vías y ruinas.',
    description: 'Doce recorridos leen la ciudad a través de las plantas que crecen en sus grietas. El libro combina crónica, botánica y memoria urbana para revelar los ecosistemas que persisten fuera de los jardines.'
  },
  {
    isbn13: '9794873489222',
    title: 'Manual para conversar con volcanes',
    subtitle: 'Ciencia cotidiana para habitantes de territorios vivos',
    author: {
      displayName: 'Nicolás Salvatierra',
      namesBeforeKey: 'Nicolás',
      keyNames: 'Salvatierra',
      biography: 'Geólogo y divulgador colombiano dedicado a contar la vida de los territorios volcánicos andinos.',
      assetPath: 'authors/nicolas-salvatierra.jpg'
    },
    publisher: 'Casa de la Montaña',
    publisherAssetPath: 'publishers/casa-montana.svg',
    coverAssetPath: 'covers/conversar-volcanes.jpg',
    sampleAssetPath: 'samples/conversar-volcanes.pdf',
    price: { type: '02', amount: 18.90, currency: 'EUR', territory: 'ES' },
    frontendPriceCop: Math.round(18.90 * EUR_TO_COP_RATE),
    stock: 9,
    genre: 'Ensayo',
    collectionSlug: 'ensayo',
    pageCount: 304,
    weight: 520,
    subjects: [
      { code: 'PDZ', heading: 'Divulgación científica' },
      { code: 'WNC', heading: 'Historia natural y vida silvestre' }
    ],
    sourceDescription: 'Un geólogo explica cómo leer las señales de un paisaje volcánico sin perder el asombro.',
    description: 'Un recorrido accesible por la geología de los Andes y por las comunidades que viven junto a sus volcanes. Incluye relatos de campo, ilustraciones conceptuales y herramientas para comprender un territorio en movimiento.'
  },
  {
    isbn13: '9790074582601',
    title: 'Los días que caben en una maleta',
    subtitle: 'Memorias de cinco viajes y un regreso',
    author: {
      displayName: 'Inés Valdivia',
      namesBeforeKey: 'Inés',
      keyNames: 'Valdivia',
      biography: 'Cronista y memorialista colombiana; sus libros recorren migraciones, viajes y maneras de volver a casa.',
      assetPath: 'authors/ines-valdivia.jpg'
    },
    publisher: 'Editorial Pasaje',
    publisherAssetPath: 'publishers/editorial-pasaje.svg',
    coverAssetPath: 'covers/dias-maleta.jpg',
    sampleAssetPath: 'samples/dias-maleta.pdf',
    price: { type: '02', amount: 15.50, currency: 'EUR', territory: 'ES' },
    frontendPriceCop: Math.round(15.50 * EUR_TO_COP_RATE),
    stock: 4,
    genre: 'Crónica',
    collectionSlug: 'cronica',
    pageCount: 256,
    weight: 390,
    subjects: [
      { code: 'DNC', heading: 'Memorias' },
      { code: 'JBS', heading: 'Grupos y comunidades sociales' }
    ],
    sourceDescription: 'Cinco cuadernos de viaje cuentan cómo cambia la idea de hogar cuando siempre se está partiendo.',
    description: 'Cinco viajes y un regreso componen estas memorias sobre migración, amistad y pertenencia. Cada capítulo explora aquello que se pierde, se traduce y finalmente vuelve a nombrarse como hogar.'
  }
];

export const fixedIsbns = catalogFixtures.map((book) => book.isbn13);

export function frontendCatalogContract(assetBaseUrl = 'http://storefront:8000/e2e/catalog/') {
  const base = assetBaseUrl.endsWith('/') ? assetBaseUrl : `${assetBaseUrl}/`;
  return catalogFixtures.map((book) => ({
    isbn13: book.isbn13,
    title: book.title,
    subtitle: book.subtitle,
    description: book.description,
    author: {
      name: book.author.displayName,
      biography: book.author.biography,
      imageUrl: new URL(book.author.assetPath, base).href
    },
    publisher: {
      name: book.publisher,
      logoUrl: new URL(book.publisherAssetPath, base).href
    },
    coverUrl: new URL(book.coverAssetPath, base).href,
    samplePdfUrl: new URL(book.sampleAssetPath, base).href,
    subjects: book.subjects,
    price: book.price,
    frontendPriceCop: book.frontendPriceCop,
    stock: book.stock,
    technical: {
      pageCount: book.pageCount,
      weight: book.weight,
      productForm: 'BA',
      languageCode: 'spa',
      originCountry: 'CO',
      genre: book.genre,
      collectionSlug: book.collectionSlug
    }
  }));
}
