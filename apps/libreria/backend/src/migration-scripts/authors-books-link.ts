import { MedusaContainer } from "@medusajs/framework";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { updateProductsWorkflow } from "@medusajs/medusa/core-flows";

// ============================================================
// Feature 008 — Supplementary: link books to author categories.
//
// Context: authors-categories-migration.ts created the author
// categories but relied on collection.products to find which
// books belong to each author. In production, products have
// collection_id=null (never assigned to collections), so that
// step produced 0 assignments.
//
// This script uses a hardcoded product-handle → author-slug
// mapping (derived from seed-literaria.mjs) to directly assign
// each product to its author category.
//
// Idempotent: skips products already assigned to the category.
// ============================================================

const BOOK_AUTHOR_MAP: Record<string, string> = {
  "pedro-paramo": "juan-rulfo",
  "rayuela": "julio-cortazar",
  "ficciones": "jorge-luis-borges",
  "mandibula": "monica-ojeda",
  "distancia-de-rescate": "samanta-schweblin",
  "temporada-de-huracanes": "fernanda-melchor",
  "poeta-chileno": "alejandro-zambra",
  "los-detectives-salvajes": "roberto-bolano",
  "antologia-poetica-fuertes": "gloria-fuertes",
  "el-laberinto-de-la-soledad": "octavio-paz",
  "los-recuerdos-del-porvenir": "elena-garro",
  "casas-vacias": "brenda-navarro",
  "la-perra": "pilar-quintana",
  "el-ruido-de-las-cosas-al-caer": "juan-gabriel-vasquez",
  "trilogia-de-la-guerra": "agustin-fernandez-mallo",
  "crematorio": "rafael-chirbes",
  "antagonia": "luis-goytisolo",
  "poesia-reunida-pizarnik": "alejandra-pizarnik",
  "cronicas-de-la-india": "martin-caparros",
  "no-derrames-tus-lagrimas": "rafael-chirbes",
};

export default async function authors_books_link({
  container,
}: {
  container: MedusaContainer;
}) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER);
  const query = container.resolve(ContainerRegistrationKeys.QUERY);

  logger.info("[008b] Starting authors-books-link migration...");

  // ─── Fetch all categories ────────────────────────────────────────────────────
  const { data: allCategories } = (await query.graph({
    entity: "product_category",
    fields: ["id", "handle"],
  })) as { data: { id: string; handle: string }[] };

  const categoryByHandle = new Map(allCategories.map((c) => [c.handle, c]));

  // ─── Fetch all products with their current categories ───────────────────────
  const { data: allProducts } = (await query.graph({
    entity: "product",
    fields: ["id", "handle", "categories.id", "categories.handle"],
  })) as {
    data: {
      id: string;
      handle: string;
      categories: { id: string; handle: string }[];
    }[];
  };

  const productByHandle = new Map(allProducts.map((p) => [p.handle, p]));

  let updated = 0;
  let skipped = 0;
  let notFound = 0;

  // ─── Assign each book to its author category ─────────────────────────────────
  for (const [productHandle, authorSlug] of Object.entries(BOOK_AUTHOR_MAP)) {
    const product = productByHandle.get(productHandle);
    if (!product) {
      logger.warn(`[008b] Product not found: ${productHandle} — skipping.`);
      notFound++;
      continue;
    }

    const authorCategory = categoryByHandle.get(authorSlug);
    if (!authorCategory) {
      logger.warn(
        `[008b] Author category not found for slug ${authorSlug} — skipping ${productHandle}.`
      );
      notFound++;
      continue;
    }

    const existingCategoryIds = (product.categories ?? []).map((c) => c.id);

    if (existingCategoryIds.includes(authorCategory.id)) {
      logger.info(
        `[008b] ${productHandle} already linked to ${authorSlug} — skipped.`
      );
      skipped++;
      continue;
    }

    await updateProductsWorkflow(container).run({
      input: {
        products: [
          {
            id: product.id,
            category_ids: [...existingCategoryIds, authorCategory.id],
          },
        ],
      },
    });

    logger.info(`[008b] Linked ${productHandle} → ${authorSlug}.`);
    updated++;
  }

  logger.info(
    `[008b] authors-books-link complete. Updated: ${updated}, already linked (skipped): ${skipped}, not found: ${notFound}.`
  );
}
