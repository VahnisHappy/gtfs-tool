/* eslint-disable react-refresh/only-export-components -- the default export is the group's
   lazy-loaded map of samples, not a component; the gallery needs no fast refresh */
/**
 * Theme colours and text styles. Every value is read at run time: the tokens
 * from index.css (both themes), the palette from colors.ts, and the counts
 * from the sources (usage.ts), so nothing here is a copy that can go stale.
 */
import { useEffect, useState, type ReactNode } from 'react';
import cssText from '../../../index.css?raw';
import { MAP_THEME, PALETTE, THEME_TOKENS } from '../../../theme/colors';
import { LINK_BUTTON } from '../../../theme/styles';
import { PanelState, State, UsageDetails } from '../Frame';
import { filesMatching, loaderFor, matchesIn, type Usage } from '../usage';
import type { GalleryGroupSamples } from '../galleryContext';

/** The custom properties declared in one top-level block of index.css (`:root`, `.dark`, `@theme inline`) */
function declarations(selector: string): Record<string, string> {
    const start = cssText.indexOf(`\n${selector} {`);
    if (start < 0) return {};
    const body = cssText.slice(start, cssText.indexOf('\n}', start));
    return Object.fromEntries([...body.matchAll(/--([\w-]+):\s*([^;]+);/g)].map(m => [m[1], m[2].trim()]));
}

const ROOT = declarations(':root');
const DARK = { ...ROOT, ...declarations('.dark') };
/** Token → its Tailwind colour names (`--color-field: var(--field-bg)` makes bg-field read --field-bg) */
const TAILWIND: Record<string, string[]> = {};
for (const [name, value] of Object.entries(declarations('@theme inline'))) {
    const token = /^var\(--([\w-]+)\)$/.exec(value)?.[1];
    if (name.startsWith('color-') && token) (TAILWIND[token] ??= []).push(name.slice('color-'.length));
}

/** A value with its var(--…) references filled in from the same theme */
function resolve(value: string, vars: Record<string, string>, depth = 0): string {
    return depth > 5 ? value : value.replace(/var\(--([\w-]+)\)/g, (_, name: string) => resolve(vars[name] ?? '', vars, depth + 1));
}

/** A colour value, as index.css writes them (hex, rgb(), …); 5px and 1.6 are not */
const isColour = (value: string) => /^(#[0-9a-f]{3,8}|rgba?\(|hsla?\(|oklch\(|color-mix\()/i.test(value);

const UTILITY = '(?:bg|text|border(?:-[trblxyse])?|ring(?:-offset)?|outline|fill|stroke|shadow|inset-shadow|divide|accent|caret|placeholder|decoration|from|via|to)';
/** A token in use: a utility of one of its Tailwind names, or the variable itself */
function tokenPattern(token: string): RegExp {
    const names = TAILWIND[token] ?? [];
    const classes = names.length ? `(?<![\\w-])${UTILITY}-(?:${names.join('|')})(?:\\/\\d+)?(?![\\w-])|` : '';
    return new RegExp(`${classes}var\\(--(?:color-)?(?:${[token, ...names].join('|')})\\)`);
}

/** A colour over a checkerboard, so translucent values show as such */
function Swatch({ value }: { value: string }) {
    return (
        <span className="inline-block h-6 w-12 shrink-0 rounded border border-line bg-[image:conic-gradient(var(--line)_25%,transparent_0_50%,var(--line)_0_75%,transparent_0)] bg-size-[8px_8px] align-middle">
            <span className="block size-full rounded-[3px]" style={{ background: value }} />
        </span>
    );
}

function TokenRow({ token }: { token: string }) {
    const light = resolve(ROOT[token], ROOT);
    const dark = resolve(DARK[token], DARK);
    const load = loaderFor(`token ${token}`, () => filesMatching(tokenPattern(token)));
    const colour = isColour(light);
    return (
        <tr className="border-b border-line align-middle">
            <td className="py-1.5 pr-4">
                <code className="text-ink">--{token}</code>
                {TAILWIND[token] && <div className="text-ink-muted">{TAILWIND[token].map(n => `*-${n}`).join(', ')}</div>}
            </td>
            <td className="py-1.5 pr-2">{colour && <Swatch value={light} />}</td>
            <td className="py-1.5 pr-4 font-mono">{ROOT[token]}</td>
            <td className="py-1.5 pr-2">{colour && <Swatch value={dark} />}</td>
            <td className="py-1.5 pr-4 font-mono">{DARK[token] === ROOT[token] ? <span className="text-ink-muted">same</span> : DARK[token]}</td>
            <td className="py-1.5 pr-4">{token in THEME_TOKENS.light ? 'colors.ts' : 'index.css only'}</td>
            <td className="py-1.5"><UsageDetails load={load} label="" /></td>
        </tr>
    );
}

function TokenTable({ tokens }: { tokens: string[] }) {
    return (
        <table className="w-full text-left text-xs text-ink">
            <thead className="text-ink-muted">
                <tr className="border-b border-line">
                    <th className="py-1 pr-4 font-medium">token and Tailwind names</th>
                    <th className="py-1 pr-4 font-medium" colSpan={2}>light (:root)</th>
                    <th className="py-1 pr-4 font-medium" colSpan={2}>dark (.dark)</th>
                    <th className="py-1 pr-4 font-medium">source</th>
                    <th className="py-1 font-medium">used in (.ts, .tsx)</th>
                </tr>
            </thead>
            <tbody>{tokens.map(t => <TokenRow key={t} token={t} />)}</tbody>
        </table>
    );
}

/** Where each palette colour ends up: the tokens and map colours with its value */
function paletteUses(value: string): string[] {
    const uses = [
        ...Object.entries(THEME_TOKENS.light).filter(([, v]) => v === value).map(([k]) => `--${k}`),
        ...Object.entries(THEME_TOKENS.dark).filter(([, v]) => v === value).map(([k]) => `--${k} (dark)`),
    ];
    for (const theme of ['light', 'dark'] as const) {
        for (const [key, entry] of Object.entries(MAP_THEME[theme])) {
            const parts = typeof entry === 'string' ? { '': entry } : entry;
            for (const [part, v] of Object.entries(parts)) if (v === value) uses.push(`map ${theme} ${key}${part ? `.${part}` : ''}`);
        }
    }
    return uses;
}

function PaletteCard({ name, value }: { name: string; value: string }) {
    const load = loaderFor(`palette ${name}`, () => filesMatching(new RegExp(`PALETTE\\.${name}\\b`)));
    const uses = paletteUses(value);
    return (
        <div className="w-60 rounded-lg border border-line bg-panel-solid p-3 text-xs text-ink">
            <div className="mb-2 h-10 rounded border border-line" style={{ background: value }} />
            <p className="font-semibold">{name} <code className="font-normal text-ink-muted">{value}</code></p>
            <p className="mt-1 text-ink-muted">{uses.length ? uses.join(', ') : 'in no token or map colour'}</p>
            <UsageDetails load={load} label={<><code>PALETTE.{name}</code>{' · '}</>} />
        </div>
    );
}

// Literal class names, so Tailwind generates them; sizes it finds but this list lacks get an inline size
const SIZE_CLASS: Record<string, string> = { xs: 'text-xs', sm: 'text-sm', base: 'text-base', lg: 'text-lg', xl: 'text-xl', '2xl': 'text-2xl', '3xl': 'text-3xl' };
const WEIGHT_CLASS: Record<string, string> = { normal: 'font-normal', medium: 'font-medium', semibold: 'font-semibold', bold: 'font-bold' };
const INKS = [
    ['text-ink', 'body text'],
    ['text-ink-muted', 'secondary text, captions'],
    ['text-placeholder', 'placeholders'],
    ['text-primary-ink', 'links'],
    ['text-danger-ink', 'errors'],
] as const;
const INK_CLASS: Record<(typeof INKS)[number][0], string> = {
    'text-ink': 'text-ink', 'text-ink-muted': 'text-ink-muted', 'text-placeholder': 'text-placeholder', 'text-primary-ink': 'text-primary-ink', 'text-danger-ink': 'text-danger-ink',
};

const SIZES = /(?<![\w-])text-(xs|sm|base|lg|xl|[2-9]xl|\[[\d.]+(?:px|rem)\])(?![\w-])/g;
const WEIGHTS = /(?<![\w-])font-(thin|light|normal|medium|semibold|bold|extrabold|black)(?![\w-])/g;

function FamilyRow({ value, usage, render }: { value: string; usage: Usage; render: (value: string) => ReactNode }) {
    const load = loaderFor(`class ${value}`, () => Promise.resolve(usage));
    return (
        <li className="flex items-baseline gap-4">
            <span className="w-64 shrink-0 text-ink">{render(value)}</span>
            <UsageDetails load={load} label={<><code className="text-ink">{value}</code>{' · '}</>} />
        </li>
    );
}

/** The values of one utility family the sources use (found, not listed by hand), most used first */
function Family({ pattern, render }: { pattern: RegExp; render: (value: string) => ReactNode }) {
    const [rows, setRows] = useState<[string, Usage][] | null>(null);
    useEffect(() => {
        let live = true;
        matchesIn(pattern).then(found => {
            if (live) setRows([...found].sort((a, b) => b[1].files.length - a[1].files.length));
        });
        return () => { live = false; };
    }, [pattern]);
    if (!rows) return <p className="text-xs text-ink-muted">counting…</p>;
    return <ul className="space-y-2">{rows.map(([value, usage]) => <FamilyRow key={value} value={value} usage={usage} render={render} />)}</ul>;
}

const SAMPLE = '17 stations are saved';

function sizeSample(value: string) {
    const arbitrary = /^\[(.+)\]$/.exec(value)?.[1];
    return arbitrary
        ? <span style={{ fontSize: arbitrary }}>{SAMPLE}</span>
        : <span className={SIZE_CLASS[value] ?? ''}>{SAMPLE}</span>;
}

/** The global element rules of index.css (h4, label) and the shared link button, as they render */
function Elements() {
    return (
        <div className="space-y-3 text-sm">
            <h4>h4 heading (index.css)</h4>
            <label className="block">label (index.css; 12 px muted inside a panel)</label>
            <p>body text, text-sm</p>
            <p className="text-xs text-ink-muted">caption, text-xs muted</p>
            <button type="button" className={LINK_BUTTON}>LINK_BUTTON (hover or Tab)</button>
            <ul className="space-y-1">
                {INKS.map(([cls, use]) => <li key={cls} className={INK_CLASS[cls]}>{cls}: {use}</li>)}
            </ul>
        </div>
    );
}

const COLOUR_TOKENS = Object.keys(ROOT).filter(t => isColour(resolve(ROOT[t], ROOT)));
const OTHER_TOKENS = Object.keys(ROOT).filter(t => !COLOUR_TOKENS.includes(t));

const samples: GalleryGroupSamples = {
    'theme tokens': () => (
        <>
            <State label="from colors.ts (THEME_TOKENS, checked against index.css by colors.test.ts)">
                <TokenTable tokens={COLOUR_TOKENS.filter(t => t in THEME_TOKENS.light)} />
            </State>
            <State label="glass, panel and field surfaces (index.css only)">
                <TokenTable tokens={COLOUR_TOKENS.filter(t => !(t in THEME_TOKENS.light))} />
            </State>
            <State label="not colours">
                <TokenTable tokens={OTHER_TOKENS} />
            </State>
        </>
    ),
    palette: () => Object.entries(PALETTE).map(([name, value]) => <PaletteCard key={name} name={name} value={value} />),
    'text styles': () => (
        <>
            <State label={`font: ${cssText.match(/--font-sans:\s*([^;]+);/)?.[1] ?? ''}`}>
                <div className="rounded-lg border border-line bg-panel-solid p-4"><Elements /></div>
            </State>
            <PanelState label="the same on a right-hand panel (ink-panel)" padded><Elements /></PanelState>
            <State label="text sizes in use (Tailwind defaults; none set in @theme)">
                <Family pattern={SIZES} render={sizeSample} />
            </State>
            <State label="font weights in use">
                <Family pattern={WEIGHTS} render={w => <span className={`text-sm ${WEIGHT_CLASS[w] ?? ''}`}>{SAMPLE}</span>} />
            </State>
        </>
    ),
};
export default samples;
