/**
 * Who imports a file: counted from the source itself (Vite reads every file
 * under src as text, in development only), so the numbers are never typed by
 * hand. A file counts once however many things it imports from the target.
 * The gallery itself (src/dev) is left out; tests are counted apart.
 */

/** Every source file under src, as text, loaded on first use */
const SOURCES = import.meta.glob(['/src/**/*.{ts,tsx}', '!/src/dev/**'], { query: '?raw', import: 'default' }) as Record<string, () => Promise<string>>;

const IMPORT = /(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)|import\s*['"]([^'"]+)['"]/g;

/** `/src/a/b/c.tsx` without its extension, or an index file as its folder */
function moduleId(path: string): string {
    return path.replace(/\.(tsx?|css)$/, '').replace(/\/index$/, '');
}

/** The module a relative import names, from the file it is in */
function resolve(from: string, spec: string): string | null {
    if (!spec.startsWith('.')) return null;
    const parts = from.split('/').slice(0, -1);
    for (const part of spec.split('/')) {
        if (part === '..') parts.pop();
        else if (part !== '.') parts.push(part);
    }
    return moduleId(parts.join('/'));
}

export type Usage = { files: string[]; tests: string[] };

let texts: Promise<[string, string][]> | null = null;

/** Every source file's path and text, read once */
function sourceTexts(): Promise<[string, string][]> {
    texts ??= Promise.all(Object.entries(SOURCES).map(async ([path, load]) => [path, await load()] as [string, string]));
    return texts;
}

let graph: Promise<Map<string, Set<string>>> | null = null;

/** Module id → the files that import it */
function importGraph(): Promise<Map<string, Set<string>>> {
    graph ??= (async () => {
        const importers = new Map<string, Set<string>>();
        for (const [path, text] of await sourceTexts()) {
            for (const match of text.matchAll(IMPORT)) {
                const target = resolve(path, match[1] ?? match[2] ?? match[3]);
                if (!target) continue;
                if (!importers.has(target)) importers.set(target, new Set());
                importers.get(target)!.add(path);
            }
        }
        return importers;
    })();
    return graph;
}

/** The files that import `file` (a path like src/components/molecules/Notice.tsx) */
export async function usageOf(file: string): Promise<Usage> {
    const importers = (await importGraph()).get(moduleId(`/${file}`)) ?? new Set<string>();
    const all = [...importers].map(p => p.slice(1)).sort();
    return split(all);
}

const isTest = (p: string) => /__tests__\/|\.test\.tsx?$/.test(p);
const split = (paths: string[]): Usage => ({ files: paths.filter(p => !isTest(p)), tests: paths.filter(isTest) });

/** The files whose text matches `pattern` (a class name, a CSS variable): counted, not typed */
export async function filesMatching(pattern: RegExp): Promise<Usage> {
    const plain = new RegExp(pattern.source, pattern.flags.replace('g', ''));
    return split((await sourceTexts()).filter(([, text]) => plain.test(text)).map(([path]) => path.slice(1)).sort());
}

/** Every match of `pattern` (global) across the sources, with the files it is in */
export async function matchesIn(pattern: RegExp): Promise<Map<string, Usage>> {
    const found = new Map<string, string[]>();
    for (const [path, text] of await sourceTexts()) {
        for (const value of new Set([...text.matchAll(pattern)].map(m => m[1] ?? m[0]))) {
            if (!found.has(value)) found.set(value, []);
            found.get(value)!.push(path.slice(1));
        }
    }
    return new Map([...found].map(([value, paths]) => [value, split(paths.sort())]));
}

/** "7 files (+3 tests)" */
export function countText(usage: Usage): string {
    const n = (k: number, word: string) => `${k} ${word}${k === 1 ? '' : 's'}`;
    return `${n(usage.files.length, 'file')}${usage.tests.length ? ` (+${n(usage.tests.length, 'test')})` : ''}`;
}

const loaders = new Map<string, () => Promise<Usage>>();
/** One stable loader per key, for UsageDetails (made once, so its effect runs once) */
export function loaderFor(key: string, load: () => Promise<Usage>): () => Promise<Usage> {
    if (!loaders.has(key)) loaders.set(key, load);
    return loaders.get(key)!;
}
