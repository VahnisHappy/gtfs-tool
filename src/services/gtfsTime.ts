/** GTFS times: HH:MM:SS on a 24 h clock, hours past 24 for trips after midnight (25:10:00). */

const TIME = /^(\d{1,3}):([0-5]\d)(?::([0-5]\d))?$/;

/** A typed time as HH:MM:SS ("8:05" → "08:05:00"); null when it isn't a time */
export function normalizeTime(text: string | null | undefined): string | null {
    const match = TIME.exec(text?.trim() ?? '');
    return match && `${match[1].padStart(2, '0')}:${match[2]}:${match[3] ?? '00'}`;
}

/** Seconds since the start of the service day; null when it isn't a time */
export function timeToSeconds(text: string | null | undefined): number | null {
    const time = normalizeTime(text);
    if (!time) return null;
    const [h, m, s] = time.split(':').map(Number);
    return h * 3600 + m * 60 + s;
}

export function secondsToTime(total: number): string {
    return [Math.floor(total / 3600), Math.floor((total % 3600) / 60), Math.floor(total % 60)]
        .map(part => String(part).padStart(2, '0')).join(':');
}

/** "14 min 12 s", "1 h 5 min"; parts that are 0 are left out */
export function formatDuration(total: number): string {
    const parts = [[Math.floor(total / 3600), 'h'], [Math.floor((total % 3600) / 60), 'min'], [total % 60, 's']] as const;
    return parts.filter(([n]) => n > 0).map(([n, unit]) => `${n} ${unit}`).join(' ') || '0 s';
}
