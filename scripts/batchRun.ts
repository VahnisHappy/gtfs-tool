/**
 * Headless batch runner for the thesis experiments.
 *   npx vite-node scripts/batchRun.ts [--route hsl-1831K] [--seeds 1] [--methods grid-sa,gravity-sa] [--root experiments]
 * See src/batch/batchRunner.ts.
 */
import { main } from '../src/batch/cli';

main().then(code => process.exit(code), err => {
    console.error('[batch] fatal:', err);
    process.exit(1);
});
