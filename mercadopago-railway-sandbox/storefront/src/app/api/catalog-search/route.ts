import { listAllBooks, getAllAuthors, getAllPublishers } from "@modules/literaria/lib/data"

export async function GET() {
  try {
    const [books, authors, publishers] = await Promise.all([
      listAllBooks("co"), getAllAuthors(), getAllPublishers(),
    ])
    return Response.json({
      books: books.map(({id, slug, title, author, publisher, genre, isbn, year, price, color, fg, coverUrl}) =>
        ({id, slug, title, author, publisher, genre, isbn, year, price, color, fg, coverUrl})),
      authors: authors.map(({slug, name, country, born, died}) => ({slug, name, country, born, died})),
      publishers: publishers.map(({slug, name, city}) => ({slug, name, city})),
    }, {headers: {"Cache-Control": "private, max-age=30"}})
  } catch {
    return Response.json({error: "No se pudieron cargar las sugerencias"}, {status: 503})
  }
}
