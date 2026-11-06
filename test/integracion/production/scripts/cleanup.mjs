import {
  akeneoProduct,
  deleteAkeneoProduct,
  deleteDirectusBooks,
  deleteDirectusFiles,
  deleteDirectusFixtures,
  deleteMedusaInventory,
  deleteMedusaProducts,
  directusCount,
  directusFilesRemaining,
  findDirectusFixtureIds,
  medusaCount,
  medusaInventory,
  medusaProducts,
  minioObjectExists,
  readJson,
  writeJson
} from '../lib/runtime.mjs';

const input = process.argv[2] ?? process.env.MANIFEST_PATH;
if (!input) throw new Error('Indica la ruta del manifest.json que se va a limpiar.');

const path = new URL(`file://${input.startsWith('/') ? '' : `${process.cwd()}/`}${input}`);
const manifest = await readJson(path);
const isbns = manifest.books.map((book) => book.isbn13);
const manifestFileIds = manifest.books.flatMap((book) => (
  Object.values(book.directus?.assets ?? {}).map((asset) => asset.fileId).filter(Boolean)
));
const discoveredDirectus = await findDirectusFixtureIds(manifest.books);
const fileIds = [...new Set([...manifestFileIds, ...discoveredDirectus.fileIds])];
const inventoryItemIds = manifest.books
  .map((book) => book.medusaInventory?.itemId)
  .filter(Boolean);
const objectKeys = manifest.books.flatMap((book) => (
  Object.values(book.directus?.assets ?? {}).map((asset) => asset.objectKey).filter(Boolean)
));

const productsBefore = await medusaProducts(isbns);
const inventoryBefore = await medusaInventory(isbns);
const medusaProductStatuses = await deleteMedusaProducts(
  productsBefore.map((product) => product.productId).filter(Boolean)
);
const inventoryStatuses = await deleteMedusaInventory([
  ...new Set([
    ...inventoryItemIds,
    ...inventoryBefore.map((item) => item.id).filter(Boolean)
  ])
]);

const akeneoStatuses = {};
for (const isbn of isbns) akeneoStatuses[isbn] = await deleteAkeneoProduct(isbn);

const directusDeleted = await deleteDirectusBooks(isbns);
const directusFixturesDeleted = await deleteDirectusFixtures({
  contributorIds: [...new Set([
    ...manifest.books.map((book) => book.directus?.contributorId).filter(Boolean),
    ...discoveredDirectus.contributorIds
  ])],
  organizationIds: [...new Set([
    ...manifest.books.map((book) => book.directus?.publisherId).filter(Boolean),
    ...discoveredDirectus.organizationIds
  ])]
});
const directusFileStatuses = await deleteDirectusFiles(fileIds);

const remainingAkeneo = [];
for (const isbn of isbns) if (await akeneoProduct(isbn)) remainingAkeneo.push(isbn);
const remainingDirectus = await directusCount(isbns);
const remainingFiles = await directusFilesRemaining(fileIds);
let remainingMinio = [];
for (let attempt = 0; attempt < 10; attempt += 1) {
  remainingMinio = [];
  for (const objectKey of objectKeys) {
    if (await minioObjectExists(objectKey)) remainingMinio.push(objectKey);
  }
  if (!remainingMinio.length) break;
  await new Promise((resolve) => setTimeout(resolve, 1_000));
}
const remainingInventory = await medusaInventory(isbns);

manifest.cleanup = {
  completedAt: new Date().toISOString(),
  productsBefore: productsBefore.length,
  inventoryBefore: inventoryBefore.length,
  medusaProductStatuses,
  inventoryStatuses,
  akeneoStatuses,
  directusDeleted,
  directusFixturesDeleted,
  directusFileStatuses,
  remainingAkeneo,
  remainingDirectus,
  remainingFiles,
  remainingMinio,
  remainingInventory: remainingInventory.map((item) => item.sku),
  remainingMedusa: await medusaCount(isbns)
};
await writeJson(path, manifest);

if (
  remainingAkeneo.length
  || remainingDirectus
  || remainingFiles.length
  || remainingMinio.length
  || remainingInventory.length
  || manifest.cleanup.remainingMedusa
) {
  throw new Error(`Limpieza incompleta: ${JSON.stringify(manifest.cleanup)}`);
}
process.stdout.write(`${JSON.stringify(manifest.cleanup, null, 2)}\n`);
