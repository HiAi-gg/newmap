import type { Marker } from "./spec";
export type City = [number, string, string, number, number, number];
export type Place = Marker & { country: string; population: number; region?: string };
/** GeoNames admin1 names, aligned with the city rows by position. */
export type Regions = { names: string[]; index: number[] };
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
/** Names in other languages by GeoNames id, already normalized and joined with "|". */
export type Aliases = Record<string, string>;
export function catalog(rows: City[], regions?: Regions, names?: Aliases) {
  const other = rows.map((r) => names?.[r[0]]?.split("|"));
  const keys = rows.map((r) => normalize(r[1]));
  // An index built for another city file would name the wrong regions.
  const region = regions?.index.length === rows.length ? (i: number) => regions.names[regions.index[i]] : () => "";
  return (query: string, country = "", limit = 20): Place[] => {
    if (query.length > 120) return [];
    // "Springfield, Illinois" or "Porto, PT" narrows by region or country code.
    // Some official names contain a comma themselves, so try the whole text first.
    const whole = normalize(query);
    const [name, ...rest] = query.includes(",") && !keys.some((k) => k.startsWith(whole)) ? query.split(",") : [query];
    const input = normalize(name), context = normalize(rest.join(","));
    if (!input) return [];
    const key = Object.hasOwn(aliases, input) ? aliases[input] : input;
    // The place's own name outweighs a translated name, unless the translated place is far larger:
    // "Porto" is Porto and not Bordeaux, while "Seville" is Sevilla and not a village in Ohio.
    const exact = (i: number) => keys[i] === key ? 1 + rows[i][5] * (rows[i][5] >= 100000 ? 1000 : 20) : other[i]?.includes(key) ? 1 + rows[i][5] : 0;
    const hits: number[] = [];
    for (let i = 0; i < keys.length; i++)
      if (
        (keys[i].startsWith(key) || other[i]?.some((n) => n.startsWith(key))) &&
        (!context || rows[i][2].toLowerCase() === context || normalize(region(i)).startsWith(context)) &&
        (!country || rows[i][2] === country.toUpperCase())
      )
        hits.push(i);
    return hits
      .sort(
        (a, b) =>
          exact(b) - exact(a) ||
          rows[b][5] - rows[a][5],
      )
      .slice(0, Math.max(1, Math.min(limit, 100)))
      .map((i) => {
        const [id, label, code, lat, lon, population] = rows[i];
        return {
          id: "city:geonames-" + id,
          label,
          country: code,
          ...(region(i) ? { region: region(i) } : {}),
          population,
          coordinates: [lon, lat],
        };
      });
  };
}
