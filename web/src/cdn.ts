/**
 * Content-addressed CDN asset helper for `https://noiz.ai/resource/video/explore/unithroat/`.
 *
 * Uses immutable hash-stamped filenames (`<stem>.<sha256_10>.<ext>`) so:
 * 1. Cloud CDN and browser Cache Storage can cache large binaries indefinitely with zero stale risk.
 * 2. If a binary is updated before CDN sync, the hash changes, CDN returns 404, and the loader
 *    transparently falls back to same-origin GitHub Pages without serving a mismatched model.
 */

const _env = (import.meta as { env?: { BASE_URL?: string; VITE_CDN_BASE?: string } }).env;
const _rawCdn = (_env?.VITE_CDN_BASE ?? "").trim();

export const CDN_BASE = _rawCdn ? (_rawCdn.endsWith("/") ? _rawCdn : `${_rawCdn}/`) : "";
export const WEIGHTS_CACHE_NAME = "ut-weights-v1";

const ASSET_VERSIONS: Readonly<Record<string, string>> =
  typeof __UT_ASSET_VERSIONS__ !== "undefined" && __UT_ASSET_VERSIONS__ ? __UT_ASSET_VERSIONS__ : {};

function insertHash(filename: string, hash: string): string {
  const dot = filename.lastIndexOf(".");
  if (dot <= 0) return `${filename}.${hash}`;
  return `${filename.slice(0, dot)}.${hash}${filename.slice(dot)}`;
}

/** Build a hash-addressed CDN URL for a static binary asset, or `null` when CDN is disabled or hash is unknown. */
export function cdnAssetUrl(subdir: string, filename: string, assetKey = filename): string | null {
  if (!CDN_BASE) return null;
  const hash = ASSET_VERSIONS[assetKey];
  if (!hash) return null;
  const cleanSubdir = subdir.replace(/^\/+|\/+$/g, "");
  return `${CDN_BASE}${cleanSubdir}/${insertHash(filename, hash)}`;
}

/** Remove older cached hashes for the same `<stem>.*.<ext>` asset so Cache Storage stays compact. */
async function evictStaleHashedAsset(cache: Cache, currentUrl: string, stem: string): Promise<void> {
  if (!stem) return;
  try {
    const keys = await cache.keys();
    for (const req of keys) {
      if (req.url === currentUrl) continue;
      const pathname = req.url.split(/[?#]/, 1)[0] ?? "";
      const base = pathname.slice(pathname.lastIndexOf("/") + 1);
      if (base === stem || base.startsWith(`${stem}.`)) {
        await cache.delete(req);
      }
    }
  } catch {
    // Ignore Cache Storage enumeration errors.
  }
}

export interface FetchAssetOptions {
  cacheName?: string;
  contentType?: string;
  cacheStem?: string;
  onProgress?: (loaded: number, total: number) => void;
}

async function fetchOneUrl(url: string, opts?: FetchAssetOptions): Promise<Uint8Array> {
  const cacheName = opts?.cacheName ?? WEIGHTS_CACHE_NAME;
  if (typeof caches !== "undefined") {
    try {
      const cache = await caches.open(cacheName);
      const cached = await cache.match(url);
      if (cached && cached.ok) {
        return new Uint8Array(await cached.arrayBuffer());
      }
    } catch {
      // Cache API unavailable or blocked; fall through to network fetch.
    }
  }

  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);

  const total = Number(res.headers.get("content-length")) || 0;
  let bytes: Uint8Array;
  if (res.body && opts?.onProgress) {
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let loaded = 0;
    let lastEmit = 0;
    opts.onProgress(0, total);
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        chunks.push(value);
        loaded += value.byteLength;
        const now = typeof performance !== "undefined" ? performance.now() : Date.now();
        if (now - lastEmit >= 80 || (total > 0 && loaded >= total)) {
          lastEmit = now;
          opts.onProgress(loaded, total);
        }
      }
    }
    bytes = new Uint8Array(loaded);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    opts.onProgress(loaded, Math.max(total, loaded));
  } else {
    bytes = new Uint8Array(await res.arrayBuffer());
  }

  if (typeof caches !== "undefined") {
    try {
      const cache = await caches.open(cacheName);
      const storedBytes = new Uint8Array(bytes.byteLength);
      storedBytes.set(bytes);
      const response = new Response(storedBytes, {
        status: 200,
        headers: { "Content-Type": opts?.contentType ?? "application/octet-stream" },
      });
      cache
        .put(url, response)
        .then(() => (opts?.cacheStem ? evictStaleHashedAsset(cache, url, opts.cacheStem) : undefined))
        .catch(() => {});
    } catch {
      // Ignore quota / private browsing errors.
    }
  }

  return bytes;
}

/**
 * Fetch a binary asset from CDN first (with Cache Storage caching), automatically falling back
 * to the same-origin `localUrl` on any network / CORS / 404 error.
 */
export async function fetchWithCdnFallback(
  cdnUrl: string | null,
  localUrl: string,
  opts?: FetchAssetOptions,
): Promise<Uint8Array> {
  if (cdnUrl) {
    try {
      return await fetchOneUrl(cdnUrl, opts);
    } catch {
      // Transparently fall back to same-origin asset.
    }
  }
  return fetchOneUrl(localUrl, opts);
}
