import 'server-only';
import { getMetaGraphBaseUrl } from './config';
import { sanitizeForLog } from './hashing';
import {
  classifyMetaError,
  MetaErrorCategory,
  ParsedMetaUsage,
  parseMetaUsageHeaders,
} from './rate-limit';

export interface MetaGraphErrorBody {
  error?: {
    message?: string;
    type?: string;
    code?: number;
    error_subcode?: number;
    fbtrace_id?: string;
    error_user_title?: string;
    error_user_msg?: string;
  };
}

export class MetaGraphApiError extends Error {
  public readonly httpStatus: number;
  public readonly code: number | null;
  public readonly subcode: number | null;
  public readonly fbtraceId: string | null;
  public readonly category: MetaErrorCategory;
  public readonly usage: ParsedMetaUsage | null;
  public readonly responseBody: Record<string, unknown> | null;

  constructor(params: {
    message: string;
    httpStatus: number;
    code?: number | null;
    subcode?: number | null;
    fbtraceId?: string | null;
    usage?: ParsedMetaUsage | null;
    responseBody?: Record<string, unknown> | null;
  }) {
    super(sanitizeForLog(params.message));
    this.name = 'MetaGraphApiError';
    this.httpStatus = params.httpStatus;
    this.code = params.code ?? null;
    this.subcode = params.subcode ?? null;
    this.fbtraceId = params.fbtraceId ?? null;
    this.category = classifyMetaError(params.httpStatus, params.code, params.subcode);
    this.usage = params.usage ?? null;
    this.responseBody = params.responseBody ?? null;
  }
}

export interface GraphResponse<T> {
  data: T;
  httpStatus: number;
  usage: ParsedMetaUsage | null;
}

interface GraphRequestOptions {
  method?: 'GET' | 'POST' | 'DELETE';
  accessToken?: string;
  params?: Record<string, string | number | boolean | undefined | null>;
  body?: Record<string, unknown>;
  timeoutMs?: number;
  absoluteUrl?: string;
}

/**
 * Ejecuta una llamada HTTP tipada contra Meta Graph / Marketing API.
 * Envía el token en cabecera Authorization Bearer (salvo endpoints que requieran query)
 * y sanitiza todo mensaje de error para jamás filtrar tokens.
 */
export async function metaGraphRequest<T>(
  pathOrEndpoint: string,
  options: GraphRequestOptions = {}
): Promise<GraphResponse<T>> {
  const {
    method = 'GET',
    accessToken,
    params,
    body,
    timeoutMs = 15_000,
    absoluteUrl,
  } = options;

  let url: URL;
  if (absoluteUrl) {
    url = new URL(absoluteUrl);
  } else {
    const cleanPath = pathOrEndpoint.startsWith('/') ? pathOrEndpoint : `/${pathOrEndpoint}`;
    url = new URL(`${getMetaGraphBaseUrl()}${cleanPath}`);
  }

  if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && String(v) !== '') {
        url.searchParams.set(k, String(v));
      }
    }
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  if (accessToken) {
    headers['Authorization'] = `Bearer ${accessToken}`;
  }

  let fetchBody: string | undefined;
  if (body !== undefined && method !== 'GET') {
    headers['Content-Type'] = 'application/json';
    fetchBody = JSON.stringify(body);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetch(url.toString(), {
      method,
      headers,
      body: fetchBody,
      cache: 'no-store',
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timer);
    const msg =
      err instanceof Error && err.name === 'AbortError'
        ? `Tiempo de espera excedido (${timeoutMs}ms) consultando Meta Graph API.`
        : `Error de red al conectar con Meta Graph API: ${err instanceof Error ? err.message : 'desconocido'}`;
    throw new MetaGraphApiError({ message: msg, httpStatus: 0 });
  } finally {
    clearTimeout(timer);
  }

  const usage = parseMetaUsageHeaders(response.headers);
  const rawText = await response.text();

  let json: Record<string, unknown> | null = null;
  if (rawText) {
    try {
      json = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      json = { raw: rawText.slice(0, 500) };
    }
  }

  if (!response.ok) {
    const errObj = (json as MetaGraphErrorBody | null)?.error;
    throw new MetaGraphApiError({
      message:
        errObj?.error_user_msg ||
        errObj?.message ||
        `Meta Graph API respondió HTTP ${response.status}`,
      httpStatus: response.status,
      code: errObj?.code ?? null,
      subcode: errObj?.error_subcode ?? null,
      fbtraceId: errObj?.fbtrace_id ?? null,
      usage,
      responseBody: json,
    });
  }

  return {
    data: (json ?? {}) as T,
    httpStatus: response.status,
    usage,
  };
}

export interface PaginatedResult<T> {
  items: T[];
  pagesFetched: number;
  lastUsage: ParsedMetaUsage | null;
  throttledEarly: boolean;
}

/**
 * Recorre paginación por cursor (`paging.next`) respetando límite de páginas y cuotas BUC.
 */
export async function metaGraphPaginate<T>(
  path: string,
  options: {
    accessToken: string;
    params?: Record<string, string | number | boolean | undefined | null>;
    maxPages?: number;
    timeoutMs?: number;
  }
): Promise<PaginatedResult<T>> {
  const maxPages = options.maxPages ?? 20;
  const items: T[] = [];
  let pagesFetched = 0;
  let lastUsage: ParsedMetaUsage | null = null;
  let throttledEarly = false;
  let nextUrl: string | undefined;

  while (pagesFetched < maxPages) {
    const res = await metaGraphRequest<{
      data?: T[];
      paging?: { next?: string };
    }>(path, {
      method: 'GET',
      accessToken: options.accessToken,
      params: nextUrl ? undefined : options.params,
      absoluteUrl: nextUrl,
      timeoutMs: options.timeoutMs ?? 20_000,
    });

    pagesFetched += 1;
    if (res.usage) lastUsage = res.usage;
    if (Array.isArray(res.data.data)) {
      items.push(...res.data.data);
    }

    if (res.usage?.shouldThrottle) {
      throttledEarly = true;
      break;
    }

    nextUrl = res.data.paging?.next;
    if (!nextUrl) break;
  }

  return { items, pagesFetched, lastUsage, throttledEarly };
}

/**
 * Envía una petición multipart/form-data a Meta Graph API (ej. subida de imágenes a /act_{id}/adimages).
 */
export async function metaGraphUploadMultipart<T>(
  pathOrEndpoint: string,
  options: {
    accessToken: string;
    formData: FormData;
    timeoutMs?: number;
  }
): Promise<GraphResponse<T>> {
  const { accessToken, formData, timeoutMs = 30_000 } = options;
  const cleanPath = pathOrEndpoint.startsWith('/') ? pathOrEndpoint : `/${pathOrEndpoint}`;
  const url = new URL(`${getMetaGraphBaseUrl()}${cleanPath}`);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetch(url.toString(), {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: formData,
      cache: 'no-store',
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timer);
    const msg =
      err instanceof Error && err.name === 'AbortError'
        ? `Tiempo de espera excedido (${timeoutMs}ms) subiendo archivo a Meta Graph API.`
        : `Error de red subiendo archivo a Meta Graph API: ${err instanceof Error ? err.message : 'desconocido'}`;
    throw new MetaGraphApiError({ message: msg, httpStatus: 0 });
  } finally {
    clearTimeout(timer);
  }

  const usage = parseMetaUsageHeaders(response.headers);
  const rawText = await response.text();
  let json: Record<string, unknown> | null = null;
  if (rawText) {
    try {
      json = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      json = { raw: rawText.slice(0, 500) };
    }
  }

  if (!response.ok) {
    const errObj = (json as MetaGraphErrorBody | null)?.error;
    throw new MetaGraphApiError({
      message:
        errObj?.error_user_msg ||
        errObj?.message ||
        `Meta Graph API respondió HTTP ${response.status} al subir archivo`,
      httpStatus: response.status,
      code: errObj?.code ?? null,
      subcode: errObj?.error_subcode ?? null,
      fbtraceId: errObj?.fbtrace_id ?? null,
      usage,
      responseBody: json,
    });
  }

  return {
    data: (json ?? {}) as T,
    httpStatus: response.status,
    usage,
  };
}
