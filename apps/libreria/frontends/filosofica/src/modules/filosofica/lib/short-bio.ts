/** Longest lead the author page shows before «Leer biografía completa». */
export const SHORT_BIO_CHARS = 280

/**
 * Splits a biography into the short lead the design shows under the name and
 * the rest. The cut falls at the end of a sentence; a bio without a sentence
 * break inside the limit is left whole.
 */
export function splitBio(bio: string, max = SHORT_BIO_CHARS): { lead: string; rest: string } {
  const text = bio.trim()
  if (text.length <= max) return { lead: text, rest: "" }
  const head = text.slice(0, max + 1)
  const end = /[.!?…](?=\s)/g
  let cut = -1
  for (let m = end.exec(head); m; m = end.exec(head)) cut = m.index + 1
  if (cut <= 0) return { lead: text, rest: "" }
  return { lead: text.slice(0, cut).trim(), rest: text.slice(cut).trim() }
}
