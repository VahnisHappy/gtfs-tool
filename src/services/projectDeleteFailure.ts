import { createViewStore } from './viewStore';

/**
 * The last project delete that failed, for the dashboard to show. Set by
 * agencyApi.delete; cleared when another delete starts and when the dashboard closes.
 */
export const projectDeleteFailure = createViewStore<{ agencyId: string, reason: string }>();
