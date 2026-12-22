// The poster search in the browser version and the Android app: electron/library/poster-search.js itself, on the
// browser's fetch. Only sources that let a page read their answers (CORS) take part: Apple Books and Open Library for
// book covers. IMDb's suggestions, Goodreads and the image search engines do not, so film posters are searched with the
// desktop app (the panel says so).
import * as P from '../../../electron/library/poster-search.js';
import * as C from '../../../electron/library/cover-sources.js';
import { imageJob } from '../core/index-book.js';

/** Bytes that read like a Node buffer where cover-sources.js wants text. */
function buffer(u8) {
  u8.toString = (enc, a = 0, b = u8.length) => new TextDecoder().decode(Uint8Array.prototype.subarray.call(u8, a, b));
  return u8;
}
async function webFetch(url, { headers = {}, timeout = 15000, maxBytes = 8 << 20 } = {}) {
  const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const res = await fetch(url, { headers: { Accept: headers.Accept || '*/*' }, signal: ctrl.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
    const u8 = new Uint8Array(await res.arrayBuffer());
    if (u8.length > maxBytes) throw new Error('response too large');
    return { ok: res.ok, status: res.status, contentType: res.headers.get('content-type') || '', retryAfter: res.headers.get('retry-after'), url: res.url || url, buffer: buffer(u8) };
  } catch (e) { throw new Error(ctrl.signal.aborted ? 'timeout' : e?.message || String(e)); } finally { clearTimeout(timer); }
}
let search = null;
export const webPosters = () => (search ||= new P.PosterSearch({ net: new C.Net({ fetch: webFetch }), decode: imageJob, sources: ['apple', 'openlibrary'], network: () => navigator.onLine !== false }));
