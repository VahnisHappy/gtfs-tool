/**
 * One-trip GTFS zips for the batch runner (Node only).
 *
 * Each experiments/routes/*.zip holds one route with one trip and one shape.
 * The trip is taken whatever its direction_id; its shape (shape_pt_sequence
 * order) is the planning route and its stop_times (stop_sequence order) are
 * the real stop visits. A stop_id can be visited twice (out-and-back).
 */

import { inflateRawSync } from 'node:zlib';
import type { Point } from '../types';

// ---------------------------------------------------------------------------
// Zip (stored + deflate, which is what GTFS exporters write)
// ---------------------------------------------------------------------------

/** File name (without folders) → contents */
export function readZip(buffer: Buffer): Map<string, Buffer> {
    // End of central directory: scan back from the end (it may be followed by a comment)
    let eocd = -1;
    for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 22 - 0xffff); i--) {
        if (buffer.readUInt32LE(i) === 0x06054b50) {
            eocd = i;
            break;
        }
    }
    if (eocd < 0) throw new Error('not a zip file (no end of central directory)');

    const entries = buffer.readUInt16LE(eocd + 10);
    let offset = buffer.readUInt32LE(eocd + 16);
    const files = new Map<string, Buffer>();
    for (let n = 0; n < entries; n++) {
        if (buffer.readUInt32LE(offset) !== 0x02014b50) throw new Error('corrupt zip central directory');
        const method = buffer.readUInt16LE(offset + 10);
        const compressedSize = buffer.readUInt32LE(offset + 20);
        const nameLength = buffer.readUInt16LE(offset + 28);
        const extraLength = buffer.readUInt16LE(offset + 30);
        const commentLength = buffer.readUInt16LE(offset + 32);
        const localOffset = buffer.readUInt32LE(offset + 42);
        const name = buffer.toString('utf8', offset + 46, offset + 46 + nameLength);
        offset += 46 + nameLength + extraLength + commentLength;
        if (name.endsWith('/')) continue; // folder

        const localNameLength = buffer.readUInt16LE(localOffset + 26);
        const localExtraLength = buffer.readUInt16LE(localOffset + 28);
        const start = localOffset + 30 + localNameLength + localExtraLength;
        const data = buffer.subarray(start, start + compressedSize);
        let contents: Buffer;
        if (method === 0) contents = Buffer.from(data);
        else if (method === 8) contents = inflateRawSync(data);
        else throw new Error(`zip entry ${name}: unsupported compression method ${method}`);
        files.set(name.split('/').pop()!, contents);
    }
    return files;
}

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

/** RFC 4180 CSV (quoted fields, "" escapes, CRLF/LF, optional BOM) → rows keyed by header */
export function parseCsv(text: string): Record<string, string>[] {
    const rows: string[][] = [];
    let field = '';
    let row: string[] = [];
    let quoted = false;
    const src = text.replace(/^\uFEFF/, '');
    for (let i = 0; i < src.length; i++) {
        const c = src[i];
        if (quoted) {
            if (c === '"' && src[i + 1] === '"') {
                field += '"';
                i++;
            } else if (c === '"') {
                quoted = false;
            } else {
                field += c;
            }
        } else if (c === '"') {
            quoted = true;
        } else if (c === ',') {
            row.push(field);
            field = '';
        } else if (c === '\n' || c === '\r') {
            if (c === '\r' && src[i + 1] === '\n') i++;
            row.push(field);
            rows.push(row);
            row = [];
            field = '';
        } else {
            field += c;
        }
    }
    if (field !== '' || row.length > 0) {
        row.push(field);
        rows.push(row);
    }
    const [header, ...body] = rows.filter(r => !(r.length === 1 && r[0] === ''));
    if (!header) return [];
    const keys = header.map(h => h.trim());
    return body.map(r => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? '').trim()])));
}

// ---------------------------------------------------------------------------
// One-trip route
// ---------------------------------------------------------------------------

export type StopVisit = { stopId: string, stopSequence: number, point: Point };

export type BatchRoute = {
    /** File name without .zip, e.g. "hsl-1831K" */
    name: string,
    routeId: string,
    shortName: string | null,
    /** From trips.txt; null if the column is empty or missing */
    directionId: string | null,
    tripId: string,
    shapeId: string,
    /** agency_name, used as the city label unless config overrides it */
    agencyName: string | null,
    /** The trip's shape in shape_pt_sequence order */
    shape: Point[],
    /** stop_times in stop_sequence order (a stop_id may repeat) */
    visits: StopVisit[],
}

function required(files: Map<string, Buffer>, name: string, route: string): Record<string, string>[] {
    const file = files.get(name);
    if (!file) throw new Error(`${route}: ${name} missing`);
    return parseCsv(file.toString('utf8'));
}

export function loadRouteFromGtfsZip(buffer: Buffer, name: string): BatchRoute {
    const files = readZip(buffer);
    const trips = required(files, 'trips.txt', name);
    if (trips.length !== 1) throw new Error(`${name}: expected exactly 1 trip, found ${trips.length}`);
    const trip = trips[0];
    if (!trip.shape_id) throw new Error(`${name}: trip ${trip.trip_id} has no shape_id`);

    const routes = files.has('routes.txt') ? required(files, 'routes.txt', name) : [];
    const route = routes.find(r => r.route_id === trip.route_id);
    const agencies = files.has('agency.txt') ? required(files, 'agency.txt', name) : [];

    const shape = required(files, 'shapes.txt', name)
        .filter(r => r.shape_id === trip.shape_id)
        .map(r => ({ seq: Number(r.shape_pt_sequence), lat: Number(r.shape_pt_lat), lng: Number(r.shape_pt_lon) }))
        .filter(p => Number.isFinite(p.lat) && Number.isFinite(p.lng))
        .sort((a, b) => a.seq - b.seq)
        .map(({ lat, lng }) => ({ lat, lng }));
    if (shape.length < 2) throw new Error(`${name}: shape ${trip.shape_id} has fewer than 2 points`);

    const stops = new Map(required(files, 'stops.txt', name).map(s => [s.stop_id, s]));
    const visits = required(files, 'stop_times.txt', name)
        .filter(st => st.trip_id === trip.trip_id)
        .map(st => {
            const stop = stops.get(st.stop_id);
            if (!stop) throw new Error(`${name}: stop_times references unknown stop ${st.stop_id}`);
            return {
                stopId: st.stop_id,
                stopSequence: Number(st.stop_sequence),
                point: { lat: Number(stop.stop_lat), lng: Number(stop.stop_lon) },
            };
        })
        .sort((a, b) => a.stopSequence - b.stopSequence);
    if (visits.length === 0) throw new Error(`${name}: trip ${trip.trip_id} has no stop_times`);

    return {
        name,
        routeId: trip.route_id,
        shortName: route?.route_short_name || null,
        directionId: trip.direction_id !== undefined && trip.direction_id !== '' ? trip.direction_id : null,
        tripId: trip.trip_id,
        shapeId: trip.shape_id,
        agencyName: agencies[0]?.agency_name || null,
        shape,
        visits,
    };
}
