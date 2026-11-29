/**
 * Freeze the "POI + residential" demand snapshots (see src/batch/residential.ts).
 *
 *   npx vite-node scripts/prefetchResidential.ts --from frozen_v5 --to frozen_v5_res \
 *       [--root experiments] [--route a,b] [--endpoint <url>] [--rebuild]
 *
 * Per route, under <to>/<route>/:
 *   buildings_raw.json  every building=* element of the query ring(s) as fetched
 *                       (written only after the route's fetch succeeded; an
 *                       existing file is reused, so a rerun resumes)
 *   pois_poi+res.json   <from>'s POIs (byte-identical) + 50 m residential cells,
 *                       built from buildings_raw.json (kept if present unless --rebuild)
 * plus <to>/residential_summary.csv and <to>/progress.log. The Overpass
 * endpoint defaults to the one the route's POI snapshot came from.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { loadRouteFromGtfsZip } from '../src/batch/gtfsZip';
import { installTokenStorage } from '../src/batch/cli';
import {
    buildResidentialSnapshot, buildingsNearPath, fetchBuildingsComplete, RESIDENTIAL_CELL_M, RESIDENTIAL_EXCLUDE, RESIDENTIAL_LIMIT,
    RESIDENTIAL_REVIEWED_KEPT, type Building, type BuildingFetch,
} from '../src/batch/residential';

const argv = process.argv.slice(2);
const flag = (name: string) => {
    const i = argv.indexOf(name);
    if (i < 0) return undefined;
    const v = argv[i + 1];
    if (v === undefined || v.startsWith('--')) throw new Error(`${name} needs a value`);
    return v;
};
const root = resolve(process.cwd(), flag('--root') ?? 'experiments');
const from = flag('--from');
const to = flag('--to');
if (!from || !to || from === to) throw new Error('usage: --from <frozenDir> --to <newDir> (different folders)');
const rebuild = argv.includes('--rebuild');
// Node has no localStorage: the backend token (BATCH_API_TOKEN) goes into the CLI's stand-in
installTokenStorage(process.env.BATCH_API_TOKEN);
const wanted = flag('--route')?.split(',').map(s => s.trim()).filter(Boolean);
mkdirSync(join(root, to), { recursive: true });
const progressLog = join(root, to, 'progress.log');
appendFileSync(progressLog, ''); // fails at once on a read-only folder
const log = (line: string) => {
    const stamped = `${new Date().toISOString()} ${line}`;
    console.log(stamped);
    appendFileSync(progressLog, `${stamped}\n`);
};

const reviewed = new Set<string>([...RESIDENTIAL_EXCLUDE, ...RESIDENTIAL_REVIEWED_KEPT.residential, ...RESIDENTIAL_REVIEWED_KEPT.unclear]);
const routes = readdirSync(join(root, from), { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name).sort()
    .filter(r => !wanted || wanted.includes(r));
if (wanted && routes.length !== wanted.length) throw new Error(`unknown route(s): ${wanted.filter(r => !routes.includes(r)).join(', ')}`);

log(`[residential] ===== ${argv.join(' ')} — ${routes.length} route(s), ${from} → ${to}`);
const summary: Record<string, unknown>[] = [];
const unreviewed: Record<string, number> = {};
const failed: string[] = [];
for (const [k, name] of routes.entries()) {
    const tag = `[residential] ${k + 1}/${routes.length} ${name}`;
    try {
        const dash = name.indexOf('-');
        const route = loadRouteFromGtfsZip(readFileSync(join(root, 'routes', `out_${name.slice(0, dash)}`, `${name.slice(dash + 1)}.zip`)), name);
        const poiFrom = `${from}/${name}/pois_poi.json`;
        const poiText = readFileSync(join(root, poiFrom), 'utf8');
        const poiSnap = JSON.parse(poiText) as { poiAreaBufferM: number, overpass?: { endpoint?: string } };
        const bufferM = poiSnap.poiAreaBufferM;
        const endpoint = flag('--endpoint') ?? poiSnap.overpass?.endpoint;
        const dir = join(root, to, name);
        mkdirSync(dir, { recursive: true });
        const rawPath = join(dir, 'buildings_raw.json');
        let fetched: Omit<BuildingFetch, 'buildings'> & { rawCount: number };
        let buildings: Building[];
        if (existsSync(rawPath)) {
            const raw = JSON.parse(readFileSync(rawPath, 'utf8'));
            buildings = raw.elements.map(([type, id, lat, lon, building]: [Building['type'], number, number, number, string]) => ({ type, id, lat, lon, building }));
            fetched = raw.fetch;
            log(`${tag} | buildings_raw.json present (${buildings.length} buildings, ${fetched.mode}) — not fetched again`);
        } else {
            log(`${tag} | fetching building=* within ${bufferM} m from ${endpoint ?? 'any endpoint'}`);
            const res = await fetchBuildingsComplete(route.shape, bufferM, { endpoint, attempt: { log } });
            buildings = res.buildings;
            fetched = { mode: res.mode, segmentM: res.segmentM, queries: res.queries, duplicates: res.duplicates, wholeRouteFailure: res.wholeRouteFailure, rawCount: buildings.length };
            writeFileSync(rawPath, JSON.stringify({
                snapshotDate: new Date().toISOString(), route: name, bufferM, filter: 'building=*', limit: RESIDENTIAL_LIMIT,
                fetch: fetched, elementFormat: '[type, id, lat, lon, building]',
                elements: buildings.map(b => [b.type, b.id, b.lat, b.lon, b.building]),
            }));
            log(`${tag} | fetched ${buildings.length} buildings (${res.mode}, ${res.queries.length} quer${res.queries.length === 1 ? 'y' : 'ies'}, ` +
                `max ${Math.max(...res.queries.map(q => q.rawCount))} per query, ${res.duplicates} segment duplicates, osm base ${[...new Set(res.queries.map(q => q.timestampOsmBase))].join(', ')})`);
        }
        const near = buildingsNearPath(buildings, route.shape, bufferM);
        for (const b of near) if (!reviewed.has(b.building)) unreviewed[b.building] = (unreviewed[b.building] ?? 0) + 1;
        const outPath = join(dir, 'pois_poi+res.json');
        const prev = existsSync(outPath) ? JSON.parse(readFileSync(outPath, 'utf8')) : null;
        if (prev && !rebuild && prev.fetch.residential.aggregation.cellM === RESIDENTIAL_CELL_M) {
            const r = prev.fetch.residential;
            const dist = r.aggregation.buildingToPointDistance ?? {};
            summary.push({ route: name, pois: prev.poiSource.pois, buildingsWithinBuffer: r.buildingsWithinBuffer, residentialBuildings: r.residentialBuildings, residentialPoints: r.residentialPoints, weightFactor: r.weightFactor, residentialWeightShare: r.residentialWeightShare, mode: r.mode, queries: r.queries.length, timestampOsmBase: r.timestampOsmBase, cellM: r.aggregation.cellM, cellDistanceMean_m: dist.mean_m, cellDistanceP95_m: dist.p95_m });
            log(`${tag} | pois_poi+res.json present — kept (use --rebuild to rebuild it)`);
            continue;
        }
        if (prev) log(`${tag} | rebuilding pois_poi+res.json (was ${prev.fetch.residential.aggregation.cellM} m cells, now ${RESIDENTIAL_CELL_M} m${rebuild ? ', --rebuild' : ''})`);
        const snap = buildResidentialSnapshot({ poiText, poiFrom, fetched, near, shape: route.shape, bufferM });
        writeFileSync(outPath, snap.text);
        summary.push({ route: name, ...snap.summary });
        const s = snap.summary as Record<string, number>;
        log(`${tag} | ${s.pois} POIs + ${s.residentialPoints} residential ${s.cellM} m cells (${s.residentialBuildings}/${s.buildingsWithinBuffer} buildings within ${bufferM} m), ` +
            `factor ${s.weightFactor.toFixed(4)}, residential share ${(100 * s.residentialWeightShare).toFixed(2)} %, building→point mean ${s.cellDistanceMean_m.toFixed(1)} m p95 ${s.cellDistanceP95_m.toFixed(1)} m`);
    } catch (err) {
        failed.push(name);
        log(`${tag} | FAILED: ${err instanceof Error ? err.message : String(err)}`);
    }
}
if (summary.length > 0) {
    const cols = Object.keys(summary[0]);
    const csvPath = join(root, to, 'residential_summary.csv');
    // Keep other routes' rows from an earlier invocation
    const prev = existsSync(csvPath) ? readFileSync(csvPath, 'utf8').trim().split('\n').slice(1).filter(l => !summary.some(s => l.startsWith(`${s.route},`))) : [];
    const lines = [...prev, ...summary.map(s => cols.map(c => String(s[c] ?? '')).join(','))].sort();
    writeFileSync(csvPath, [cols.join(','), ...lines].join('\n') + '\n');
}
log(`[residential] unreviewed building values within the buffer (kept as residential): ${JSON.stringify(unreviewed)}`);
log(`[residential] done: ${routes.length - failed.length} route(s) ok, ${failed.length} failed${failed.length ? `: ${failed.join(', ')}` : ''}`);
process.exit(failed.length > 0 ? 1 : 0);
