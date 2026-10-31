import { MedusaContainer } from "@medusajs/framework";
import {
  ContainerRegistrationKeys,
  ModuleRegistrationName,
  Modules,
} from "@medusajs/framework/utils";
import { createCollectionsWorkflow } from "@medusajs/medusa/core-flows";

// Authors data - complete list from storefront
const AUTHORS = [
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

export default async function authors_collections_seed({
  container,
}: {
  container: MedusaContainer;
}) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER);

  logger.info("Seeding author collections...");

  const collectionsData = AUTHORS.map((author) => ({
    title: author.name,
    handle: author.slug,
    metadata: {
      country: author.country,
      born: author.born,
      died: author.died,
      bio: author.bio,
    },
  }));

  await createCollectionsWorkflow(container).run({
    input: {
      collections: collectionsData,
    },
  });

  logger.info(`Created ${AUTHORS.length} author collections.`);
}
