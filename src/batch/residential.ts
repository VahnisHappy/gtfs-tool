/**
 * Residential demand for the "POI + residential" positional condition.
 *
 *   1. fetchBuildingsComplete: every building=* element in the route's 700 m
 *      query ring, via the backend (filter values ["*"], limit 100 000, the
 *      Overpass endpoint pinned). One whole-route query; if it keeps failing
 *      or reaches the limit, the shape is cut into ≤ 2 km chainage segments
 *      queried one by one. Never truncated: a segment that reaches the limit,
 *      or any query that still fails after its retries, fails the route.
 *      Merged by (type, id); ways/relations are one point at Overpass's center.
 *   2. isResidentialBuilding: definition B — any building=* value except the
 *      clearly non-residential ones in RESIDENTIAL_EXCLUDE (exact match).
 *   3. aggregateResidential: one point per 50 m cell at the centroid of its
 *      buildings, with the cell's building count.
 *   4. buildResidentialSnapshot: frozen_v5 POIs (byte-identical) + residential
 *      cells weighted so residential total weight = POI total weight (50 %).
 */
import { createHash } from 'node:crypto';
import { poiApi, ApiError } from '../services/api';
import type { OsmElementType } from '../services/api';
import { routeQueryRing, filterPOIsNearPath } from '../services/routeArea';
import { cumulativeDistances, haversine, interpolateAlongPath } from '../factory';
import type { Point, POI } from '../types';

export const RESIDENTIAL_LIMIT = 100_000;
export const SEGMENT_M = 2000;
/** Residential aggregation grid (m); 50 m was the first plan, changed to 100 m on 29 Nov 2026 */
export const RESIDENTIAL_CELL_M = 100;

/** Definition A values (tagged residential); all are included under definition B */
export const TAGGED_RESIDENTIAL = ['residential', 'apartments', 'house', 'detached', 'semidetached_house', 'terrace', 'dormitory'] as const;

/**
 * Definition B: building=* values excluded as clearly non-residential (exact,
 * case-sensitive match on the raw tag value). Every other value is included,
 * including building=yes.
 */
export const RESIDENTIAL_EXCLUDE: readonly string[] = [
    // the 39 values of the definition
    'commercial', 'retail', 'industrial', 'office', 'warehouse', 'supermarket', 'kiosk', 'school', 'university', 'college',
    'kindergarten', 'hospital', 'church', 'chapel', 'mosque', 'temple', 'shrine', 'cathedral', 'civic', 'public', 'government',
    'train_station', 'transportation', 'parking', 'garage', 'garages', 'carport', 'hangar', 'barn', 'farm_auxiliary', 'greenhouse',
    'shed', 'roof', 'hut', 'construction', 'service', 'sports_hall', 'stadium', 'hotel',
    // "not a building"
    'no',
    // added after the 30-route value listing (26 Nov 2026)
    'government_office', 'canopy', 'community_group_office', 'power_substation', 'utility', 'clinic', 'bank', 'synagogue',
    'fire_station', 'marketplace', 'allotment_house',
    // remaining values classified as clearly non-residential (29 Nov 2026)
    'ruins', 'storage_tank', 'grandstand', 'village_office', 'storage', 'toilets', 'sports_centre', 'police', 'pumping_station',
    'pavilion', 'library', 'shelter', 'bunker', 'embassy', 'silo', 'religious', 'container', 'tower', 'bridge', 'museum',
    'boathouse', 'guardhouse', 'stable', 'outbuilding', 'demolished', 'hall', 'ship', 'post_office', 'subdistrict_office',
    'power_plant', 'motel', 'public_building', 'mall', 'governor_office', 'military', 'gazebo', 'atrium', 'elevator', 'corridor',
    'social_facility', 'gatehouse', 'townhall', 'pharmacy', 'theatre', 'yes;church', 'passage', 'underpass_entrance',
    'playhouse', 'sauna', 'musalla', 'bandstand', 'glasshouse', 'cowshed', 'manufacture', 'water_works', 'mechanical_lifts',
    'parish_hall', 'tank', 'all8otment_house', 'windmill', 'depot', 'inn', 'cinema', 'substation', 'wagon', 'riding_hall',
    'bakehouse', 'restaurant', 'abandoned', 'building_company', 'laboratory', 'water_tower', 'wayside_chapel', 'concert_hall',
    'railway', 'Float Tank Center', 'gate', 'institution', 'community_centre',
    // Tokyo names-as-values: basements / floors of commercial buildings and school buildings
    '新幸橋ビルディング_地下6f', '日本電子専門学校_12号館内', 'サン九段ビル_地下', '東京家政学院_内', '平田ビル_地下',
];
const EXCLUDE = new Set(RESIDENTIAL_EXCLUDE);

/**
 * Values seen in the 30-route listing that are kept (documentation only — any
 * value not excluded is kept, these were reviewed): residential, or unclear.
 */
export const RESIDENTIAL_REVIEWED_KEPT = {
    residential: ['yes', ...TAGGED_RESIDENTIAL, 'cabin', 'bungalow', 'duplex', 'townhouse', 'Condominium', 'yes;house', 'house;yes', 'manor', 'rectory', 'farm', 'shophouse'],
    unclear: ['block', 'commercial;residential', 'university;apartments', 'historic', 'extension', 'palace', 'monastery', 'ret', 'Wisma Kopatha', 'Bangunan Abdul Razak'],
} as const;

export function isResidentialBuilding(value: string | undefined): boolean {
    return value !== undefined && !EXCLUDE.has(value);
}

export type Building = { type: OsmElementType, id: number, lat: number, lon: number, building: string };

export type BuildingQueryStats = {
    part: string,
    rawCount: number,
    rawTypeCounts: Record<OsmElementType, number>,
    timestampOsmBase: string | null,
    endpoint: string | null,
    fetchedAt: string | null,
    fromCache: boolean | null,
};

export type BuildingFetch = {
    /** Unique (type, id) buildings in the queried rings, before the path filter */
    buildings: Building[],
    mode: 'whole route' | 'segments',
    segmentM: number | null,
    queries: BuildingQueryStats[],
    /** Repeats of the same (type, id) across segment rings */
    duplicates: number,
    /** Messages of the whole-route attempts that led to the segment split */
    wholeRouteFailure: string | null,
};

type Attempt = { retries: number, pauseS: number[], sleep: (ms: number) => Promise<void>, log: (s: string) => void };
const DEFAULT_ATTEMPT: Attempt = { retries: 3, pauseS: [60, 120, 240], sleep: ms => new Promise(r => setTimeout(r, ms)), log: () => {} };

class TruncatedError extends Error {}

/** fetch() network failure or a 5xx from the backend (Overpass unavailable): worth retrying or splitting */
function isServerOrNetworkError(err: unknown): boolean {
    return (err instanceof TypeError && /fetch/i.test(err.message)) || (err instanceof ApiError && err.status >= 500);
}

function closedRing(ring: Point[]): [number, number][] {
    const polygon: [number, number][] = ring.map(v => [v.lng, v.lat]);
    const [a, b] = [polygon[0], polygon[polygon.length - 1]];
    if (a[0] !== b[0] || a[1] !== b[1]) polygon.push([a[0], a[1]]);
    return polygon;
}

/** One backend query for all building=* in the ring; retried on 5xx / network errors, never on truncation */
async function queryBuildings(ring: Point[], part: string, endpoint: string | undefined, attempt: Attempt) {
    for (let i = 0; ; i++) {
        try {
            const res = await poiApi.search(closedRing(ring), [{ key: 'building', values: ['*'] }], { endpoint, fresh: true, limit: RESIDENTIAL_LIMIT });
            if (res.limit !== RESIDENTIAL_LIMIT || res.rawCount === undefined || !res.rawTypeCounts) {
                throw new Error(`backend did not confirm limit ${RESIDENTIAL_LIMIT} (got ${res.limit ?? 'none'}) — restart it with the current code`);
            }
            if (res.truncated || res.rawCount >= RESIDENTIAL_LIMIT) throw new TruncatedError(`${part}: ${res.rawCount} elements for a limit of ${RESIDENTIAL_LIMIT}`);
            if (endpoint && res.source?.endpoint !== endpoint) throw new Error(`${part}: answered by ${res.source?.endpoint}, not the pinned ${endpoint}`);
            const buildings: Building[] = res.items.map(item => {
                if (!item.type) throw new Error(`element ${item.id} has no OSM type — restart the backend with the current code`);
                return { type: item.type, id: item.id, lat: item.lat, lon: item.lon, building: String(item.tags?.building ?? '') };
            });
            const stats: BuildingQueryStats = {
                part, rawCount: res.rawCount, rawTypeCounts: res.rawTypeCounts,
                timestampOsmBase: res.source?.timestampOsmBase ?? null, endpoint: res.source?.endpoint ?? null,
                fetchedAt: res.source?.fetchedAt ?? null, fromCache: res.source?.fromCache ?? null,
            };
            return { buildings, stats };
        } catch (err) {
            const retryable = !(err instanceof TruncatedError) && isServerOrNetworkError(err);
            if (!retryable || i >= attempt.retries) throw err;
            const pause = attempt.pauseS[Math.min(i, attempt.pauseS.length - 1)];
            attempt.log(`[residential] ${part}: ${err instanceof Error ? err.message.slice(0, 120) : String(err)} — retry ${i + 1}/${attempt.retries} in ${pause} s`);
            await attempt.sleep(pause * 1000);
        }
    }
}

/** The shape cut into ⌈L / segmentM⌉ equal chainage pieces (each keeps the shape points inside it) */
export function splitShape(shape: Point[], segmentM: number = SEGMENT_M): Point[][] {
    const cum = cumulativeDistances(shape);
    const L = cum[cum.length - 1];
    const n = Math.max(1, Math.ceil(L / segmentM));
    const out: Point[][] = [];
    for (let k = 0; k < n; k++) {
        const a = (L * k) / n;
        const b = (L * (k + 1)) / n;
        out.push([interpolateAlongPath(shape, cum, a), ...shape.filter((_, i) => cum[i] > a && cum[i] < b), interpolateAlongPath(shape, cum, b)]);
    }
    return out;
}

export async function fetchBuildingsComplete(
    shape: Point[],
    bufferM: number,
    options: { endpoint?: string, attempt?: Partial<Attempt> } = {},
): Promise<BuildingFetch> {
    const attempt = { ...DEFAULT_ATTEMPT, ...options.attempt };
    const parts: { buildings: Building[], stats: BuildingQueryStats }[] = [];
    let mode: BuildingFetch['mode'] = 'whole route';
    let wholeRouteFailure: string | null = null;
    try {
        parts.push(await queryBuildings(routeQueryRing(shape, bufferM), 'whole route', options.endpoint, attempt));
    } catch (err) {
        wholeRouteFailure = err instanceof Error ? err.message : String(err);
        // Only a too-large answer or an unavailable server is fixed by smaller queries; anything else fails at once
        if (!(err instanceof TruncatedError) && !isServerOrNetworkError(err)) throw err;
        mode = 'segments';
        const segments = splitShape(shape);
        attempt.log(`[residential] whole-route query failed (${wholeRouteFailure.slice(0, 120)}) → ${segments.length} segments of ≤ ${SEGMENT_M} m`);
        for (const [k, segment] of segments.entries()) {
            const part = `segment ${k + 1}/${segments.length}`;
            try {
                parts.push(await queryBuildings(routeQueryRing(segment, bufferM), part, options.endpoint, attempt));
            } catch (segErr) {
                throw new Error(`residential fetch failed at ${part}: ${segErr instanceof Error ? segErr.message : String(segErr)}`);
            }
        }
    }
    const seen = new Set<string>();
    const buildings: Building[] = [];
    let duplicates = 0;
    for (const p of parts) {
        for (const b of p.buildings) {
            const key = `${b.type}/${b.id}`;
            if (seen.has(key)) { duplicates++; continue; }
            seen.add(key);
            buildings.push(b);
        }
    }
    return { buildings, mode, segmentM: mode === 'segments' ? SEGMENT_M : null, queries: parts.map(p => p.stats), duplicates, wholeRouteFailure };
}

/** Buildings within `bufferM` of the route path (the same filter as the POIs) */
export function buildingsNearPath(buildings: Building[], shape: Point[], bufferM: number): Building[] {
    const asPoi = buildings.map((b, i) => ({ id: String(i), name: '', categoryLabel: b.building, coordinates: [b.lon, b.lat] as [number, number], weight: 1 }));
    return filterPOIsNearPath(asPoi, shape, bufferM).map(p => buildings[Number(p.id)]);
}

export type ResidentialCell = { ix: number, iy: number, lat: number, lon: number, buildings: number };

/**
 * One cell per `cellM` × `cellM` square of a local equirectangular grid
 * (x = lon · 111 320 · cos(lat0), y = lat · 110 540, cell = ⌊x / cellM⌋, ⌊y / cellM⌋;
 * lat0 = mean latitude of the route shape), placed at the mean lat/lon of its
 * buildings. Sorted by (iy, ix) so the output is deterministic.
 */
export function aggregateResidential(buildings: { lat: number, lon: number }[], cellM: number, lat0: number): ResidentialCell[] {
    const kx = 111_320 * Math.cos((lat0 * Math.PI) / 180);
    const ky = 110_540;
    const cells = new Map<string, ResidentialCell>();
    for (const b of buildings) {
        const ix = Math.floor((b.lon * kx) / cellM);
        const iy = Math.floor((b.lat * ky) / cellM);
        const key = `${ix},${iy}`;
        const c = cells.get(key) ?? { ix, iy, lat: 0, lon: 0, buildings: 0 };
        c.lat += b.lat; c.lon += b.lon; c.buildings++;
        cells.set(key, c);
    }
    return [...cells.values()]
        .map(c => ({ ...c, lat: c.lat / c.buildings, lon: c.lon / c.buildings }))
        .sort((a, b) => a.iy - b.iy || a.ix - b.ix);
}

/** Straight-line distance (m) from each building to its cell's representative point: mean and 95th percentile (nearest rank) */
export function cellDistanceStats(buildings: { lat: number, lon: number }[], cellM: number, lat0: number) {
    const cells = new Map(aggregateResidential(buildings, cellM, lat0).map(c => [`${c.ix},${c.iy}`, c]));
    const kx = 111_320 * Math.cos((lat0 * Math.PI) / 180);
    const ky = 110_540;
    const d = buildings.map(b => {
        const c = cells.get(`${Math.floor((b.lon * kx) / cellM)},${Math.floor((b.lat * ky) / cellM)}`)!;
        return haversine({ lat: b.lat, lng: b.lon }, { lat: c.lat, lng: c.lon });
    }).sort((a, b) => a - b);
    const p95 = d.length === 0 ? null : d[Math.min(d.length - 1, Math.ceil(0.95 * d.length) - 1)];
    return { n: d.length, mean_m: d.length === 0 ? null : d.reduce((s, x) => s + x, 0) / d.length, p95_m: p95, max_m: d.length === 0 ? null : d[d.length - 1] };
}

export const WEIGHT_SCHEME = 'residential total weight = POI total weight per route: each cell weighs (Σ POI weight / N residential buildings) × its building count';

export type ResidentialSnapshot = { text: string, summary: Record<string, unknown> };

/**
 * pois_poi+res.json: the POI snapshot's pois (serialized byte-identically,
 * checked) followed by the residential cells, with one fetch block per source.
 */
export function buildResidentialSnapshot(args: {
    poiText: string,
    poiFrom: string,
    fetched: Omit<BuildingFetch, 'buildings'> & { rawCount: number },
    near: Building[],
    shape: Point[],
    bufferM: number,
    cellM?: number,
    snapshotDate?: string,
}): ResidentialSnapshot {
    const cellM = args.cellM ?? RESIDENTIAL_CELL_M;
    const frozen = JSON.parse(args.poiText) as { pois: POI[], overpass?: unknown, fetch?: { truncated?: boolean } & Record<string, unknown>, poiAreaBufferM?: number };
    if (frozen.fetch?.truncated !== false) throw new Error(`${args.poiFrom}: POI fetch block missing or truncated`);
    if (frozen.poiAreaBufferM !== args.bufferM) throw new Error(`${args.poiFrom}: poiAreaBufferM ${frozen.poiAreaBufferM} ≠ ${args.bufferM}`);
    const residential = args.near.filter(b => isResidentialBuilding(b.building));
    if (residential.length === 0) throw new Error('no residential buildings within the buffer');
    const lat0 = args.shape.reduce((s, p) => s + p.lat, 0) / args.shape.length;
    const cells = aggregateResidential(residential, cellM, lat0);
    const cellDistance = cellDistanceStats(residential, cellM, lat0);
    const poiWeight = frozen.pois.reduce((s, p) => s + p.weight, 0);
    const factor = poiWeight / residential.length;
    const resPois = cells.map(c => ({
        id: `res${cellM}:${c.ix}_${c.iy}`, name: '', categoryLabel: 'residential',
        coordinates: [Number(c.lon.toFixed(7)), Number(c.lat.toFixed(7))] as [number, number],
        weight: factor * c.buildings, buildingCount: c.buildings,
    }));
    const resWeight = resPois.reduce((s, p) => s + p.weight, 0);
    const excludedByValue: Record<string, number> = {};
    const keptByValue: Record<string, number> = {};
    for (const b of args.near) {
        const into = isResidentialBuilding(b.building) ? keptByValue : excludedByValue;
        into[b.building] = (into[b.building] ?? 0) + 1;
    }
    const keptTypeCounts = { node: 0, way: 0, relation: 0 };
    for (const b of residential) keptTypeCounts[b.type]++;
    const osmBases = args.fetched.queries.map(q => q.timestampOsmBase).filter((t): t is string => !!t).sort();
    const residentialBlock = {
        source: 'Overpass building=* (backend filter values ["*"]), ways/relations at their center',
        limit: RESIDENTIAL_LIMIT,
        rawCount: args.fetched.rawCount,
        rawTypeCounts: args.fetched.queries.reduce((acc, q) => {
            for (const t of ['node', 'way', 'relation'] as const) acc[t] += q.rawTypeCounts[t];
            return acc;
        }, { node: 0, way: 0, relation: 0 }),
        truncated: false as const,
        dedupKey: 'type/id',
        duplicates: args.fetched.duplicates,
        mode: args.fetched.mode,
        segmentM: args.fetched.segmentM,
        wholeRouteFailure: args.fetched.wholeRouteFailure,
        queries: args.fetched.queries,
        timestampOsmBase: osmBases.length === 0 ? null : osmBases[0] === osmBases[osmBases.length - 1] ? osmBases[0] : `${osmBases[0]} … ${osmBases[osmBases.length - 1]}`,
        endpoint: [...new Set(args.fetched.queries.map(q => q.endpoint))].join(', '),
        buildingsWithinBuffer: args.near.length,
        definition: 'B: any building=* value except RESIDENTIAL_EXCLUDE (exact match); landuse=residential not used',
        exclude: RESIDENTIAL_EXCLUDE,
        excludedByValue,
        keptByValue,
        residentialBuildings: residential.length,
        keptTypeCounts,
        aggregation: { cellM, rule: 'local equirectangular grid: x = lon·111320·cos(lat0), y = lat·110540, cell = floor(x/cellM), floor(y/cellM); point = mean lat/lon of the cell\'s buildings', lat0, buildingToPointDistance: cellDistance },
        residentialPoints: resPois.length,
        weightScheme: WEIGHT_SCHEME,
        weightFactor: factor,
        poiWeightTotal: poiWeight,
        residentialWeightTotal: resWeight,
        residentialWeightShare: resWeight / (resWeight + poiWeight),
    };
    const out = {
        snapshotDate: args.snapshotDate ?? new Date().toISOString(),
        demandMode: 'poi+res',
        poiAreaBufferM: args.bufferM,
        count: frozen.pois.length + resPois.length,
        overpass: frozen.overpass,
        poiSource: { file: args.poiFrom, sha256: createHash('sha256').update(args.poiText).digest('hex'), pois: frozen.pois.length },
        fetch: { poi: frozen.fetch, residential: residentialBlock },
        pois: [...frozen.pois, ...resPois],
    };
    const text = JSON.stringify(out, null, 1);
    // The POI entries must be the source file's bytes: same serializer, same depth — checked, not assumed
    const start = args.poiText.indexOf('"pois": [');
    const end = args.poiText.lastIndexOf('\n ]');
    const poiBody = args.poiText.slice(start, end);
    if (start < 0 || end < start || !text.includes(`${poiBody},\n  {\n   "id": "res${cellM}:`)) {
        throw new Error(`${args.poiFrom}: the POI entries would not be byte-identical in the new snapshot`);
    }
    return {
        text,
        summary: {
            pois: frozen.pois.length, buildingsWithinBuffer: args.near.length, residentialBuildings: residential.length,
            residentialPoints: resPois.length, weightFactor: factor, residentialWeightShare: residentialBlock.residentialWeightShare,
            mode: args.fetched.mode, queries: args.fetched.queries.length, timestampOsmBase: residentialBlock.timestampOsmBase,
            cellM, cellDistanceMean_m: cellDistance.mean_m, cellDistanceP95_m: cellDistance.p95_m,
        },
    };
}
