/**
 * Productos presentes en Akeneo cuyo identificador ya no existe en Directus.
 * La función es pura para que la política de detección pueda probarse sin tocar
 * ninguno de los dos servicios.
 */
export function findAkeneoOrphans(products, directusIsbns) {
  const source = new Set([...directusIsbns].map(String));
  return products
    .filter((product) => product?.identifier && !source.has(String(product.identifier)))
    .map((product) => ({
      identifier: String(product.identifier),
      family: product.family ?? null,
      enabled: Boolean(product.enabled)
    }))
    .sort((left, right) => left.identifier.localeCompare(right.identifier));
}
