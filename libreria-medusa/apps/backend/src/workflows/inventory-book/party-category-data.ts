import { DirectusParty, DirectusPublisher } from "./types"

export function partySlug(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
}

export function authorCategoryData(
  author: DirectusParty,
  parentId: string,
  previous: Record<string, unknown> = {}
) {
  return {
    name: author.name,
    handle: partySlug(author.name) || `autor-${author.id}`,
    parent_category_id: parentId,
    is_active: true,
    metadata: {
      ...previous,
      directus_id: author.id,
      entity_type: "author",
      bio: author.biography,
      image: author.image?.url,
      asset_source: author.image?.source,
    },
  }
}

export function publisherCategoryData(
  publisher: DirectusPublisher,
  parentId: string,
  previous: Record<string, unknown> = {}
) {
  return {
    name: publisher.name,
    handle: partySlug(publisher.name) || `editorial-${publisher.id}`,
    parent_category_id: parentId,
    is_active: true,
    metadata: {
      ...previous,
      directus_id: publisher.id,
      entity_type: "publisher",
      logo: publisher.logo?.url,
      asset_source: publisher.logo?.source,
    },
  }
}

