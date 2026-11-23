/**
 * Stop placement methods — the single source of truth for their ids,
 * display labels, order and colours. Everything (planner, batch runners,
 * CSVs, UI) uses these ids; lists of methods follow `order`.
 *
 *   - Uniform:    N stops at equal along-route spacing (no optimization)
 *   - Grid-SA:    SIC + SA over an evenly spaced candidate grid
 *   - Gravity-SA: SIC + SA over candidates at gravity-potential peaks
 */

export const METHODS = [
    { id: 'uniform', label: 'Uniform', order: 0, color: '#6B7280' },
    { id: 'grid-sa', label: 'Grid-SA', order: 1, color: '#00A8E8' },
    { id: 'gravity-sa', label: 'Gravity-SA', order: 2, color: '#F59E0B' },
] as const;

export type MethodId = (typeof METHODS)[number]['id'];

/** The SIC + SA methods: their candidate set is what differs */
export type CandidateMethod = Exclude<MethodId, 'uniform'>;

export const METHOD_IDS: readonly MethodId[] = METHODS.map(m => m.id);

export const CANDIDATE_METHODS: readonly CandidateMethod[] = METHODS
    .map(m => m.id)
    .filter((id): id is CandidateMethod => id !== 'uniform');

export function methodLabel(id: MethodId): string {
    return METHODS.find(m => m.id === id)!.label;
}

/** Sort key: method order first; ids that aren't methods (e.g. 'real', 'random') after them, in the given order */
export function methodRank(id: string, others: readonly string[] = []): number {
    const m = METHODS.find(x => x.id === id);
    if (m) return m.order;
    const k = others.indexOf(id);
    return METHODS.length + (k < 0 ? others.length : k);
}
