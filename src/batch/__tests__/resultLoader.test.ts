/**
 * Method ids: one source of truth, fixed order; old result files (written
 * with 'baseline'/'gravity') still load through the result loader.
 */

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { CANDIDATE_METHODS, METHODS, METHOD_IDS, methodLabel, methodRank } from '../../constants/methods';
import { loadResultsCsv, normalizeResultRow, readRunFile, resolveRunFile } from '../resultLoader';

const dir = mkdtempSync(join(tmpdir(), 'result-loader-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('METHODS', () => {
    it('Uniform, Grid-SA, Gravity-SA — in that order, with labels', () => {
        expect(METHOD_IDS).toEqual(['uniform', 'grid-sa', 'gravity-sa']);
        expect(METHODS.map(m => m.label)).toEqual(['Uniform', 'Grid-SA', 'Gravity-SA']);
        expect(METHODS.map(m => m.order)).toEqual([0, 1, 2]);
        expect(CANDIDATE_METHODS).toEqual(['grid-sa', 'gravity-sa']);
        expect(methodLabel('gravity-sa')).toBe('Gravity-SA');
        expect(['real', 'gravity-sa', 'random', 'uniform', 'grid-sa'].sort((a, b) => methodRank(a, ['random', 'real']) - methodRank(b, ['random', 'real'])))
            .toEqual(['uniform', 'grid-sa', 'gravity-sa', 'random', 'real']);
    });
});

describe('legacy results', () => {
    it('an old CSV loads with the new method ids and column names', () => {
        const csv = join(dir, 'old.csv');
        writeFileSync(csv, 'method,method_used,s_min_feasible_baseline,s_min_feasible_gravity\n' +
            'baseline,baseline,100,100\ngravity,gravity+fill,150,140\nuniform,uniform,,\nreal,real,,\n');
        expect(loadResultsCsv(csv)).toEqual([
            { method: 'grid-sa', method_used: 'grid-sa', s_min_feasible_grid_sa: '100', s_min_feasible_gravity_sa: '100' },
            { method: 'gravity-sa', method_used: 'gravity-sa+fill', s_min_feasible_grid_sa: '150', s_min_feasible_gravity_sa: '140' },
            { method: 'uniform', method_used: 'uniform', s_min_feasible_grid_sa: '', s_min_feasible_gravity_sa: '' },
            { method: 'real', method_used: 'real', s_min_feasible_grid_sa: '', s_min_feasible_gravity_sa: '' },
        ]);
    });

    it('old run files are found under their old names and read with the new ids', () => {
        writeFileSync(join(dir, 'r__gravity__smin100__s1.json'), JSON.stringify({ row: { method: 'gravity', method_used: 'gravity' }, config: { method: 'gravity' } }));
        writeFileSync(join(dir, 'poi_b2_baseline_s3.json'), JSON.stringify({ row: { method: 'baseline', methodRequested: 'baseline' } }));
        const positional = resolveRunFile(join(dir, 'r__gravity-sa__smin100__s1.json'));
        expect(positional).toBe(join(dir, 'r__gravity__smin100__s1.json'));
        expect(readRunFile(positional!)).toEqual({ row: { method: 'gravity-sa', method_used: 'gravity-sa' }, config: { method: 'gravity-sa' } });
        const batch = resolveRunFile(join(dir, 'poi_b2_grid-sa_s3.json'));
        expect(batch).toBe(join(dir, 'poi_b2_baseline_s3.json'));
        expect(readRunFile(batch!).row).toEqual({ method: 'grid-sa', methodRequested: 'grid-sa' });
        expect(resolveRunFile(join(dir, 'poi_b2_grid-sa_s9.json'))).toBeNull();
    });

    it('current ids pass through unchanged', () => {
        const row = { method: 'grid-sa', method_used: 'gravity-sa+fill', s_min_feasible_grid_sa: 1 };
        expect(normalizeResultRow(row)).toEqual(row);
    });
});
