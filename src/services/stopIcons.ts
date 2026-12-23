import type { StopShape } from '../theme/colors';

/** A stop marker drawn as a map image: its shape, fill, outline and size (CSS px) */
export type StopIcon = { shape: StopShape; fill: string; outline: string; size: number };

const PREFIX = 'stop-icon';
/** Outline width, CSS px */
const OUTLINE = 2;
/** Images are drawn at twice their size, for sharp edges on high-density screens */
export const STOP_ICON_PIXEL_RATIO = 2;

/** The map image id of an icon: everything needed to draw it, so a missing image can be drawn from its id alone */
export function stopIconId({ shape, fill, outline, size }: StopIcon): string {
    return [PREFIX, shape, fill, outline, size].join('|');
}

/** The icon an image id names, or null when it isn't a stop icon */
export function parseStopIconId(id: string): StopIcon | null {
    const [prefix, shape, fill, outline, size] = id.split('|');
    if (prefix !== PREFIX || !['circle', 'square', 'triangle'].includes(shape)) return null;
    const px = Number(size);
    if (!fill || !outline || !Number.isFinite(px) || px <= 0) return null;
    return { shape: shape as StopShape, fill, outline, size: px };
}

/**
 * A square marker the same visual size as the circle in the same box: a side of
 * 1.8 times the circle's radius (about its area), rounded corners, centred
 */
export function squareBox(size: number, inset: number): { x: number; side: number; radius: number } {
    const side = 1.8 * (size / 2 - inset);
    return { x: (size - side) / 2, side, radius: side * 0.22 };
}

/** The outline of a shape inside a size x size box, inset by half the outline so the stroke stays inside */
export function tracePath(ctx: Pick<CanvasRenderingContext2D, 'beginPath' | 'arc' | 'moveTo' | 'lineTo' | 'closePath' | 'roundRect'>, shape: StopShape, size: number, inset: number): void {
    const lo = inset;
    const hi = size - inset;
    ctx.beginPath();
    if (shape === 'circle') {
        ctx.arc(size / 2, size / 2, size / 2 - inset, 0, Math.PI * 2);
    } else if (shape === 'square') {
        const { x, side, radius } = squareBox(size, inset);
        ctx.roundRect(x, x, side, side, radius);
    } else {
        // Pointing up; the base a little above the bottom so it looks centred
        ctx.moveTo(size / 2, lo);
        ctx.lineTo(hi, hi - size * 0.06);
        ctx.lineTo(lo, hi - size * 0.06);
        ctx.closePath();
    }
}

/** The pixels of an icon, for map.addImage (null where there is no canvas, e.g. tests) */
export function drawStopIcon(icon: StopIcon): ImageData | null {
    const px = Math.round(icon.size * STOP_ICON_PIXEL_RATIO);
    const canvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return null;
    canvas.width = px;
    canvas.height = px;
    const line = OUTLINE * STOP_ICON_PIXEL_RATIO;
    ctx.lineJoin = 'round';
    tracePath(ctx, icon.shape, px, line / 2);
    ctx.fillStyle = icon.fill;
    ctx.fill();
    ctx.lineWidth = line;
    ctx.strokeStyle = icon.outline;
    ctx.stroke();
    return ctx.getImageData(0, 0, px, px);
}

/** The parts of a Mapbox map that addMissingStopIcons uses */
export type IconMap = {
    hasImage(id: string): boolean;
    addImage(id: string, image: ImageData, options: { pixelRatio: number }): void;
    on(type: 'styleimagemissing', listener: (e: { id: string }) => void): unknown;
    off(type: 'styleimagemissing', listener: (e: { id: string }) => void): unknown;
};

/**
 * Draw stop icons when a layer asks for one the style doesn't have (also after
 * every style change, which drops added images). Returns a function that
 * removes the listener.
 */
export function addMissingStopIcons(map: IconMap): () => void {
    const onMissing = ({ id }: { id: string }) => {
        const icon = parseStopIconId(id);
        if (!icon || map.hasImage(id)) return;
        const image = drawStopIcon(icon);
        if (image) map.addImage(id, image, { pixelRatio: STOP_ICON_PIXEL_RATIO });
    };
    map.on('styleimagemissing', onMissing);
    return () => { map.off('styleimagemissing', onMissing); };
}
