import { and, desc, eq } from 'drizzle-orm';
import { DEFAULT_OVERLAYS, type OverlayFlags } from './engine/annotations';
import { parseLon, parseLat } from './engine/camera';
import type { LonLat } from './engine/geo';
import { densifyRoute } from './engine/geodesic';
import { isProjection, isTheme, isTier, parseBool } from './engine/query';
import { boolean, jsonb, pgTable, real, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';

export const maps = pgTable('maps', {
  id: uuid('id').defaultRandom().primaryKey(),
  title: text('title').notNull().default('Untitled map'),
  projection: text('projection').notNull().default('equalEarth'),
  theme: text('theme').notNull().default('unBlue'),
  tier: text('tier').notNull().default('100M'),
  showDggs: boolean('show_dggs').notNull().default(false),
  showTissot: boolean('show_tissot').notNull().default(false),
  showGraticule: boolean('show_graticule').notNull().default(false),
  showCities: boolean('show_cities').notNull().default(false),
  showLandmarks: boolean('show_landmarks').notNull().default(false),
  showPhysical: boolean('show_physical').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const markers = pgTable('markers', {
  id: uuid('id').defaultRandom().primaryKey(),
  mapId: uuid('map_id')
    .notNull()
    .references(() => maps.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  lon: real('lon').notNull(),
  lat: real('lat').notNull(),
  kind: text('kind').notNull().default('point'),
  color: text('color'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const routes = pgTable('routes', {
  id: uuid('id').defaultRandom().primaryKey(),
  mapId: uuid('map_id')
    .notNull()
    .references(() => maps.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  coordinates: jsonb('coordinates').$type<[number, number][]>().notNull(),
  color: text('color'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export type MapRecord = typeof maps.$inferSelect;

function parseRouteCoordinates(raw: unknown): LonLat[] {
  if (!Array.isArray(raw) || raw.length < 2) {
    throw new Error('route needs at least two [lon,lat] points');
  }
  const out: LonLat[] = [];
  for (const pair of raw) {
    if (!Array.isArray(pair) || pair.length < 2) {
      throw new Error('each route vertex must be WGS-84 [lon,lat]');
    }
    const lon = parseLon(pair[0]);
    const lat = parseLat(pair[1]);
    if (lon == null || lat == null) {
      throw new Error('lon and lat must be WGS-84 degrees (lon -180…180, lat -90…90)');
    }
    out.push([lon, lat]);
  }
  return out;
}

function overlaysFrom(row: MapRecord): OverlayFlags {
  return {
    dggs: row.showDggs,
    tissot: row.showTissot,
    graticule: row.showGraticule,
    cities: row.showCities,
    landmarks: row.showLandmarks,
    physical: row.showPhysical,
  };
}

export function publicMap(row: MapRecord) {
  return {
    id: row.id,
    title: row.title,
    projection: row.projection,
    theme: row.theme,
    tier: row.tier,
    overlays: overlaysFrom(row),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/** Bind to a caller-owned database. Authorization belongs to the calling application. */
export function mapStore(db: Pick<PostgresJsDatabase, 'select'|'insert'|'delete'|'update'>) {
  async function createMap(input: {
    title?: string;
    projection?: string;
    theme?: string;
    tier?: string;
    overlays?: Partial<OverlayFlags>;
  }) {
    const overlays = { ...DEFAULT_OVERLAYS, ...input.overlays };
    const [row] = await db
      .insert(maps)
      .values({
        title: input.title?.trim() || 'Untitled map',
        projection: isProjection(input.projection) ? input.projection : 'equalEarth',
        theme: isTheme(input.theme) ? input.theme : 'unBlue',
        tier: isTier(input.tier) ? input.tier : '100M',
        showDggs: overlays.dggs,
        showTissot: overlays.tissot,
        showGraticule: overlays.graticule,
        showCities: overlays.cities,
        showLandmarks: overlays.landmarks,
        showPhysical: overlays.physical,
      })
      .returning();
    return publicMap(row);
  }

  async function getMap(id: string) {
    const [row] = await db.select().from(maps).where(eq(maps.id, id)).limit(1);
    if (!row) return null;
    const markRows = await db.select().from(markers).where(eq(markers.mapId, id));
    const routeRows = await db.select().from(routes).where(eq(routes.mapId, id));
    return {
      ...publicMap(row),
      markers: markRows.map((m) => ({
        id: m.id,
        name: m.name,
        lon: m.lon,
        lat: m.lat,
        kind: m.kind,
        color: m.color,
      })),
      routes: routeRows.map((r) => ({
        id: r.id,
        name: r.name,
        coordinates: r.coordinates,
        color: r.color,
      })),
    };
  }

  async function configureMap(
    id: string,
    patch: {
      title?: string;
      projection?: string;
      theme?: string;
      tier?: string;
      overlays?: Partial<OverlayFlags> | Record<string, unknown>;
    },
  ) {
    const [current] = await db.select().from(maps).where(eq(maps.id, id)).limit(1);
    if (!current) return null;
    const overlays = patch.overlays
      ? {
          dggs: parseBool((patch.overlays as OverlayFlags).dggs, current.showDggs),
          tissot: parseBool((patch.overlays as OverlayFlags).tissot, current.showTissot),
          graticule: parseBool((patch.overlays as OverlayFlags).graticule, current.showGraticule),
          cities: parseBool((patch.overlays as OverlayFlags).cities, current.showCities),
          landmarks: parseBool((patch.overlays as OverlayFlags).landmarks, current.showLandmarks),
          physical: parseBool((patch.overlays as OverlayFlags).physical, current.showPhysical),
        }
      : overlaysFrom(current);
    const [row] = await db
      .update(maps)
      .set({
        title: patch.title?.trim() || current.title,
        projection: isProjection(patch.projection) ? patch.projection : current.projection,
        theme: isTheme(patch.theme) ? patch.theme : current.theme,
        tier: isTier(patch.tier) ? patch.tier : current.tier,
        showDggs: overlays.dggs,
        showTissot: overlays.tissot,
        showGraticule: overlays.graticule,
        showCities: overlays.cities,
        showLandmarks: overlays.landmarks,
        showPhysical: overlays.physical,
        updatedAt: new Date(),
      })
      .where(eq(maps.id, id))
      .returning();
    return getMap(row.id);
  }

  async function addMarker(
    mapId: string,
    input: { name: string; lon: number; lat: number; kind?: string; color?: string },
  ) {
    const [map] = await db.select().from(maps).where(eq(maps.id, mapId)).limit(1);
    if (!map) return null;
    const lon = parseLon(input.lon);
    const lat = parseLat(input.lat);
    if (lon == null || lat == null) {
      throw new Error('lon and lat must be WGS-84 degrees (lon -180…180, lat -90…90)');
    }
    const [row] = await db
      .insert(markers)
      .values({
        mapId,
        name: input.name.trim() || 'Point',
        lon,
        lat,
        kind: input.kind?.trim() || 'point',
        color: input.color,
      })
      .returning();
    return row;
  }

  async function removeMarker(mapId: string, markerId: string) {
    const deleted = await db
      .delete(markers)
      .where(and(eq(markers.id, markerId), eq(markers.mapId, mapId)))
      .returning();
    return deleted[0] ?? null;
  }

  async function removeRoute(mapId: string, routeId: string) {
    const deleted = await db
      .delete(routes)
      .where(and(eq(routes.id, routeId), eq(routes.mapId, mapId)))
      .returning();
    return deleted[0] ?? null;
  }

  async function deleteMap(id: string) {
    const deleted = await db.delete(maps).where(eq(maps.id, id)).returning();
    return deleted[0] ?? null;
  }

  async function addRoute(
    mapId: string,
    input: { name: string; coordinates: LonLat[]; color?: string },
  ) {
    const [map] = await db.select().from(maps).where(eq(maps.id, mapId)).limit(1);
    if (!map) return null;
    const coordinates = parseRouteCoordinates(input.coordinates);
    const [row] = await db
      .insert(routes)
      .values({
        mapId,
        name: input.name.trim() || 'Route',
        coordinates: densifyRoute(coordinates),
        color: input.color,
      })
      .returning();
    return row;
  }

  async function listMaps(limit = 20) {
    const rows = await db.select().from(maps).orderBy(desc(maps.updatedAt)).limit(limit);
    return rows.map(publicMap);
  }

  return { createMap, getMap, configureMap, addMarker, removeMarker, addRoute, removeRoute, deleteMap, listMaps };
}

/** Restore one owner-approved export atomically. Conflicts never replace local data. */
export async function restoreMap(db: PostgresJsDatabase, input: unknown) {
  const { legacyMap, uuid: validId } = await import('./engine/compat');
  const data = legacyMap(input);
  if (![...data.markers,...data.routes].every(p => validId.test(p.id))) throw Error('Expected UUIDs');
  return db.transaction(async tx => {
    const {id,title,projection,theme,tier,overlays:o}=data;
    await tx.insert(maps).values({id,title,projection,theme,tier,
      showCities:o.cities,showPhysical:o.physical,showDggs:o.dggs,
      showTissot:o.tissot,showGraticule:o.graticule,showLandmarks:o.landmarks});
    if (data.markers.length) await tx.insert(markers).values(data.markers.map(m=>({...m,mapId:id})));
    if (data.routes.length) await tx.insert(routes).values(data.routes.map(r=>({...r,mapId:id})));
    return mapStore(tx).getMap(id);
  });
}
