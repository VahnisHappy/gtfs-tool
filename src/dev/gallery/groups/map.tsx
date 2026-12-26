/* eslint-disable react-refresh/only-export-components -- the default export is the group's
   lazy-loaded map of samples, not a component; the gallery needs no fast refresh */
/**
 * The planner's map. The POI dots, the A and B pins and the route line are
 * Mapbox layers, which only draw inside a real map (that needs a token and
 * tiles: API calls), so they are drawn here as SVG from the same values the
 * layers read: sizes from theme/mapMarkers.ts, colours from MAP_THEME
 * (theme/colors.ts) and poiCategoryColor (data/index.ts). The real stop is the
 * map's own image (drawStopIcon), the planned stations the real StopShapeIcon,
 * and the editor's stop StopMarker's classes (theme/styles.ts).
 *
 * The backgrounds are approximations of the three Mapbox styles (land, water,
 * a park, roads); they are not app colours.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import PlannerAreaPoisStep from '../../../components/organisms/planner/PlannerAreaPoisStep';
import PlannerStep from '../../../components/organisms/planner/PlannerStep';
import StopShapeIcon from '../../../components/atoms/StopShapeIcon';
import { poi_categories } from '../../../data';
import { poiCategoryColor, poiCategoryLabel } from '../../../services/planner/poiCategories';
import { drawStopIcon } from '../../../services/stopIcons';
import { MAP_THEME, PALETTE } from '../../../theme/colors';
import { ANCHOR_PIN, PLAN_LINES, POI_DOT, REAL_STOP_ICON_SIZE, STATION_HIGHLIGHT, STATION_ICON_SIZE, atZoom } from '../../../theme/mapMarkers';
import { STOP_MARKER_HIT_AREA, stopMarkerDotClass } from '../../../theme/styles';
import { noop, useGalleryDark, type GalleryGroupSamples } from '../galleryContext';
import { PanelState, State } from '../Frame';

type Backdrop = { id: string; label: string; dark: boolean; land: string; water: string; park: string; road: string; roadEdge: string };

/** Close to the light-v11, streets-v12 and dark-v11 map styles (approximate; the streets and light styles use the light map colours) */
const BACKDROPS: Backdrop[] = [
    { id: 'light', label: 'light map (approximate)', dark: false, land: '#f5f5f3', water: '#cdd6d9', park: '#e3ecdc', road: '#ffffff', roadEdge: '#e2e2e0' },
    { id: 'streets', label: 'streets map (approximate)', dark: false, land: '#f2efe9', water: '#8ccfee', park: '#cde6bd', road: '#ffffff', roadEdge: '#dcd6cc' },
    { id: 'dark', label: 'dark map (approximate)', dark: true, land: '#2e2e2e', water: '#1c1e20', park: '#2c332c', road: '#454545', roadEdge: '#3a3a3a' },
];

/** A map-like box: land, water, a park and a few roads behind absolutely placed markers */
function MapBox({ backdrop, width, height, children }: { backdrop: Backdrop; width: number; height: number; children: ReactNode }) {
    const b = backdrop;
    return (
        <div className="relative overflow-hidden rounded-lg border border-line" style={{ width, height, background: b.land }}>
            <svg aria-hidden="true" width={width} height={height} className="absolute inset-0">
                <path d={`M0 ${height * 0.78} C ${width * 0.3} ${height * 0.7}, ${width * 0.55} ${height * 0.95}, ${width} ${height * 0.82} L ${width} ${height} L 0 ${height} Z`} fill={b.water} />
                <rect x={width * 0.62} y={height * 0.08} width={width * 0.26} height={height * 0.3} rx={6} fill={b.park} />
                {[`M0 ${height * 0.3} L ${width} ${height * 0.42}`, `M${width * 0.35} 0 L ${width * 0.42} ${height}`, `M${width * 0.75} 0 L ${width * 0.7} ${height * 0.7}`].map(d => (
                    <g key={d}>
                        <path d={d} stroke={b.roadEdge} strokeWidth={9} fill="none" />
                        <path d={d} stroke={b.road} strokeWidth={7} fill="none" />
                    </g>
                ))}
            </svg>
            {children}
        </div>
    );
}

/** Centred on (x, y), as Mapbox centres circles, symbols and centre-anchored markers */
function At({ x, y, z = 0, children }: { x: number; y: number; z?: number; children: ReactNode }) {
    return <div className="absolute flex -translate-x-1/2 -translate-y-1/2" style={{ left: x, top: y, zIndex: z }}>{children}</div>;
}

/** A POI dot as the circle layer draws it: fill to the radius, the rim outside it, both at the dot's opacity */
function PoiDot({ category, dark, faded = false, zoom }: { category: string; dark: boolean; faded?: boolean; zoom: number }) {
    const r = atZoom(POI_DOT.radius, zoom);
    const rim = atZoom(POI_DOT.rim, zoom);
    const size = 2 * (r + rim);
    const opacity = faded ? POI_DOT.opacity.faded : POI_DOT.opacity.full;
    return (
        <svg aria-hidden="true" width={size} height={size} className="block">
            <circle cx={size / 2} cy={size / 2} r={r} fill={poiCategoryColor(category, dark)} fillOpacity={opacity} />
            <circle cx={size / 2} cy={size / 2} r={r + rim / 2} fill="none" stroke={PALETTE.white} strokeWidth={rim} strokeOpacity={opacity} />
        </svg>
    );
}

/** An A or B pin as its two layers draw it (the map's letter font is Mapbox's DIN Pro Bold; Arial here) */
function AnchorPin({ letter, dark }: { letter: 'A' | 'B'; dark: boolean }) {
    const { anchor } = MAP_THEME[dark ? 'dark' : 'light'];
    const size = 2 * (ANCHOR_PIN.radius + ANCHOR_PIN.outline);
    return (
        <svg aria-hidden="true" width={size} height={size} className="block">
            <circle cx={size / 2} cy={size / 2} r={ANCHOR_PIN.radius} fill={anchor.fill} />
            <circle cx={size / 2} cy={size / 2} r={ANCHOR_PIN.radius + ANCHOR_PIN.outline / 2} fill="none" stroke={anchor.outline} strokeWidth={ANCHOR_PIN.outline} />
            <text x="50%" y="50%" dominantBaseline="central" textAnchor="middle" fontSize={ANCHOR_PIN.letterSize} fontWeight="bold" fontFamily="Arial, sans-serif" fill={anchor.text}>{letter}</text>
        </svg>
    );
}

/** A real (imported GTFS) stop: the map's own image, drawn at 2x and shown at its size */
function RealStop({ dark }: { dark: boolean }) {
    const ref = useRef<HTMLCanvasElement>(null);
    useEffect(() => {
        const image = drawStopIcon({ ...MAP_THEME[dark ? 'dark' : 'light'].realStop, size: REAL_STOP_ICON_SIZE });
        const canvas = ref.current;
        if (!image || !canvas) return;
        canvas.width = image.width;
        canvas.height = image.height;
        canvas.getContext('2d')?.putImageData(image, 0, 0);
    }, [dark]);
    return <canvas ref={ref} aria-hidden="true" className="block" style={{ width: REAL_STOP_ICON_SIZE, height: REAL_STOP_ICON_SIZE }} />;
}

/** A planned station (the real marker), with the highlight ring under it when its row is hovered */
function Station({ kind, n, highlighted = false, dark }: { kind: 'gravity' | 'grid'; n: number; highlighted?: boolean; dark: boolean }) {
    const fill = MAP_THEME[dark ? 'dark' : 'light'][kind].fill;
    const ring = 2 * (STATION_HIGHLIGHT.radius + STATION_HIGHLIGHT.outline);
    return (
        <span className="relative flex items-center justify-center">
            {highlighted && (
                <svg aria-hidden="true" width={ring} height={ring} className="absolute">
                    <circle cx={ring / 2} cy={ring / 2} r={STATION_HIGHLIGHT.radius} fill={fill} fillOpacity={STATION_HIGHLIGHT.fillOpacity} />
                    <circle cx={ring / 2} cy={ring / 2} r={STATION_HIGHLIGHT.radius + STATION_HIGHLIGHT.outline / 2} fill="none" stroke={fill} strokeWidth={STATION_HIGHLIGHT.outline} />
                </svg>
            )}
            <StopShapeIcon kind={kind} size={STATION_ICON_SIZE}>{n}</StopShapeIcon>
        </span>
    );
}

/** The editor's own stop: StopMarker's hit area and dot */
function EditorStop({ selected = false, draggable = false }: { selected?: boolean; draggable?: boolean }) {
    return <div className={STOP_MARKER_HIT_AREA}><div className={stopMarkerDotClass(selected, draggable)} /></div>;
}

/** A caption in the map's label colour, so it reads on that background */
function MapCaption({ dark, children }: { dark: boolean; children: ReactNode }) {
    return <span className="mt-1 block text-center text-[11px] leading-tight" style={{ color: MAP_THEME[dark ? 'dark' : 'light'].label.text }}>{children}</span>;
}

// ---- POI category selector -------------------------------------------------------------------

const COUNTS = [
    { category: 'sustenance', count: 142 },
    { category: 'transportation', count: 61 },
    { category: 'education', count: 38 },
    { category: 'healthcare', count: 24 },
    { category: 'financial', count: 17 },
    { category: 'public service', count: 12 },
    { category: 'entertainment', count: 9 },
];
const ALL = COUNTS.map(c => c.category);

/** The real step, with its choices kept here so the chips respond to clicks */
function PoiSelector({ label, counts = COUNTS, selected: initialSelected, priority: initialPriority = [] }: { label: string; counts?: typeof COUNTS; selected: string[]; priority?: string[] }) {
    const dark = useGalleryDark();
    const [selected, setSelected] = useState(initialSelected);
    const [priority, setPriority] = useState(initialPriority);
    return (
        <PanelState label={label}>
            <PlannerStep id={`g-pois-${label}`} title="area & POIs">
                <PlannerAreaPoisStep
                    step="drawn" pointCount={5} loaded status="done" failure={null} startedAt={null}
                    counts={counts} selected={selected} priority={priority} dark={dark}
                    onDraw={noop} onScan={noop} onClearCorners={noop} onRedraw={noop} onCancel={noop} onRetry={noop}
                    onSelectedChange={setSelected}
                    onTogglePriority={c => setPriority(p => (p.includes(c) ? p.filter(x => x !== c) : [...p, c]))}
                />
            </PlannerStep>
        </PanelState>
    );
}

const LONGEST = [...poi_categories].sort((a, b) => b.label.length - a.label.length)[0];

// ---- dots and markers ------------------------------------------------------------------------

const ZOOMS = [12, 15, 17];

function DotsOn({ backdrop }: { backdrop: Backdrop }) {
    const dark = backdrop.dark;
    const cols = ZOOMS.flatMap(zoom => [{ zoom, faded: false }, { zoom, faded: true }]);
    const rowH = 30;
    const colW = 72;
    const left = 190;
    return (
        <State label={backdrop.label}>
            <MapBox backdrop={backdrop} width={left + cols.length * colW + 10} height={40 + poi_categories.length * rowH}>
                {cols.map(({ zoom, faded }, i) => (
                    <At key={`${zoom}${faded}`} x={left + i * colW + colW / 2} y={16}>
                        <MapCaption dark={dark}>z{zoom} {faded ? 'faded' : 'normal'}</MapCaption>
                    </At>
                ))}
                {poi_categories.map((c, row) => (
                    <div key={c.id}>
                        <div className="absolute left-3 -translate-y-1/2" style={{ top: 40 + row * rowH + rowH / 2 }}>
                            <MapCaption dark={dark}>{poiCategoryLabel(c.id)}</MapCaption>
                        </div>
                        {cols.map(({ zoom, faded }, i) => (
                            <At key={`${zoom}${faded}`} x={left + i * colW + colW / 2} y={40 + row * rowH + rowH / 2}>
                                <PoiDot category={c.id} dark={dark} faded={faded} zoom={zoom} />
                            </At>
                        ))}
                    </div>
                ))}
            </MapBox>
        </State>
    );
}

// ---- POI colours ------------------------------------------------------------------------------

/** Colour-vision deficiencies (Machado et al. 2009, full severity), applied in linear RGB as SVG filters do by default */
const VISION = [
    { id: 'normal', matrix: null },
    { id: 'protan', matrix: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998] },
    { id: 'deutan', matrix: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.011820, 0.042940, 0.968881] },
    { id: 'tritan', matrix: [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.303900] },
] as const;

function VisionFilters() {
    return (
        <svg aria-hidden="true" width={0} height={0} className="absolute">
            <defs>
                {VISION.filter(v => v.matrix).map(v => (
                    <filter key={v.id} id={`g-vision-${v.id}`} colorInterpolationFilters="linearRGB">
                        <feColorMatrix type="matrix" values={[0, 1, 2].map(r => `${v.matrix!.slice(r * 3, r * 3 + 3).join(' ')} 0 0`).join(' ') + ' 0 0 0 1 0'} />
                    </filter>
                ))}
            </defs>
        </svg>
    );
}

/** WCAG contrast of two #rrggbb colours */
function contrastOf(a: string, b: string): number {
    const lum = (hex: string) => {
        const [r, g, bl] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
    };
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
}

/** Every category's colour on one backdrop: its value, contrast on the land, and its dot as each kind of colour vision sees it */
function ColoursOn({ backdrop }: { backdrop: Backdrop }) {
    const dark = backdrop.dark;
    const rowH = 30, colW = 64, left = 330;
    return (
        <State label={backdrop.label}>
            <MapBox backdrop={backdrop} width={left + VISION.length * colW + 10} height={40 + poi_categories.length * rowH}>
                {VISION.map((v, i) => (
                    <At key={v.id} x={left + i * colW + colW / 2} y={16}><MapCaption dark={dark}>{v.id}</MapCaption></At>
                ))}
                {poi_categories.map((c, row) => {
                    const colour = poiCategoryColor(c.id, dark);
                    const ratio = contrastOf(colour, backdrop.land);
                    const y = 40 + row * rowH + rowH / 2;
                    return (
                        <div key={c.id}>
                            <div className="absolute left-3 flex -translate-y-1/2 gap-3 font-mono" style={{ top: y }}>
                                <MapCaption dark={dark}><span className="inline-block w-40 text-left font-sans">{poiCategoryLabel(c.id)}</span></MapCaption>
                                <MapCaption dark={dark}>{colour}</MapCaption>
                                <MapCaption dark={dark}>{ratio.toFixed(2)}:1{ratio < 3 ? ' ✗' : ''}</MapCaption>
                            </div>
                            {VISION.map((v, i) => (
                                <At key={v.id} x={left + i * colW + colW / 2} y={y}>
                                    <div style={v.matrix ? { filter: `url(#g-vision-${v.id})` } : undefined}>
                                        <PoiDot category={c.id} dark={dark} zoom={17} />
                                    </div>
                                </At>
                            ))}
                        </div>
                    );
                })}
            </MapBox>
        </State>
    );
}

const MARKERS: { label: string; render: (dark: boolean) => ReactNode }[] = [
    { label: 'Gravity-SA 7', render: dark => <Station kind="gravity" n={7} dark={dark} /> },
    { label: 'Gravity-SA 17', render: dark => <Station kind="gravity" n={17} dark={dark} /> },
    { label: 'Grid-SA 7', render: dark => <Station kind="grid" n={7} dark={dark} /> },
    { label: 'Grid-SA 17', render: dark => <Station kind="grid" n={17} dark={dark} /> },
    { label: 'row hovered', render: dark => <Station kind="gravity" n={4} highlighted dark={dark} /> },
    { label: 'real stop', render: dark => <RealStop dark={dark} /> },
    { label: 'editor stop', render: () => <EditorStop /> },
    { label: 'selected', render: () => <EditorStop selected /> },
    { label: 'selected, draggable', render: () => <EditorStop selected draggable /> },
    { label: 'A', render: dark => <AnchorPin letter="A" dark={dark} /> },
    { label: 'B', render: dark => <AnchorPin letter="B" dark={dark} /> },
];

function MarkersOn({ backdrop }: { backdrop: Backdrop }) {
    const colW = 76;
    return (
        <State label={backdrop.label}>
            <MapBox backdrop={backdrop} width={MARKERS.length * colW + 10} height={96}>
                {MARKERS.map((m, i) => (
                    <div key={m.label}>
                        <At x={10 + i * colW + colW / 2} y={34}>{m.render(backdrop.dark)}</At>
                        <At x={10 + i * colW + colW / 2} y={72}><MapCaption dark={backdrop.dark}>{m.label}</MapCaption></At>
                    </div>
                ))}
            </MapBox>
        </State>
    );
}

// ---- a crowded map ---------------------------------------------------------------------------

/** The same pseudo-random scene every time (a small linear congruential generator) */
function seeded(seed: number) {
    let s = seed;
    return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
}

const W = 460;
const H = 320;
const ROUTE: [number, number][] = [[30, 250], [110, 205], [170, 190], [230, 150], [300, 130], [360, 90], [430, 60]];

/** A point along the route, t from 0 to 1 (by segment, close enough here) */
function along(t: number): [number, number] {
    const f = t * (ROUTE.length - 1);
    const i = Math.min(Math.floor(f), ROUTE.length - 2);
    const k = f - i;
    return [ROUTE[i][0] + k * (ROUTE[i + 1][0] - ROUTE[i][0]), ROUTE[i][1] + k * (ROUTE[i + 1][1] - ROUTE[i][1])];
}

const random = seeded(7);
const SCENE_DOTS = Array.from({ length: 70 }, () => {
    const [x, y] = along(random());
    const spread = random() < 0.75 ? 34 : 110;
    const dx = (random() - 0.5) * spread * 2;
    const dy = (random() - 0.5) * spread * 2;
    return { x: x + dx, y: y + dy, category: poi_categories[Math.floor(random() * poi_categories.length)].id, faded: Math.hypot(dx, dy) > 45 };
});
const SCENE_STATIONS = Array.from({ length: 12 }, (_, i) => along(0.04 + (i * 0.92) / 11));

function Crowded({ backdrop }: { backdrop: Backdrop }) {
    const dark = backdrop.dark;
    const theme = MAP_THEME[dark ? 'dark' : 'light'];
    return (
        <State label={`${backdrop.label}, zoom 15`}>
            <MapBox backdrop={backdrop} width={W} height={H}>
                {SCENE_DOTS.map((d, i) => <At key={i} x={d.x} y={d.y}><PoiDot category={d.category} dark={dark} faded={d.faded} zoom={15} /></At>)}
                <svg aria-hidden="true" width={W} height={H} className="absolute inset-0">
                    <polyline points={ROUTE.map(p => p.join(',')).join(' ')} fill="none" stroke={theme.route} strokeWidth={PLAN_LINES.route.accepted} strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                {[0.3, 0.55, 0.8].map(t => { const [x, y] = along(t); return <At key={t} x={x + 14} y={y + 12}><RealStop dark={dark} /></At>; })}
                <At x={ROUTE[0][0]} y={ROUTE[0][1]}><AnchorPin letter="A" dark={dark} /></At>
                <At x={ROUTE[ROUTE.length - 1][0]} y={ROUTE[ROUTE.length - 1][1]}><AnchorPin letter="B" dark={dark} /></At>
                {[[120, 230], [250, 175], [330, 100]].map(([x, y], i) => <At key={i} x={x} y={y} z={i === 1 ? 1 : 0}><EditorStop selected={i === 1} /></At>)}
                {SCENE_STATIONS.map(([x, y], i) => <At key={i} x={x} y={y} z={i === 5 ? 3 : 2}><Station kind="gravity" n={i + 1} highlighted={i === 5} dark={dark} /></At>)}
            </MapBox>
        </State>
    );
}

const samples: GalleryGroupSamples = {
    'POI category selector': () => <>
        <PoiSelector label="all on" selected={ALL} />
        <PoiSelector label="some off" selected={['sustenance', 'transportation', 'healthcare']} />
        <PoiSelector label="all off" selected={[]} />
        <PoiSelector label="priority star on (sustenance, education)" selected={ALL} priority={['sustenance', 'education']} />
        <PoiSelector label="zero places" counts={[]} selected={[]} />
        <PoiSelector label="one category (no all | none)" counts={[{ category: 'healthcare', count: 1 }]} selected={['healthcare']} />
        <PoiSelector
            label={`long name: "${LONGEST.label}", 4-digit count, starred`}
            counts={[{ category: LONGEST.id, count: 1284 }, { category: 'financial', count: 3 }]}
            selected={[LONGEST.id, 'financial']}
            priority={[LONGEST.id]}
        />
    </>,
    'POI colours': () => <><VisionFilters />{BACKDROPS.map(b => <ColoursOn key={b.id} backdrop={b} />)}</>,
    'POI dots': () => BACKDROPS.map(b => <DotsOn key={b.id} backdrop={b} />),
    'station markers': () => BACKDROPS.map(b => <MarkersOn key={b.id} backdrop={b} />),
    'crowded map': () => BACKDROPS.map(b => <Crowded key={b.id} backdrop={b} />),
};
export default samples;
