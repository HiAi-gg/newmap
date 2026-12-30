import { Deflate, Inflate, strFromU8, strToU8 } from 'fflate';
import { decode, validate, type MapSpec } from '../spec';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** Open a NewMap link: #map=, #z=, or a whole address with one of them. Needs no browser features. */
export function readLink(link: string): MapSpec {
  const hash = link.slice(link.indexOf('#'));
  if (!hash.startsWith('#z=')) return decode(hash);
  if (hash.length > 16000) throw Error('Invalid map link');
  const text = hash.slice(3).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), bytes = new Uint8Array(text.length * 3 >> 2);
  let bits = 0, held = 0, at = 0;
  for (const c of text) {
    const v = ALPHABET.indexOf(c);
    if (v < 0) throw Error('Invalid map link');
    held = held << 6 | v; bits += 6;
    if (bits >= 8) { bits -= 8; bytes[at++] = held >> bits & 255; held &= (1 << bits) - 1; }
  }
  // Bound the output so a small link cannot expand without limit.
  const chunks: Uint8Array[] = [];
  let size = 0;
  const inflate = new Inflate(chunk => { if ((size += chunk.length) > 2000000) throw Error('Map too large'); chunks.push(chunk); });
  for (let i = 0; i < at; i += 512) inflate.push(bytes.subarray(i, Math.min(at, i + 512)), i + 512 >= at);
  const all = new Uint8Array(size);
  let offset = 0;
  for (const c of chunks) { all.set(c, offset); offset += c.length; }
  return validate(JSON.parse(strFromU8(all)));
}
/** A link that opens this map in Studio, or undefined when the map is too large for one. */
export function writeLink(document: MapSpec, base = 'https://newmap.online/studio.html'): string | undefined {
  const text = JSON.stringify(validate(document)), plain = base + '#map=' + encodeURIComponent(text);
  if (plain.length <= 4000) return plain;
  const chunks: Uint8Array[] = [];
  new Deflate({ level: 9 }, chunk => { chunks.push(chunk); }).push(strToU8(text), true);
  let out = '', held = 0, bits = 0;
  for (const chunk of chunks) for (const b of chunk) {
    held = held << 8 | b; bits += 8;
    while (bits >= 6) { bits -= 6; out += ALPHABET[held >> bits & 63]; }
    held &= (1 << bits) - 1;
  }
  if (bits) out += ALPHABET[held << (6 - bits) & 63];
  const link = base + '#z=' + out;
  return link.length > 16000 ? undefined : link;
}
