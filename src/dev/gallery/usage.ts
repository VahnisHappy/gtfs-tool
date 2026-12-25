/**
 * Who imports a file: counted from the source itself (Vite reads every file
 * under src as text, in development only), so the numbers are never typed by
 * hand. A file counts once however many things it imports from the target.
 * The gallery itself (src/dev) is left out; tests are counted apart.
 */

/** Every source file under src, as text, loaded on first use */
const SOURCES = import.meta.glob(['/src/**/*.{ts,tsx}', '!/src/dev/**'], { query: '?raw', import: 'default' }) as Record<string, () => Promise<string>>;

const IMPORT = /(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g;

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

let graph: Promise<Map<string, Set<string>>> | null = null;

/** Module id → the files that import it */
function importGraph(): Promise<Map<string, Set<string>>> {
    graph ??= (async () => {
        const importers = new Map<string, Set<string>>();
        await Promise.all(Object.entries(SOURCES).map(async ([path, load]) => {
            const text = await load();
            for (const match of text.matchAll(IMPORT)) {
                const target = resolve(path, match[1] ?? match[2]);
                if (!target) continue;
                if (!importers.has(target)) importers.set(target, new Set());
                importers.get(target)!.add(path);
            }
        }));
        return importers;
    })();
    return graph;
}

/** The files that import `file` (a path like src/components/molecules/Notice.tsx) */
export async function usageOf(file: string): Promise<Usage> {
    const importers = (await importGraph()).get(moduleId(`/${file}`)) ?? new Set<string>();
    const all = [...importers].map(p => p.slice(1)).sort();
    const isTest = (p: string) => /__tests__\/|\.test\.tsx?$/.test(p);
    return { files: all.filter(p => !isTest(p)), tests: all.filter(isTest) };
}
