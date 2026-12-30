import { draft, type MapSpec } from '../spec';
/** A public file that fills one layer. Kept with the draft, never inside a shared map. */
export interface Source { id: string; url: string; layer: string; minutes: number; updated?: number }
export interface Draft { id: string; document: MapSpec; sources: Source[]; updated: number }
const KEY = 'newmap:draft:';
/** Maps stay in this browser. Nothing here talks to a server. */
export const drafts = {
  save(value: Draft) { try { localStorage.setItem(KEY + value.id, JSON.stringify(value)); localStorage.setItem('newmap:last', value.id); return true; } catch { return false; } },
  load(id: string): Draft | undefined {
    try {
      const v = JSON.parse(localStorage.getItem(KEY + id)!);
      return { id, document: draft(v.document), sources: Array.isArray(v.sources) ? v.sources : [], updated: Number(v.updated) || 0 };
    } catch { return; }
  },
  last() { try { const id = localStorage.getItem('newmap:last'); return id ? this.load(id) : undefined; } catch { return; } },
  remove(id: string) { try { localStorage.removeItem(KEY + id); } catch { /* storage is blocked */ } },
  list(): Draft[] {
    try { return Object.keys(localStorage).filter(k => k.startsWith(KEY)).flatMap(k => this.load(k.slice(KEY.length)) ?? []).sort((a, b) => b.updated - a.updated); }
    catch { return []; }
  },
};
const settings = { get(k: string) { try { return localStorage.getItem('newmap:' + k); } catch { return null; } }, set(k: string, v: string) { try { localStorage.setItem('newmap:' + k, v); } catch { /* asks again next time */ } } };
export const allowed = (service: string) => settings.get('allow:' + service) === 'yes';
export const allow = (service: string) => settings.set('allow:' + service, 'yes');

/** Read a public file directly in the browser, without cookies or referrer. */
export async function readPublic(address: string, signal?: AbortSignal) {
  const url = new URL(address);
  if (url.protocol !== 'https:' || url.username || url.password) throw Error('Use a public https address without a password.');
  const limit = AbortSignal.timeout(12000);
  const response = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', cache: 'no-store', signal: signal ? AbortSignal.any([signal, limit]) : limit })
    .catch(() => { throw Error('That site did not allow the download. It needs to be public and send CORS headers.'); });
  if (!response.ok || !response.body) throw Error('That address answered with an error (' + response.status + ').');
  const reader = response.body.getReader(), decoder = new TextDecoder();
  let bytes = 0, text = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return text + decoder.decode();
    if ((bytes += value.length) > 2000000) { await reader.cancel(); throw Error('That file is larger than 2 MB.'); }
    text += decoder.decode(value, { stream: true });
  }
}
