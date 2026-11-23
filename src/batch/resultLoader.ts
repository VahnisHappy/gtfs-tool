/**
 * Loading result files (run JSONs and results CSVs). Results written before
 * the method rename use the old ids 'baseline' and 'gravity'; this loader
 * maps them to 'grid-sa' and 'gravity-sa' so old results still load. These
 * aliases exist ONLY here — writers always use the ids in constants/methods.ts.
 */

import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { parseCsv } from './gtfsZip';

/** Old method id → current id */
const LEGACY_METHOD_ALIASES: Readonly<Record<string, string>> = {
    baseline: 'grid-sa',
    gravity: 'gravity-sa',
    'gravity+fill': 'gravity-sa+fill',
};

/** Old column name → current name */
const LEGACY_COLUMN_ALIASES: Readonly<Record<string, string>> = {
    s_min_feasible_baseline: 's_min_feasible_grid_sa',
    s_min_feasible_gravity: 's_min_feasible_gravity_sa',
};

/** Row fields that hold a method id */
const METHOD_FIELDS = ['method', 'method_used', 'methodUsed', 'methodRequested'];

export function normalizeMethodId<T>(value: T): T {
    return (typeof value === 'string' && value in LEGACY_METHOD_ALIASES ? LEGACY_METHOD_ALIASES[value] : value) as T;
}

/** A result row with legacy column names and method ids mapped to the current ones */
export function normalizeResultRow<T extends Record<string, unknown>>(row: T): T {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(row)) out[LEGACY_COLUMN_ALIASES[key] ?? key] = value;
    for (const field of METHOD_FIELDS) if (field in out) out[field] = normalizeMethodId(out[field]);
    return out as T;
}

/** A run JSON (with a `row`, and optionally a `config` naming the method), normalized */
export function readRunFile<T extends { row: Record<string, unknown> }>(path: string): T {
    const run = JSON.parse(readFileSync(path, 'utf8')) as T & { config?: Record<string, unknown> };
    run.row = normalizeResultRow(run.row);
    if (run.config && 'method' in run.config) run.config.method = normalizeMethodId(run.config.method);
    return run;
}

/**
 * The run file for `path`, or the same run saved under its pre-rename name
 * (method id as a `_`-separated token of the file name); null if neither exists.
 */
export function resolveRunFile(path: string): string | null {
    if (existsSync(path)) return path;
    const name = basename(path);
    for (const [legacy, current] of Object.entries(LEGACY_METHOD_ALIASES)) {
        const token = new RegExp(`(^|_)${current.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=_|\\.json$)`);
        if (!token.test(name)) continue;
        const legacyPath = join(dirname(path), name.replace(token, `$1${legacy}`));
        if (existsSync(legacyPath)) return legacyPath;
    }
    return null;
}

/** A results CSV, normalized (old CSVs with 'baseline'/'gravity' rows load as Grid-SA/Gravity-SA) */
export function loadResultsCsv(path: string): Record<string, string>[] {
    return parseCsv(readFileSync(path, 'utf8')).map(row => normalizeResultRow(row));
}
