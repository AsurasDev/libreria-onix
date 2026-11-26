import { listAllBooks, getAllAuthors, getAllPublishers } from "@modules/literaria/lib/data"

export async function GET() {
  try {
    const [books, authors, publishers] = await Promise.all([
      listAllBooks("co"), getAllAuthors(), getAllPublishers(),
    ])
    return Response.json({
      // origin, importStage and interestAllowed let the ♡ in a result ask the model C question.
      // collection es el tema por el que filtra «Buscar» en el inicio; stock, variantId y
      // allowBackorder deciden si su tarjeta ofrece «+ Añadir» o enlaza a la ficha.
      books: books.map(({id, slug, title, author, publisher, genre, collection, isbn, year, price, color, fg, coverUrl, origin, importStage, interestAllowed, stock, variantId, allowBackorder}) =>
        ({id, slug, title, author, publisher, genre, collection, isbn, year, price, color, fg, coverUrl, origin, importStage, interestAllowed, stock, variantId, allowBackorder})),
      authors: authors.map(({slug, name, country, born, died}) => ({slug, name, country, born, died})),
      publishers: publishers.map(({slug, name, city}) => ({slug, name, city})),
    }, {headers: {"Cache-Control": "private, max-age=30"}})
  } catch {
    return Response.json({error: "No se pudieron cargar las sugerencias"}, {status: 503})
  }
}
