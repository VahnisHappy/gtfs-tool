/**
 * Vitest setup: no OSRM request pacing or retry backoff in tests (mocked
 * fetch only). Tests of the pacing itself restore the real policy with
 * setOsrmRequestPolicyForTests() and fake timers.
 */

import { beforeEach } from 'vitest';
import { setOsrmRequestPolicyForTests } from '../services/walkingDistanceMatrix';

beforeEach(() => {
    setOsrmRequestPolicyForTests({ minDelayMs: 0, backoffMs: [0, 0, 0, 0, 0], jitterMs: 0, interChunkPauseMs: 0 });
});
