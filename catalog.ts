import type { Marker } from "./spec";
export type City = [number, string, string, number, number, number];
export type Place = Marker & { country: string; population: number };
const normalize = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").trim();
const aliases: Record<string, string> = {
  lisboa: "lisbon",
  лиссабон: "lisbon",
  порту: "porto",
  oporto: "porto",
  мадрид: "madrid",
  москва: "moscow",
  париж: "paris",
  倫敦: "london",
  ロンドン: "london",
};
export function catalog(rows: City[]) {
  const keys = rows.map((r) => normalize(r[1]));
  return (query: string, country = "", limit = 20): Place[] => {
    const input = normalize(query);
    if (!input || input.length > 120) return [];
    const key = Object.hasOwn(aliases, input) ? aliases[input] : input;
    const hits: number[] = [];
    for (let i = 0; i < keys.length; i++)
      if (
        keys[i].startsWith(key) &&
        (!country || rows[i][2] === country.toUpperCase())
      )
        hits.push(i);
    return hits
      .sort(
        (a, b) =>
          Number(keys[b] === key) - Number(keys[a] === key) ||
          rows[b][5] - rows[a][5],
      )
      .slice(0, Math.max(1, Math.min(limit, 100)))
      .map((i) => {
        const [id, label, code, lat, lon, population] = rows[i];
        return {
          id: "city:geonames-" + id,
          label,
          country: code,
          population,
          coordinates: [lon, lat],
        };
      });
  };
}
