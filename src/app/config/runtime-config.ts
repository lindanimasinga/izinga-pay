/**
 * Runtime configuration values that derive from environment.production.
 *
 * The production deploy secrets (ENVIRONMENT_PROD_TS / ENVIRONMENT_TS, last
 * updated 12 Oct 2024) contain only the `production` flag and must not be
 * edited for this release. tipPayerId and yocoProcessingMode are therefore
 * resolved from that flag instead of from secret-managed environment keys.
 *
 * Caveat: any future non-production build compiled with production: true
 * would receive the production values.
 */
import { environment } from 'src/environments/environment';

export const PROD_TIP_PAYER_ID     = '650f5078-10aa-4f98-b6e3-eac2fbd276ad';
export const NON_PROD_TIP_PAYER_ID = '8dLhP4Y4bfPUwVIMedD5An4P59d2';

/** Pure resolver — testable without importing environment. */
export function resolveTipPayerId(isProd: boolean): string {
    return isProd ? PROD_TIP_PAYER_ID : NON_PROD_TIP_PAYER_ID;
}

/** Pure resolver — testable without importing environment. */
export function resolveYocoProcessingMode(isProd: boolean): 'live' | 'test' {
    return isProd ? 'live' : 'test';
}

/** Resolved at module-load time from environment.production. */
export const tipPayerId         = resolveTipPayerId(environment.production);
/** Resolved at module-load time from environment.production. */
export const yocoProcessingMode = resolveYocoProcessingMode(environment.production);
