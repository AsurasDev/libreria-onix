export class DirectusError extends Error {
  constructor(message, status, body) {
    super(message);
    this.name = 'DirectusError';
    this.status = status;
    this.body = body;
  }
}

export class DirectusClient {
  constructor({
    url,
    publicUrl,
    email,
    password,
    token,
    maxRetries = 8,
    retryBaseDelayMs = 500
  }) {
    this.url = url.replace(/\/$/, '');
    this.publicUrl = (publicUrl ?? url).replace(/\/$/, '');
    this.email = email;
    this.password = password;
    this.token = token;
    this.maxRetries = maxRetries;
    this.retryBaseDelayMs = retryBaseDelayMs;
  }

  async fetchWithRetry(url, options) {
    let lastError;

    for (let attempt = 0; attempt <= this.maxRetries; attempt += 1) {
      try {
        const response = await fetch(url, options);
        const retryable = response.status === 429 || [502, 503, 504].includes(response.status);
        if (!retryable || attempt === this.maxRetries) return response;

        // Consume the response before retrying so the connection can be reused.
        await response.arrayBuffer();
      } catch (error) {
        lastError = error;
        if (attempt === this.maxRetries) throw error;
      }

      const delay = Math.min(this.retryBaseDelayMs * (2 ** attempt), 10_000);
      await new Promise((resolve) => setTimeout(resolve, delay));
    }

    throw lastError ?? new Error('Directus no respondió después de varios reintentos.');
  }

  async login() {
    if (this.token) return this.token;
    if (!this.email || !this.password) {
      throw new Error('Faltan DIRECTUS_EMAIL/DIRECTUS_PASSWORD o DIRECTUS_TOKEN.');
    }

    const response = await this.request('/auth/login', {
      method: 'POST',
      auth: false,
      body: { email: this.email, password: this.password, mode: 'json' }
    });
    this.token = response.data.access_token;
    return this.token;
  }

  async request(path, options = {}) {
    const headers = { Accept: 'application/json', ...(options.headers ?? {}) };
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';
    if (options.auth !== false && this.token) headers.Authorization = `Bearer ${this.token}`;

    const response = await this.fetchWithRetry(`${this.url}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body)
    });
    const raw = await response.text();
    const body = raw ? JSON.parse(raw) : null;
    if (!response.ok) {
      throw new DirectusError(
        body?.errors?.[0]?.message ?? `Directus respondió ${response.status}`,
        response.status,
        body
      );
    }
    return body;
  }

  async exists(path, { forbiddenAsMissing = false } = {}) {
    try {
      return await this.request(path);
    } catch (error) {
      if (
        error instanceof DirectusError &&
        (error.status === 404 || (forbiddenAsMissing && error.status === 403))
      ) return null;
      throw error;
    }
  }

  /**
   * Sube un fichero a Directus. El destino físico lo decide el primer adaptador
   * de `STORAGE_LOCATIONS`; en los entornos de la librería es S3/MinIO.
   */
  async uploadFile({
    data,
    filename,
    contentType = 'application/octet-stream',
    folder,
    title,
    metadata = {}
  }) {
    const form = new FormData();
    const blob = data instanceof Blob ? data : new Blob([data], { type: contentType });
    form.append('file', blob, filename);
    if (folder) form.append('folder', folder);
    if (title) form.append('title', title);
    for (const [key, value] of Object.entries(metadata)) {
      if (value === null || value === undefined) continue;
      form.append(key, typeof value === 'object' ? JSON.stringify(value) : String(value));
    }

    const headers = { Accept: 'application/json' };
    if (this.token) headers.Authorization = `Bearer ${this.token}`;
    const response = await this.fetchWithRetry(`${this.url}/files`, {
      method: 'POST',
      headers,
      body: form
    });
    const raw = await response.text();
    const body = raw ? JSON.parse(raw) : null;
    if (!response.ok) {
      throw new DirectusError(
        body?.errors?.[0]?.message ?? `Directus respondió ${response.status}`,
        response.status,
        body
      );
    }
    return body.data;
  }

  assetUrl(fileId) {
    if (!fileId) return null;
    return `${this.publicUrl}/assets/${encodeURIComponent(fileId)}`;
  }
}

export function clientFromEnvironment() {
  const url = process.env.DIRECTUS_URL ?? process.env.PUBLIC_URL;
  if (!url) throw new Error('Falta DIRECTUS_URL o PUBLIC_URL.');
  return new DirectusClient({
    url,
    publicUrl: process.env.DIRECTUS_PUBLIC_URL,
    token: process.env.DIRECTUS_TOKEN,
    email: process.env.DIRECTUS_EMAIL ?? process.env.ONIX_ADMIN_EMAIL,
    password: process.env.DIRECTUS_PASSWORD ?? process.env.ONIX_ADMIN_PASSWORD
  });
}
