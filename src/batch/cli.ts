/**
 * CLI for the batch runner: `npm run batch -- [--route <name>] [--seeds 1,2] [--methods grid-sa,gravity-sa] [--root <dir>]`
 * `--rebuild-csv` only rewrites results.csv from the run JSONs (no runs, no network).
 * `--prefetch` only fetches and freezes every route's POIs (Overpass), no planning.
 * `--only-failed` (alias `--resume`) reruns only routes/runs that are missing or invalid.
 * Every run also appends its log to `--progress-log <path>`, or by default to
 * progress.log in the folder that invocation writes (see defaultProgressLog):
 * the positional config's resultsDir, the --frozen-dir of a prefetch, or
 * results/ for the legacy batch — never a folder the invocation doesn't write,
 * so archived result folders stay untouched. A follow with `tail -f` works.
 * If the log can't be written (e.g. a read-only archive folder), the CLI fails
 * before doing any work.
 * `--experiment positional [--route r] [--seeds 1,2] [--methods uniform,grid-sa,gravity-sa,real] [--s-min 100,150]`
 * runs the positional-accuracy experiment (see positional.ts) into <root>/results_positional;
 * with `--rescore` it only adds z_eval and the real rows to finished runs (no SA);
 * with `--rerun-csv results_rerun.csv` only this invocation's rows are written there (results.csv untouched).
 * `--config config_beta.json` reads another config under <root> (default config_positional.json);
 * the config must set gravityRadiusM and sMins (there is no default);
 * a config with a `betas` list runs the β-sensitivity experiment, `--betas 1,3` overrides that list.
 * `--route` takes one route or a comma-separated list.
 * `--prefetch --frozen-dir frozen_v2 --overpass-endpoint <url> --exclude-copies` freezes one
 * consistent snapshot (fails if timestamp_osm_base spreads > --max-osm-base-spread-min, default 120).
 *
 * Node has no localStorage or IndexedDB: the backend token (BATCH_API_TOKEN,
 * sent as Bearer if set) goes into a localStorage stand-in, and OSRM
 * matrices are cached as files under <root>/cache/osrm.
 */

import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve, join } from 'node:path';
import type { CandidateMethod } from '../types';
import { setMatrixStore } from '../services/walkingDistanceMatrix';
import { createFsMatrixStore } from './fsMatrixStore';
import { CSV_COLUMNS, rebuildResultsCsv, runBatch } from './batchRunner';
import { CANDIDATE_METHODS, METHOD_IDS } from '../constants/methods';
import { BETA_CSV_COLUMNS, DEFAULT_POSITIONAL_CONFIG, POSITIONAL_CSV_COLUMNS, loadPositionalConfig, runPositional } from './positional';
import type { PositionalMethod, PositionalOptions } from './positional';
import type { BatchOptions } from './batchRunner';

export function parseArgs(argv: string[], cwd: string): BatchOptions & { rebuildCsv: boolean } {
    const value = (flag: string) => {
        const i = argv.indexOf(flag);
        if (i < 0) return undefined;
        const v = argv[i + 1];
        if (v === undefined || v.startsWith('--')) throw new Error(`${flag} needs a value`);
        return v;
    };
    const list = (flag: string) => value(flag)?.split(',').map(s => s.trim()).filter(Boolean);

    const seeds = list('--seeds')?.map(Number);
    if (seeds?.some(s => !Number.isInteger(s))) throw new Error('--seeds must be integers, e.g. --seeds 1,2,3');
    const methods = list('--methods');
    if (methods?.some(m => !(CANDIDATE_METHODS as readonly string[]).includes(m))) throw new Error(`--methods takes ${CANDIDATE_METHODS.join(', ')}`);

    return {
        root: resolve(cwd, value('--root') ?? 'experiments'),
        route: value('--route'),
        seeds,
        methods: methods as CandidateMethod[] | undefined,
        rebuildCsv: argv.includes('--rebuild-csv'),
        prefetch: argv.includes('--prefetch'),
        frozenDir: value('--frozen-dir'),
        overpassEndpoint: value('--overpass-endpoint'),
        maxOsmBaseSpreadMin: value('--max-osm-base-spread-min') !== undefined ? Number(value('--max-osm-base-spread-min')) : undefined,
        excludeCopies: argv.includes('--exclude-copies'),
        onlyFailed: argv.includes('--only-failed') || argv.includes('--resume'),
    };
}

/** In-memory localStorage holding only the auth token */
export function installTokenStorage(token: string | undefined) {
    const store = new Map<string, string>(token ? [['token', token]] : []);
    (globalThis as { localStorage?: unknown }).localStorage = {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, String(v)),
        removeItem: (k: string) => void store.delete(k),
        clear: () => store.clear(),
    };
}

/** Options of `--experiment positional` */
export function parsePositionalArgs(argv: string[], cwd: string): PositionalOptions {
    const value = (flag: string) => {
        const i = argv.indexOf(flag);
        if (i < 0) return undefined;
        const v = argv[i + 1];
        if (v === undefined || v.startsWith('--')) throw new Error(`${flag} needs a value`);
        return v;
    };
    const numbers = (flag: string) => {
        const list = value(flag)?.split(',').map(s => Number(s.trim()));
        if (list?.some(n => !Number.isFinite(n))) throw new Error(`${flag} takes numbers, e.g. ${flag} 1,2`);
        return list;
    };
    const methods = value('--methods')?.split(',').map(s => s.trim()).filter(Boolean);
    const positionalMethods: readonly string[] = [...METHOD_IDS, 'real'];
    if (methods?.some(m => !positionalMethods.includes(m))) throw new Error(`--methods takes ${positionalMethods.join(', ')}`);
    return {
        root: resolve(cwd, value('--root') ?? 'experiments'),
        configFile: value('--config'),
        route: value('--route'),
        betas: numbers('--betas'),
        seeds: numbers('--seeds'),
        sMins: numbers('--s-min'),
        methods: methods as PositionalMethod[] | undefined,
        rescore: argv.includes('--rescore'),
        rerunCsv: value('--rerun-csv'),
    };
}

/** The positional config's resultsDir and whether it is a β-sensitivity config (default config if the file is absent) */
export function positionalConfigInfo(root: string, configFile = 'config_positional.json'): { resultsDir: string, betaMode: boolean } {
    const path = join(root, configFile);
    const cfg = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) as { resultsDir?: string, betas?: unknown } : {};
    return { resultsDir: cfg.resultsDir ?? DEFAULT_POSITIONAL_CONFIG.resultsDir, betaMode: cfg.betas !== undefined };
}

/** Also append everything written to the console to `path` (timestamped, colours stripped) */
export function mirrorConsoleTo(path: string): void {
    mkdirSync(dirname(path), { recursive: true });
    const write = (level: string, args: unknown[]) => {
        const text = args.map(a => (a instanceof Error ? a.stack ?? a.message : typeof a === 'string' ? a : JSON.stringify(a))).join(' ');
        // eslint-disable-next-line no-control-regex
        appendFileSync(path, `${new Date().toISOString()} ${level}${text.replace(/\u001b\[[0-9;]*m/g, '')}\n`);
    };
    for (const [method, level] of [['log', ''], ['info', ''], ['warn', 'WARN '], ['error', 'ERROR ']] as const) {
        const original = console[method].bind(console);
        console[method] = (...args: unknown[]) => {
            original(...args);
            try {
                write(level, args);
            } catch {
                // the progress log is best effort
            }
        };
    }
}

/**
 * progress.log in the folder this invocation writes: the positional config's
 * resultsDir (--experiment positional), the --frozen-dir (--prefetch, default
 * 'frozen'), or results/ (legacy batch and --rebuild-csv).
 */
export function defaultProgressLog(argv: string[], root: string, resultsDir: string): string {
    const flag = (name: string) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : undefined);
    if (argv.includes('--experiment')) return join(root, resultsDir, 'progress.log');
    if (argv.includes('--prefetch')) return join(root, flag('--frozen-dir') ?? 'frozen', 'progress.log');
    return join(root, 'results', 'progress.log');
}

export async function main(argv: string[] = process.argv.slice(2)): Promise<number> {
    const flag = (name: string) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : undefined);
    const root = resolve(process.cwd(), flag('--root') ?? 'experiments');
    // A config without its required values fails here, before any folder or log is created
    if (flag('--experiment') === 'positional') loadPositionalConfig(root, flag('--config'));
    const configInfo = positionalConfigInfo(root, flag('--config'));
    const progressLog = resolve(process.cwd(), flag('--progress-log') ?? defaultProgressLog(argv, root, configInfo.resultsDir));
    // Fail before any work if the log can't be written (e.g. an archived, read-only results folder)
    mkdirSync(dirname(progressLog), { recursive: true });
    appendFileSync(progressLog, '');
    mirrorConsoleTo(progressLog);
    console.log(`[batch] ===== ${argv.join(' ') || '(no arguments)'} — progress log ${progressLog}`);

    if (argv.includes('--experiment')) {
        const experiment = argv[argv.indexOf('--experiment') + 1];
        if (experiment !== 'positional') throw new Error(`unknown --experiment ${experiment} (known: positional)`);
        const options = parsePositionalArgs(argv, process.cwd());
        installTokenStorage(process.env.BATCH_API_TOKEN);
        setMatrixStore(createFsMatrixStore(join(options.root, 'cache', 'osrm')));
        console.log(`[positional] root ${options.root}`);
        console.log(`[positional] config ${options.configFile ?? 'config_positional.json'}`);
        console.log(`[positional] CSV columns: ${(configInfo.betaMode ? BETA_CSV_COLUMNS : POSITIONAL_CSV_COLUMNS).join(',')}`);
        const summary = await runPositional(options);
        return summary.failedRoutes.length > 0 && summary.computed + summary.skipped === 0 ? 1 : 0;
    }
    const options = parseArgs(argv, process.cwd());
    if (options.rebuildCsv) {
        const rows = rebuildResultsCsv(options.root);
        console.log(`[batch] rebuilt results.csv: ${rows.length} rows from ${join(options.root, 'results', 'runs')}`);
        return 0;
    }
    installTokenStorage(process.env.BATCH_API_TOKEN);
    setMatrixStore(createFsMatrixStore(join(options.root, 'cache', 'osrm')));

    console.log(`[batch] root ${options.root}`);
    console.log(`[batch] CSV columns: ${CSV_COLUMNS.join(',')}`);
    const summary = await runBatch(options);
    // Fail only if every attempted route failed
    if (options.prefetch) return summary.failedRoutes.length > 0 && !summary.prefetched ? 1 : 0;
    return summary.failedRoutes.length > 0 && summary.computed + summary.skipped === 0 ? 1 : 0;
}
