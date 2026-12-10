import { createClient } from '@supabase/supabase-js';

const supabaseUrl = (
  import.meta.env.YUNIFEST_SUPABASE_URL ||
  'https://qopryjdzqylsjgymilyq.supabase.co'
).replace(/\/+$/, '');

const supabaseAnonKey =
  import.meta.env.YUNIFEST_SUPABASE_ANON_KEY ||
  'sb_publishable_GZjdltnPumuRu4C7qqw1lw_FkQxbS5D';

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
  supabaseAnonKey &&
  supabaseUrl !== 'https://placeholder.supabase.co' &&
  !supabaseUrl.includes('placeholder')
);

const DEFAULT_FETCH_TIMEOUT_MS = 14000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getRequestUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.toString();
  return input.url;
}

async function fetchWithTimeout(
  targetUrl: string,
  baseRequest: Request | null,
  init: RequestInit | undefined,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  let timedOut = false;
  const externalSignal = init?.signal || baseRequest?.signal;

  const onExternalAbort = () => {
    controller.abort();
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timerId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const reqInit: RequestInit = {
      ...init,
      signal: controller.signal,
    };
    const finalInput = baseRequest
      ? targetUrl === baseRequest.url
        ? baseRequest.clone()
        : new Request(targetUrl, {
            method: baseRequest.method,
            headers: baseRequest.headers,
            credentials: baseRequest.credentials,
            mode: baseRequest.mode === 'navigate' ? 'same-origin' : baseRequest.mode,
            redirect: baseRequest.redirect,
            referrer: baseRequest.referrer,
            integrity: baseRequest.integrity,
          })
      : targetUrl;
    return await fetch(finalInput, reqInit);
  } catch (err: any) {
    if (timedOut) {
      throw new TypeError(`Request timed out after ${Math.round(timeoutMs / 1000)}s`);
    }
    throw err;
  } finally {
    clearTimeout(timerId);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

function isRetryableNetworkFailure(err: unknown, externalSignal?: AbortSignal): boolean {
  if (externalSignal?.aborted) return false;
  if (err instanceof TypeError) return true;
  const msg = String((err as any)?.message || err || '').toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('load failed') ||
    msg.includes('network') ||
    msg.includes('timed out') ||
    msg.includes('fetch failed') ||
    msg.includes('econnreset')
  );
}

/**
 * Resilient Supabase fetch wrapper:
 * 1) Tries direct Supabase URL with timeout;
 * 2) Retries once on transient mobile/Wi-Fi drops or 502-504 responses;
 * 3) Falls back to same-origin /supabase-api proxy when ISPs/campus Wi-Fi block *.supabase.co.
 */
async function resilientSupabaseFetch(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  const rawUrl = getRequestUrl(input);
  const baseRequest = typeof Request !== 'undefined' && input instanceof Request ? input : null;
  const externalSignal = init?.signal || baseRequest?.signal;

  let lastError: unknown;

  // Attempt 1 & 2: Direct Supabase endpoint
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt > 0) {
      await sleep(450);
    }
    try {
      const response = await fetchWithTimeout(
        rawUrl,
        baseRequest,
        init,
        attempt === 0 ? 12000 : DEFAULT_FETCH_TIMEOUT_MS
      );
      if (response.status >= 502 && response.status <= 504 && attempt === 0) {
        continue;
      }
      return response;
    } catch (err) {
      lastError = err;
      if (!isRetryableNetworkFailure(err, externalSignal)) {
        throw err;
      }
    }
  }

  // Attempt 3: Same-origin proxy fallback (bypasses campus Wi-Fi / ISP blocks on *.supabase.co)
  if (typeof window !== 'undefined' && supabaseUrl && rawUrl.startsWith(supabaseUrl)) {
    const proxyPath = `/supabase-api${rawUrl.slice(supabaseUrl.length)}`;
    const proxyUrl = `${window.location.origin}${proxyPath}`;
    try {
      const proxyResponse = await fetchWithTimeout(
        proxyUrl,
        baseRequest,
        init,
        DEFAULT_FETCH_TIMEOUT_MS
      );
      const contentType = (proxyResponse.headers.get('content-type') || '').toLowerCase();
      // Reject SPA HTML fallback pages if running on a host without /supabase-api rewrite
      if (!contentType.includes('text/html') && proxyResponse.status !== 404) {
        return proxyResponse;
      }
    } catch {
      // Keep original direct error below if proxy also unreachable
    }
  }

  throw lastError;
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  global: {
    fetch: resilientSupabaseFetch,
  },
});
