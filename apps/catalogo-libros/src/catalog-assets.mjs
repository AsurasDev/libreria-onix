const marker = 'LIBRERIA-ONIX';

const xml = (value) => String(value)
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;');

const initials = (name) => name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase();

const svg = ({ width, height, body }) => Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${body}</svg>`,
  'utf8'
);

const coverSvg = (book) => svg({
  width: 800,
  height: 1200,
  body: `<rect width="800" height="1200" fill="#152a38"/><circle cx="650" cy="170" r="210" fill="#dd9f67" opacity=".85"/><path d="M0 860 Q300 700 800 900 V1200 H0Z" fill="#f0e5d3"/><text x="64" y="170" fill="#fff" font-family="serif" font-size="62">${xml(book.title)}</text><text x="64" y="250" fill="#dbe7ed" font-family="sans-serif" font-size="28">${xml(book.subtitle)}</text><text x="64" y="1080" fill="#152a38" font-family="sans-serif" font-size="32">${xml(book.author)}</text>`
});

const authorSvg = (book) => svg({
  width: 600,
  height: 600,
  body: `<rect width="600" height="600" fill="#e7d8c6"/><circle cx="300" cy="245" r="150" fill="#8e5f4c"/><path d="M80 600 Q120 390 300 390 Q480 390 520 600" fill="#284b63"/><text x="300" y="285" text-anchor="middle" fill="#fff" font-family="sans-serif" font-size="88" font-weight="700">${xml(initials(book.author))}</text>`
});

const publisherSvg = (book) => svg({
  width: 800,
  height: 300,
  body: `<rect width="800" height="300" rx="28" fill="#f8f5ef"/><path d="M95 70 h120 v160 h-120 z M125 100 h60 v100 h-60 z" fill="#b35d3b"/><text x="260" y="175" fill="#183344" font-family="serif" font-size="46">${xml(book.publisher)}</text>`
});

const samplePdf = (book) => {
  const safeTitle = book.title.normalize('NFD').replace(/[^\x20-\x7E]/g, '');
  const stream = `BT /F1 20 Tf 72 740 Td (${safeTitle.replace(/[()\\]/g, '\\$&')}) Tj 0 -36 Td /F1 12 Tf (Muestra de contenido ${book.isbn13}) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
  ];
  let output = '%PDF-1.4\n';
  const offsets = [0];
  for (let index = 0; index < objects.length; index += 1) {
    offsets.push(Buffer.byteLength(output));
    output += `${index + 1} 0 obj\n${objects[index]}\nendobj\n`;
  }
  const xref = Buffer.byteLength(output);
  output += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  output += offsets.slice(1).map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('');
  output += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(output, 'ascii');
};

const definitionOf = (book) => [
  { key: 'cover', suffix: 'portada.svg', type: 'image/svg+xml', data: coverSvg(book) },
  { key: 'author', suffix: 'autor.svg', type: 'image/svg+xml', data: authorSvg(book) },
  { key: 'publisher', suffix: 'editorial.svg', type: 'image/svg+xml', data: publisherSvg(book) },
  { key: 'sample', suffix: 'muestra.pdf', type: 'application/pdf', data: samplePdf(book) }
].map((asset) => ({
  ...asset,
  title: `${marker}:${book.isbn13}:${asset.key}`,
  filename: `${book.isbn13}-${asset.suffix}`
}));

const findFile = async (client, title) => {
  const params = new URLSearchParams({
    limit: '1',
    fields: 'id,storage,title,filename_download,type,tags,description'
  });
  params.set('filter[title][_eq]', title);
  return (await client.request(`/files?${params}`)).data[0] ?? null;
};

export async function ensureCanonicalAssets(client, book) {
  const expectedStorage = process.env.DIRECTUS_STORAGE_LOCATION ?? 's3';
  const result = {};
  for (const definition of definitionOf(book)) {
    const metadata = {
      description: `Recurso canónico ${definition.key} de ${book.isbn13}`,
      tags: [marker, book.isbn13, definition.key]
    };
    let file = await findFile(client, definition.title);
    if (file) {
      // Repara lotes creados antes de que uploadFile enviara metadata al
      // multipart. Los tags siguen siendo el contrato de auditoría y limpieza.
      const currentTags = Array.isArray(file.tags) ? file.tags : [];
      if (
        metadata.tags.some((tag) => !currentTags.includes(tag)) ||
        file.description !== metadata.description
      ) {
        const updated = await client.request(`/files/${file.id}`, {
          method: 'PATCH',
          body: metadata
        });
        file = { ...file, ...updated.data };
      }
    } else {
      file = await client.uploadFile({
        data: definition.data,
        filename: definition.filename,
        contentType: definition.type,
        title: definition.title,
        metadata
      });
    }
    if (file.storage !== expectedStorage) {
      throw new Error(
        `${definition.title} quedó en ${file.storage}; se esperaba ${expectedStorage} (MinIO/S3).`
      );
    }
    result[definition.key] = {
      ...file,
      url: client.assetUrl(file.id)
    };
  }
  return result;
}

export async function deleteCanonicalAssets(client) {
  const params = new URLSearchParams({ limit: '-1', fields: 'id,title,storage' });
  params.set('filter[title][_starts_with]', `${marker}:`);
  const files = (await client.request(`/files?${params}`)).data;
  for (const file of files) {
    // Borrar por Directus elimina también el objeto del adaptador S3/MinIO.
    await client.request(`/files/${file.id}`, { method: 'DELETE' });
  }
  return files;
}

export const canonicalAssetDefinitions = definitionOf;
