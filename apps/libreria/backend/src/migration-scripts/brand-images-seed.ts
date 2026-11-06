import { MedusaContainer } from "@medusajs/framework";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import {
  createProductCategoriesWorkflow,
  updateCollectionsWorkflow,
} from "@medusajs/medusa/core-flows";

// ============================================================
// Feature 004 — Brand images (publisher logos + author photos).
//
// Idempotent data migration script. Runs once as part of `medusa db:migrate`
// (tracked in script_migrations). Safe to re-run: it only creates/updates what
// is missing. Images are URLs in metadata (no file upload). The picsum URLs are
// PROVISIONAL examples — replace them with real logos/photos from the admin.
// ============================================================

const PUBLISHERS = [
  { slug: "anagrama", name: "Anagrama", city: "Barcelona, ES", since: 1969, type: "Independiente · Narrativa y ensayo", blurb: "Catálogo de ensayo y narrativa internacional con vocación de permanencia.", logo: "https://picsum.photos/seed/anagrama/240/240" },
  { slug: "sexto-piso", name: "Sexto Piso", city: "Ciudad de México, MX", since: 2002, type: "Independiente · Ensayo e ilustrados", blurb: "Independiente, transatlántica, con un catálogo que cruza ensayo, ficción e ilustrados.", logo: "https://picsum.photos/seed/sexto-piso/240/240" },
  { slug: "paginas-espuma", name: "Páginas de Espuma", city: "Madrid, ES", since: 1999, type: "Independiente · Especializada en cuento", blurb: "Especializada en cuento. Defiende la forma breve como territorio mayor.", logo: "https://picsum.photos/seed/paginas-espuma/240/240" },
  { slug: "random-house", name: "Random House", city: "Barcelona, ES", since: 1998, type: "Gran grupo · Narrativa contemporánea", blurb: "Sello generalista de literatura contemporánea en castellano." },
  { slug: "alfaguara", name: "Alfaguara", city: "Madrid, ES", since: 1964, type: "Gran grupo · Casa histórica", blurb: "Una de las casas históricas de la literatura en español." },
  { slug: "perifrica", name: "Periférica", city: "Cáceres, ES", since: 2006, type: "Independiente · Rescates y periferia", blurb: "Pequeña, obstinada, con una mirada periférica al canon literario." },
];

// author collection handle -> photo URL (provisional)
const AUTHOR_IMAGES: Record<string, string> = {
  "monica-ojeda": "https://picsum.photos/seed/monica-ojeda/400/400",
  "roberto-bolano": "https://picsum.photos/seed/roberto-bolano/400/400",
  "fernanda-melchor": "https://picsum.photos/seed/fernanda-melchor/400/400",
};

type HandleRecord = { id: string; handle: string };
type AuthorCollection = HandleRecord & { metadata?: Record<string, unknown> | null };

export default async function brand_images_seed({
  container,
}: {
  container: MedusaContainer;
}) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER);
  const query = container.resolve(ContainerRegistrationKeys.QUERY);

  logger.info("Seeding brand images (publisher categories + author photos)...");

  // --- Publisher categories under a parent "Editoriales" ---
  const { data: existingCategories } = await query.graph({
    entity: "product_category",
    fields: ["id", "handle"],
  });

  let parent: { id: string } | undefined = (existingCategories as HandleRecord[]).find(
    (c) => c.handle === "editoriales"
  );
  if (!parent) {
    const { result } = await createProductCategoriesWorkflow(container).run({
      input: {
        product_categories: [
          { name: "Editoriales", handle: "editoriales", is_active: true },
        ],
      },
    });
    parent = result[0];
    logger.info("Created parent category 'Editoriales'.");
  } else {
    logger.info("Parent category 'Editoriales' already exists; reusing.");
  }

  const toCreate = PUBLISHERS.filter(
    (p) => !(existingCategories as HandleRecord[]).some((c) => c.handle === p.slug)
  );
  if (toCreate.length > 0) {
    await createProductCategoriesWorkflow(container).run({
      input: {
        product_categories: toCreate.map((p) => ({
          name: p.name,
          handle: p.slug,
          parent_category_id: parent!.id,
          is_active: true,
          metadata: {
            slug: p.slug,
            city: p.city,
            since: p.since,
            type: p.type,
            blurb: p.blurb,
            ...(p.logo ? { logo: p.logo } : {}),
          },
        })),
      },
    });
    logger.info(`Created ${toCreate.length} publisher categories.`);
  } else {
    logger.info("All publisher categories already exist; skipped creation.");
  }

  // --- Author photos: set metadata.image on existing author collections ---
  const { data: collections } = await query.graph({
    entity: "product_collection",
    fields: ["id", "handle", "metadata"],
  });
  const byHandle = new Map<string, AuthorCollection>(
    (collections as AuthorCollection[]).map((c) => [c.handle, c])
  );

  let updated = 0;
  for (const [handle, image] of Object.entries(AUTHOR_IMAGES)) {
    const col = byHandle.get(handle);
    if (!col) {
      logger.warn(`Author collection ${handle} not found; skipping.`);
      continue;
    }
    await updateCollectionsWorkflow(container).run({
      input: {
        selector: { id: col.id },
        update: { metadata: { ...(col.metadata || {}), image } },
      },
    });
    updated++;
  }
  logger.info(`Set photo on ${updated} author collections.`);

  logger.info("Brand images seed complete.");
}
