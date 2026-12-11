import {
    PROD_TIP_PAYER_ID,
    NON_PROD_TIP_PAYER_ID,
    resolveTipPayerId,
    resolveYocoProcessingMode,
    tipPayerId,
    yocoProcessingMode,
} from './runtime-config';
import { environment } from 'src/environments/environment';

describe('runtime-config', () => {
    describe('resolveTipPayerId', () => {
        it('returns PROD_TIP_PAYER_ID when isProd is true', () => {
            expect(resolveTipPayerId(true)).toBe(PROD_TIP_PAYER_ID);
        });

        it('returns NON_PROD_TIP_PAYER_ID when isProd is false', () => {
            expect(resolveTipPayerId(false)).toBe(NON_PROD_TIP_PAYER_ID);
        });
    });

    describe('resolveYocoProcessingMode', () => {
        it('returns "live" when isProd is true', () => {
            expect(resolveYocoProcessingMode(true)).toBe('live');
        });

        it('returns "test" when isProd is false', () => {
            expect(resolveYocoProcessingMode(false)).toBe('test');
        });
    });

    describe('exported constants (derived from environment.production)', () => {
        it('tipPayerId matches resolveTipPayerId(environment.production)', () => {
            expect(tipPayerId).toBe(resolveTipPayerId(environment.production));
        });

        it('yocoProcessingMode matches resolveYocoProcessingMode(environment.production)', () => {
            expect(yocoProcessingMode).toBe(resolveYocoProcessingMode(environment.production));
        });
    });
});
