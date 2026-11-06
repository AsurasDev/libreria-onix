import { MedusaContainer } from "@medusajs/framework";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import {
  createProductCategoriesWorkflow,
  updateProductsWorkflow,
} from "@medusajs/medusa/core-flows";

// ============================================================
// Feature 008 — Autores como Categorías.
//
// Idempotente: se puede ejecutar múltiples veces sin crear
// duplicados ni romper asociaciones existentes.
//
// Flujo:
//   1. Crear categoría padre "Autores" si no existe.
//   2. Para cada autor: crear categoría bajo "Autores" si no existe.
//   3. Para cada colección de autor: asignar category_id del autor
//      a cada producto de la colección (preservando categorías previas).
// ============================================================

const AUTHOR_PARENT_HANDLE = "autores";

type AuthorEntry = { slug: string; name: string; country: string; born: number; died?: number; bio: string };

const AUTHORS: AuthorEntry[] = [
  // Clásicos del siglo XX
  { slug: "juan-rulfo", name: "Juan Rulfo", country: "MX", born: 1917, died: 1986, bio: "Novelista y fotógrafo mexicano. Autor de Pedro Páramo, una de las novelas más importantes del siglo XX que revolucionó la narrativa latinoamericana." },
  { slug: "julio-cortazar", name: "Julio Cortázar", country: "AR", born: 1914, died: 1984, bio: "Escritor argentino. Innovador de la narrativa experimental latinoamericana con obras como Rayuela que desafían la estructura tradicional del novela." },
  { slug: "jorge-luis-borges", name: "Jorge Luis Borges", country: "AR", born: 1899, died: 1986, bio: "Escritor argentino. Maestro del cuento y la prosa poética, explorador de lo fantástico y los laberintos del pensamiento humano." },
  { slug: "octavio-paz", name: "Octavio Paz", country: "MX", born: 1914, died: 1998, bio: "Poeta, ensayista y diplomático mexicano. Premio Nobel de Literatura. Intelectual fundamental para entender la modernidad latinoamericana." },
  { slug: "elena-garro", name: "Elena Garro", country: "MX", born: 1916, died: 1998, bio: "Escritora mexicana. Autora de Los recuerdos del porvenir, una novela magistral sobre la Revolución Mexicana con un lenguaje único y deslumbrante." },
  { slug: "gloria-fuertes", name: "Gloria Fuertes", country: "ES", born: 1917, died: 1998, bio: "Poeta española. Poeta de la generación del 50, de gran accesibilidad y fuerza lírica. Renovó la poesía española con una voz genuina y cercana." },
  { slug: "alejandra-pizarnik", name: "Alejandra Pizarnik", country: "AR", born: 1936, died: 1972, bio: "Poeta argentina. Poeta de la soledad y el lenguaje fragmentado. Su obra explora los límites del lenguaje y la identidad." },
  // Contemporáneos españoles
  { slug: "rafael-chirbes", name: "Rafael Chirbes", country: "ES", born: 1949, died: 2015, bio: "Novelista español. Autor de Crematorio y otras obras de gran densidad narrativa que abordan la contemporaneidad española con profundidad." },
  { slug: "luis-goytisolo", name: "Luis Goytisolo", country: "ES", born: 1928, died: 2020, bio: "Novelista español. Autor de Antagonía, una ambiciosa trilogía que es una de las obras más importantes de la narrativa española contemporánea." },
  { slug: "agustin-fernandez-mallo", name: "Agustín Fernández Mallo", country: "ES", born: 1967, bio: "Poeta y novelista español. Innovador de la narrativa contemporánea que mezcla ciencia, tecnología y humanismo de manera única." },
  // Contemporáneos latinoamericanos
  { slug: "monica-ojeda", name: "Mónica Ojeda", country: "EC", born: 1988, bio: "Narradora ecuatoriana radicada en Madrid. Su obra explora el cuerpo, el horror cotidiano y los rituales privados de la adolescencia." },
  { slug: "roberto-bolano", name: "Roberto Bolaño", country: "CL", born: 1953, died: 2003, bio: "Poeta y narrador chileno. Renovó la novela latinoamericana con una mezcla de policiaco, ensayo y diario de juventud." },
  { slug: "fernanda-melchor", name: "Fernanda Melchor", country: "MX", born: 1982, bio: "Veracruzana. Cronista y novelista de la violencia. Su prosa es río continuo, sin párrafos, hecha de testimonio directo." },
  { slug: "alejandro-zambra", name: "Alejandro Zambra", country: "CL", born: 1975, bio: "Poeta de formación que escribe novelas que son a su vez ensayos sobre lo que significa escribir y vivir en la contemporaneidad." },
  { slug: "samanta-schweblin", name: "Samanta Schweblin", country: "AR", born: 1978, bio: "Cuentista argentina. Sus historias breves operan con la lógica del sueño y la tensión del thriller, creando una atmósfera perturbadora." },
  { slug: "pilar-quintana", name: "Pilar Quintana", country: "CO", born: 1972, bio: "Caleña. Novelista del Pacífico colombiano y de las relaciones que la maternidad fractura. Voz única del sur colombiano." },
  { slug: "juan-gabriel-vasquez", name: "Juan Gabriel Vásquez", country: "CO", born: 1973, bio: "Bogotano. Recoge medio siglo de violencia colombiana en novelas de aliento histórico y profunda investigación literaria." },
  { slug: "brenda-navarro", name: "Brenda Navarro", country: "MX", born: 1982, bio: "Mexicana. Escribe sobre cuidados, migración y la economía emocional de las mujeres con una prosa íntima y potente." },
  { slug: "martin-caparros", name: "Martín Caparrós", country: "AR", born: 1957, bio: "Escritor argentino. Cronista y novelista de viajes e historias contemporáneas. Viajero que escribe, escritor que viaja." },
];

export default async function authors_categories_migration({
  container,
}: {
  container: MedusaContainer;
}) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER);
  const query = container.resolve(ContainerRegistrationKeys.QUERY);

  logger.info("[008] Starting authors-categories migration...");

  // ─── Step 1: Fetch all existing categories ──────────────────────────────────
  const { data: existingCategories } = await query.graph({
    entity: "product_category",
    fields: ["id", "handle"],
  }) as { data: { id: string; handle: string }[] };

  const categoryByHandle = new Map(
    existingCategories.map((c) => [c.handle, c])
  );

  // ─── Step 2: Create parent category "Autores" ────────────────────────────────
  let parentId: string;
  const existingParent = categoryByHandle.get(AUTHOR_PARENT_HANDLE);

  if (!existingParent) {
    const { result } = await createProductCategoriesWorkflow(container).run({
      input: {
        product_categories: [
          { name: "Autores", handle: AUTHOR_PARENT_HANDLE, is_active: true },
        ],
      },
    });
    parentId = result[0].id;
    logger.info("[008] Created parent category 'Autores'.");
  } else {
    parentId = existingParent.id;
    logger.info("[008] Parent category 'Autores' already exists; reusing.");
  }

  // ─── Step 3: Create author categories (idempotent) ──────────────────────────
  const authorsToCreate = AUTHORS.filter(
    (a) => !categoryByHandle.has(a.slug)
  );

  if (authorsToCreate.length > 0) {
    await createProductCategoriesWorkflow(container).run({
      input: {
        product_categories: authorsToCreate.map((a) => ({
          name: a.name,
          handle: a.slug,
          parent_category_id: parentId,
          is_active: true,
          metadata: {
            country: a.country,
            born: a.born,
            ...(a.died !== undefined ? { died: a.died } : {}),
            bio: a.bio,
          },
        })),
      },
    });
    logger.info(`[008] Created ${authorsToCreate.length} author categories.`);
  } else {
    logger.info("[008] All author categories already exist; skipped creation.");
  }

  // Refresh category map after creation
  const { data: updatedCategories } = await query.graph({
    entity: "product_category",
    fields: ["id", "handle"],
  }) as { data: { id: string; handle: string }[] };

  const updatedCategoryByHandle = new Map(
    updatedCategories.map((c) => [c.handle, c])
  );

  // ─── Step 4: Fetch collections and their products ────────────────────────────
  const { data: collections } = await query.graph({
    entity: "product_collection",
    fields: ["id", "handle", "products.id", "products.categories.id"],
  }) as {
    data: {
      id: string;
      handle: string;
      products: { id: string; categories: { id: string }[] }[];
    }[];
  };

  const authorHandles = new Set(AUTHORS.map((a) => a.slug));
  let productsUpdated = 0;
  let productsSkipped = 0;

  // ─── Step 5: Reassign products to author categories ──────────────────────────
  for (const collection of collections) {
    if (!authorHandles.has(collection.handle)) continue;

    const authorCategory = updatedCategoryByHandle.get(collection.handle);
    if (!authorCategory) {
      logger.warn(`[008] No category found for author slug ${collection.handle}; skipping.`);
      continue;
    }

    const products = collection.products ?? [];
    for (const product of products) {
      const existingCategoryIds = (product.categories ?? []).map((c) => c.id);

      if (existingCategoryIds.includes(authorCategory.id)) {
        productsSkipped++;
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
      productsUpdated++;
    }
  }

  logger.info(
    `[008] Migration complete. Products updated: ${productsUpdated}, already migrated (skipped): ${productsSkipped}.`
  );
}
