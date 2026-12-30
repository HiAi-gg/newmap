/** Load a self-hosted classic script once. A failed attempt can be retried. */
const pending = new Map<string, Promise<unknown>>();
export function loadScript(src: string, globalName: string, css?: string, timeoutMs = 10000): Promise<unknown> {
  const ready = (globalThis as Record<string, unknown>)[globalName];
  if (ready) return Promise.resolve(ready);
  const active = pending.get(src);
  if (active) return active;
  if (css && ![...document.querySelectorAll('link')].some(link => link.getAttribute('href') === css)) {
    const link = document.createElement('link');
    link.rel = 'stylesheet'; link.href = css;
    document.head.append(link);
  }
  const job = new Promise<unknown>((resolve, reject) => {
    const script = document.createElement('script');
    const finish = (error?: string) => {
      clearTimeout(timer);
      script.onload = script.onerror = null;
      const value = (globalThis as Record<string, unknown>)[globalName];
      if (!error && value) return resolve(value);
      pending.delete(src); script.remove(); reject(Error(error ?? globalName + ' is missing'));
    };
    const timer = setTimeout(() => finish('Library timed out'), timeoutMs);
    script.src = src; script.async = true;
    script.onload = () => finish();
    script.onerror = () => finish('Library failed to load');
    document.head.append(script);
  });
  pending.set(src, job);
  return job;
}
/** MapLibre GL JS from your own origin, for example vendor/maplibre-gl.js. */
export const maplibreFrom = (folder: string) => () =>
  loadScript(folder.replace(/\/$/, '') + '/maplibre-gl.js', 'maplibregl', folder.replace(/\/$/, '') + '/maplibre-gl.css');
