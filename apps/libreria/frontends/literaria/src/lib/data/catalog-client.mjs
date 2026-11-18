// Shared by the server action and its consumer contract tests.
export function fetchCatalogBatch(client, { regionId, offset, query, fields, headers }) {
  return client.fetch('/store/products', {
    method: 'GET',
    query: {
      limit: 100,
      offset,
      region_id: regionId,
      order: 'created_at',
      ...query,
      fields,
    },
    headers,
    cache: headers.authorization ? 'no-store' : 'force-cache',
    ...(headers.authorization ? {} : { next: { revalidate: 30, tags: ['public-catalog'] } }),
  })
}
