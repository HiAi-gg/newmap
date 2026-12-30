import { ICONS, TRAVEL } from '../map/icons';
import { UI } from './ui-icons';
type Child = Node | string | false | null | undefined;
type Props = Record<string, unknown>;
/** Build elements without HTML strings, so map text can never become markup. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'value' || k === 'checked' || k === 'textContent') (el as unknown as Props)[k] = v;
    else if (k === 'style') el.style.cssText = String(v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  el.append(...children.filter((c): c is Node | string => !!c || c === ''));
  return el;
}
const NS = 'http://www.w3.org/2000/svg';
export function icon(name: string, into: SVGSVGElement = document.createElementNS(NS, 'svg')) {
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('d', UI[name] ?? ICONS[name as keyof typeof ICONS] ?? TRAVEL[name as keyof typeof TRAVEL] ?? '');
  into.setAttribute('viewBox', '0 0 24 24'); into.setAttribute('class', 'i'); into.setAttribute('aria-hidden', 'true');
  into.replaceChildren(path);
  return into;
}
export const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
export function toast(message: string, action?: { label: string; run: () => void }, ms = 5000) {
  const el = get('toast');
  el.replaceChildren(message, ...(action ? [h('button', { type: 'button', onclick: () => { el.hidden = true; action.run(); } }, action.label)] : []));
  el.hidden = false;
  clearTimeout(Number(el.dataset.t)); el.dataset.t = String(setTimeout(() => { el.hidden = true; }, ms));
}
export async function copy(text: string, done: string) {
  try { await navigator.clipboard.writeText(text); }
  catch {
    const area = h('textarea', { value: text, style: 'position:fixed;opacity:0' });
    (document.querySelector('dialog[open]') ?? document.body).append(area); area.select(); document.execCommand('copy'); area.remove();
  }
  toast(done);
}
export function download(name: string, data: Blob | string, type = 'application/json') {
  const url = URL.createObjectURL(typeof data === 'string' ? new Blob([data], { type }) : data);
  h('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
