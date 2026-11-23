/**
 * File-system OSRM matrix cache for Node (no IndexedDB there):
 * <dir>/<sha256(key)>.json. Infinity cells (pairs beyond the cutoff) are
 * written as null and read back as Infinity. Failures are logged, never thrown.
 */

import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import type { MatrixResult, MatrixStore } from '../services/walkingDistanceMatrix';

export function createFsMatrixStore(dir: string): MatrixStore {
    const file = (key: string) => join(dir, `${createHash('sha256').update(key).digest('hex')}.json`);
    return {
        name: 'file cache',
        async get(key) {
            try {
                const path = file(key);
                if (!existsSync(path)) return null;
                const data = JSON.parse(readFileSync(path, 'utf8')) as MatrixResult & { matrix: (number | null)[][] };
                return { ...data, matrix: data.matrix.map(row => row.map(d => (d === null ? Infinity : d))) };
            } catch (err) {
                console.warn(`[batch] matrix cache read failed: ${String(err)}`);
                return null;
            }
        },
        async put(key, result) {
            try {
                mkdirSync(dir, { recursive: true });
                writeFileSync(file(key), JSON.stringify(result, (_k, v) => (v === Infinity ? null : v)));
            } catch (err) {
                console.warn(`[batch] matrix cache write failed: ${String(err)}`);
            }
        },
        async clear() {
            if (!existsSync(dir)) return;
            for (const f of readdirSync(dir)) if (f.endsWith('.json')) rmSync(join(dir, f));
        },
    };
}
