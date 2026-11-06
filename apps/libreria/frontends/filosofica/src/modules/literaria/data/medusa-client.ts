const BACKEND_URL = process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL || "http://localhost:9000";
const PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY || "";

const AUTHOR_PARENT_HANDLE = "autores";

export interface AuthorCategory {
  id: string;
  handle: string;
  name: string;
  metadata?: {
    country?: string;
    born?: number;
    died?: number;
    bio?: string;
    image?: string;
  };
}

export interface AuthorCollection {
  id: string;
  handle: string;
  title: string;
  metadata?: {
    country?: string;
    born?: number;
    died?: number;
    bio?: string;
    image?: string;
  };
}

export interface PublisherCategory {
  slug: string;
  name: string;
  city?: string;
  since?: number;
  type?: string;
  blurb?: string;
  logo?: string;
}

type FetchOptions = {
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
};

async function medusaFetch(path: string, options: FetchOptions = {}) {
  const url = `${BACKEND_URL}${path}`;

  try {
    const response = await fetch(url, {
      method: options.method || "GET",
      next: { revalidate: 60 },
      headers: {
        "Content-Type": "application/json",
        // Medusa v2 Store API requires a publishable API key on /store routes.
        ...(PUBLISHABLE_KEY ? { "x-publishable-api-key": PUBLISHABLE_KEY } : {}),
        ...options.headers,
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
    });

    if (!response.ok) {
      throw new Error(`API error: ${response.status} ${response.statusText}`);
    }

    return response.json();
  } catch (error) {
    console.error(`Medusa API error on ${path}:`, error);
    throw error;
  }
}

// Raw records as the Store API returns them for the requested fields.
type RawCollection = {
  id: string;
  handle: string;
  title: string;
  metadata?: AuthorCollection["metadata"];
};

type RawCategory = {
  id: string;
  handle: string;
  name: string;
  metadata?: Record<string, unknown> | null;
  parent_category?: { handle?: string } | null;
};

// Author and publisher categories may be located beyond Medusa's first page.
async function allPartyCategories(): Promise<RawCategory[]> {
  const result: RawCategory[] = []
  for (let offset = 0; ; offset += 100) {
    const data = await medusaFetch(`/store/product-categories?limit=100&offset=${offset}&fields=id,name,handle,metadata,parent_category.handle`)
    const page = data.product_categories || []
    result.push(...page)
    if (page.length < 100 || typeof data.count === "number" && result.length >= data.count) break
  }
  return result
}

// Get all author collections
export async function getAuthors(): Promise<AuthorCollection[]> {
  try {
    const data = await medusaFetch(
      `/store/collections?limit=100&offset=0&fields=id,handle,title,metadata`
    );
    return (data.collections || []).map((c: RawCollection) => ({
      id: c.id,
      handle: c.handle,
      title: c.title,
      metadata: c.metadata,
    }));
  } catch (error) {
    console.error("Error fetching authors from Medusa:", error);
    return [];
  }
}

// Get a specific author collection by slug
export async function getAuthorBySlug(slug: string): Promise<AuthorCollection | null> {
  try {
    // The single-resource endpoint expects an id, not a handle; query the list
    // endpoint filtered by handle instead.
    const data = await medusaFetch(
      `/store/collections?handle=${slug}&limit=1&fields=id,handle,title,metadata`
    );
    const c = (data.collections || [])[0];
    if (!c) return null;

    return {
      id: c.id,
      handle: c.handle,
      title: c.title,
      metadata: c.metadata,
    };
  } catch (error) {
    console.error(`Error fetching author ${slug} from Medusa:`, error);
    return null;
  }
}

// --- Publishers: product categories under the "Editoriales" parent ---

const PUBLISHER_PARENT_HANDLE = "editoriales";

function categoryToPublisher(c: RawCategory): PublisherCategory {
  const meta = (c.metadata ?? {}) as Record<string, unknown>;
  return {
    slug: c.handle,
    name: c.name,
    city: typeof meta.city === "string" && meta.city.length > 0 ? meta.city : undefined,
    since:
      typeof meta.since === "number"
        ? meta.since
        : Number.isFinite(Number(meta.since)) && Number(meta.since) > 0
          ? Number(meta.since)
          : undefined,
    type: typeof meta.type === "string" && meta.type.length > 0 ? meta.type : undefined,
    blurb: typeof meta.blurb === "string" && meta.blurb.length > 0 ? meta.blurb : undefined,
    ...(typeof meta.logo === "string" && meta.logo.length > 0
      ? { logo: meta.logo }
      : {}),
  };
}

// Get all publisher categories (children of "Editoriales")
export async function getPublishers(): Promise<PublisherCategory[]> {
  try {
    const categories = await allPartyCategories();
    return categories
      .filter((c: RawCategory) => c.parent_category?.handle === PUBLISHER_PARENT_HANDLE)
      .map(categoryToPublisher);
  } catch (error) {
    console.error("Error fetching publishers from Medusa:", error);
    return [];
  }
}

// Get a specific publisher category by slug (handle)
export async function getPublisherBySlug(
  slug: string
): Promise<PublisherCategory | null> {
  try {
    const data = await medusaFetch(
      `/store/product-categories?handle=${slug}&fields=id,name,handle,metadata,parent_category.handle`
    );
    const c = (data.product_categories || [])[0];
    if (!c || c.parent_category?.handle !== PUBLISHER_PARENT_HANDLE) return null;
    return categoryToPublisher(c);
  } catch (error) {
    console.error(`Error fetching publisher ${slug} from Medusa:`, error);
    return null;
  }
}

// --- Authors: product categories under the "Autores" parent ---

function categoryToAuthor(c: Record<string, unknown>): AuthorCategory {
  const meta = (c.metadata ?? {}) as Record<string, unknown>;
  return {
    id: String(c.id),
    handle: String(c.handle),
    name: String(c.name),
    metadata: {
      country: typeof meta.country === "string" ? meta.country : undefined,
      born: typeof meta.born === "number" ? meta.born : undefined,
      died: typeof meta.died === "number" ? meta.died : undefined,
      bio: typeof meta.bio === "string" ? meta.bio : undefined,
      image: typeof meta.image === "string" ? meta.image : undefined,
    },
  };
}

// Get all author categories (children of "Autores")
export async function getAuthorCategories(): Promise<AuthorCategory[]> {
  try {
    const categories = await allPartyCategories();
    return categories
      .filter((c: Record<string, unknown>) => {
        const parent = c.parent_category as { handle?: string } | undefined;
        return parent?.handle === AUTHOR_PARENT_HANDLE;
      })
      .map(categoryToAuthor);
  } catch (error) {
    console.error("Error fetching author categories from Medusa:", error);
    return [];
  }
}

// Get a specific author category by slug (handle)
export async function getAuthorCategoryBySlug(slug: string): Promise<AuthorCategory | null> {
  try {
    const data = await medusaFetch(
      `/store/product-categories?handle=${encodeURIComponent(slug)}&fields=id,name,handle,metadata,parent_category.handle`
    );
    const c = (data.product_categories || [])[0];
    if (!c || c.parent_category?.handle !== AUTHOR_PARENT_HANDLE) return null;
    return categoryToAuthor(c as Record<string, unknown>);
  } catch (error) {
    console.error(`Error fetching author category ${slug} from Medusa:`, error);
    return null;
  }
}
