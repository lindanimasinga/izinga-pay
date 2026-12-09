/**
 * SucessComponent spec — four-state payment-confirmation polling.
 *
 * The component shows four distinct states:
 *   CONFIRMING — spinner shown while polling the backend
 *   CONFIRMED  — payment confirmed; dog Lottie + order summary
 *   DELAYED    — 6 polls exhausted without confirmation
 *   NETWORK_ERROR — HTTP error on any poll
 *
 * Important test-infrastructure notes:
 *
 * 1. The constructor fires TWO getOrderById calls while timers are managed:
 *    - Call 1: immediate initial fetch (populates order for CONFIRMING context row)
 *    - Calls 2–N: polling calls, started after INITIAL_POLL_DELAY_MS (2000 ms)
 *    All mocks must therefore yield a valid initial fetch response as their
 *    first call and may then vary subsequent responses.
 *
 * 2. Every test that creates the component while timers are in-flight MUST be
 *    wrapped in fakeAsync and must call component.ngOnDestroy() +
 *    discardPeriodicTasks() at the end so pending timers/intervals are cleaned
 *    up before TestBed tears down.
 *
 * 3. window.location.href assignments are intentionally never executed in tests —
 *    navigating away from the Karma runner would crash the entire suite.
 *    We test the control-flow logic surrounding those assignments.
 *
 * AC cross-reference:
 *   AC#1  → 'initial state is CONFIRMING'
 *   AC#2  → 'first poll fires after 2000 ms'
 *   AC#3  → 'transitions to CONFIRMED when shopPaid is true'
 *   AC#4  → 'transitions to DELAYED after 6 unsuccessful polls'
 *   AC#5  → 'transitions to NETWORK_ERROR on HTTP error', 'tryAgain restarts'
 *   AC#6  → 'initial fetch populates order for CONFIRMING'
 *   AC#8  → 'redirect timer does NOT start on init', 'redirect timer starts on CONFIRMED'
 *   AC#11 → 'ngOnDestroy clears all timers', 'ngOnDestroy is idempotent'
 *   AC#12 → 'danceFileUrl is set from getDanceFile on CONFIRMED'
 */
import {
  ComponentFixture,
  TestBed,
  fakeAsync,
  tick,
  discardPeriodicTasks
} from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { of, throwError } from 'rxjs';

import { SucessComponent } from './sucess.component';
import { IzingaOrderManagementService } from 'src/app/service/izinga-order-management.service';

// ── Fixtures ──────────────────────────────────────────────────────────────────

const BASE_ORDER: any = {
  id: 'TEST01',
  totalAmount: 55,
  tip: 50,
  serviceFee: 5,
  freeDelivery: true,
  basket: { items: [] },
  shippingData: { fee: 0, toAddress: 'Sipho' },
  shopPaid: false,
  stage: 'STAGE_0_CUSTOMER_NOT_PAID'
};

const PAID_ORDER: any = {
  ...BASE_ORDER,
  shopPaid: true,
  stage: 'STAGE_7_ALL_PAID'
};

const TRUSTED_REF = 'https://shop.izinga.co.za/order/TEST01';

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeRoute(id: string, ref: string | null) {
  return {
    snapshot: {
      paramMap: convertToParamMap({ id }),
      queryParamMap: convertToParamMap(ref ? { ref } : {})
    }
  };
}

/**
 * Build a spy whose first call (initial fetch) returns firstResponse,
 * and all subsequent calls return pollResponse.
 */
function makeService(firstResponse: any, pollResponse: any) {
  let callCount = 0;
  return {
    getOrderById: jasmine.createSpy('getOrderById').and.callFake(() => {
      callCount++;
      return callCount === 1 ? of(firstResponse) : pollResponse;
    })
  };
}

function configureModule(id: string, ref: string | null, service: any) {
  TestBed.configureTestingModule({
    declarations: [SucessComponent],
    schemas: [CUSTOM_ELEMENTS_SCHEMA],
    providers: [
      { provide: IzingaOrderManagementService, useValue: service },
      { provide: ActivatedRoute, useValue: makeRoute(id, ref) }
    ]
  }).compileComponents();
}

function createFixture(): ComponentFixture<SucessComponent> {
  const fixture = TestBed.createComponent(SucessComponent);
  fixture.detectChanges();
  return fixture;
}

// ── Group 1: Initial state (AC#1, AC#6, AC#8) ─────────────────────────────────

describe('SucessComponent — initial state', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('should create (AC#1)', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(BASE_ORDER));
    configureModule('TEST01', null, service);
    const { componentInstance: c } = createFixture();
    expect(c).toBeTruthy();
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('initial paymentState should be CONFIRMING (AC#1)', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(BASE_ORDER));
    configureModule('TEST01', null, service);
    const { componentInstance: c } = createFixture();
    expect(c.paymentState).toBe('CONFIRMING');
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('initial fetch populates order before first poll (AC#6)', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(BASE_ORDER));
    configureModule('TEST01', null, service);
    const { componentInstance: c } = createFixture();
    // After createFixture, the synchronous of(BASE_ORDER) for the initial fetch
    // should have resolved already — order is populated without any tick().
    expect(c.order).toEqual(BASE_ORDER);
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('redirectRef is null when no ref query param', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(BASE_ORDER));
    configureModule('TEST01', null, service);
    const { componentInstance: c } = createFixture();
    expect(c.redirectRef).toBeNull();
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('redirect timer should NOT start on init even when ref present (AC#8)', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(BASE_ORDER));
    configureModule('TEST01', TRUSTED_REF, service);
    const { componentInstance: c } = createFixture();
    // _redirectTimer must be null until CONFIRMED state is entered
    expect(c['_redirectTimer']).toBeNull();
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('redirectRef is set from query param', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(BASE_ORDER));
    configureModule('TEST01', TRUSTED_REF, service);
    const { componentInstance: c } = createFixture();
    expect(c.redirectRef).toBe(TRUSTED_REF);
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));
});

// ── Group 2: CONFIRMING → CONFIRMED (AC#2, AC#3, AC#8, AC#12) ─────────────────

describe('SucessComponent — CONFIRMED path', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('first poll fires only after 2000 ms (AC#2)', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(BASE_ORDER));
    configureModule('TEST01', null, service);
    const { componentInstance: c } = createFixture();
    // After component creation: 1 call (initial fetch only)
    expect(service.getOrderById).toHaveBeenCalledTimes(1);
    tick(1999);
    // Still only 1 call — 2000 ms not elapsed yet
    expect(service.getOrderById).toHaveBeenCalledTimes(1);
    tick(1);
    // Now 2000 ms elapsed → first poll fires
    expect(service.getOrderById).toHaveBeenCalledTimes(2);
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('subsequent polls fire every 3000 ms after the first (AC#2)', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(BASE_ORDER));
    configureModule('TEST01', null, service);
    const { componentInstance: c } = createFixture();
    tick(2000);  // poll 1
    expect(service.getOrderById).toHaveBeenCalledTimes(2);
    tick(3000);  // poll 2
    expect(service.getOrderById).toHaveBeenCalledTimes(3);
    tick(3000);  // poll 3
    expect(service.getOrderById).toHaveBeenCalledTimes(4);
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('transitions to CONFIRMED when poll returns shopPaid true (AC#3)', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(PAID_ORDER));
    configureModule('TEST01', null, service);
    const { componentInstance: c } = createFixture();
    tick(2000);
    expect(c.paymentState).toBe('CONFIRMED');
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('transitions to CONFIRMED when poll returns stage STAGE_7_ALL_PAID (AC#3)', fakeAsync(() => {
    const paidByStage: any = { ...BASE_ORDER, shopPaid: false, stage: 'STAGE_7_ALL_PAID' };
    const service = makeService(BASE_ORDER, of(paidByStage));
    configureModule('TEST01', null, service);
    const { componentInstance: c } = createFixture();
    tick(2000);
    expect(c.paymentState).toBe('CONFIRMED');
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('redirect timer starts only after entering CONFIRMED with ref (AC#8)', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(PAID_ORDER));
    configureModule('TEST01', TRUSTED_REF, service);
    const { componentInstance: c } = createFixture();
    // No redirect timer yet
    expect(c['_redirectTimer']).toBeNull();
    tick(2000); // poll → CONFIRMED
    // Now timer should be scheduled
    expect(c['_redirectTimer']).not.toBeNull();
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('no redirect timer when CONFIRMED without ref param (AC#8)', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(PAID_ORDER));
    configureModule('TEST01', null, service);
    const { componentInstance: c } = createFixture();
    tick(2000); // poll → CONFIRMED
    expect(c['_redirectTimer']).toBeNull();
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('danceFileUrl is set from getDanceFile when entering CONFIRMED (AC#12)', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(PAID_ORDER));
    configureModule('TEST01', null, service);
    const { componentInstance: c } = createFixture();
    tick(2000);
    expect(c.paymentState).toBe('CONFIRMED');
    expect(c.danceFileUrl).toMatch(/^https:\/\/lottie\.host\//);
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('polling interval is cancelled once CONFIRMED', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(PAID_ORDER));
    configureModule('TEST01', null, service);
    const { componentInstance: c } = createFixture();
    tick(2000); // CONFIRMED
    expect(c['_pollInterval']).toBeNull();
    // No further calls beyond initial fetch (1) + first poll (1) = 2 total
    expect(service.getOrderById).toHaveBeenCalledTimes(2);
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));
});

// ── Group 3: CONFIRMING → DELAYED (AC#4) ──────────────────────────────────────

describe('SucessComponent — DELAYED path', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('transitions to DELAYED after exactly 6 unsuccessful polls (AC#4)', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(BASE_ORDER));
    configureModule('TEST01', null, service);
    const { componentInstance: c } = createFixture();
    tick(2000);              // poll 1
    expect(c.paymentState).toBe('CONFIRMING');
    tick(3000);              // poll 2
    tick(3000);              // poll 3
    tick(3000);              // poll 4
    tick(3000);              // poll 5
    tick(3000);              // poll 6 — last attempt; response triggers DELAYED
    expect(c.paymentState).toBe('DELAYED');
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('still CONFIRMING after 5 polls (not yet DELAYED)', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(BASE_ORDER));
    configureModule('TEST01', null, service);
    const { componentInstance: c } = createFixture();
    tick(2000);              // poll 1
    tick(3000);              // poll 2
    tick(3000);              // poll 3
    tick(3000);              // poll 4
    tick(3000);              // poll 5
    expect(c.paymentState).toBe('CONFIRMING');
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('no redirect timer when DELAYED and ref present', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(BASE_ORDER));
    configureModule('TEST01', TRUSTED_REF, service);
    const { componentInstance: c } = createFixture();
    tick(2000); tick(3000); tick(3000); tick(3000); tick(3000); tick(3000);
    expect(c.paymentState).toBe('DELAYED');
    expect(c['_redirectTimer']).toBeNull();
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));
});

// ── Group 4: CONFIRMING → NETWORK_ERROR (AC#5) ────────────────────────────────

describe('SucessComponent — NETWORK_ERROR path', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('transitions to NETWORK_ERROR on HTTP error on first poll (AC#5)', fakeAsync(() => {
    const service = makeService(BASE_ORDER, throwError(new Error('Network error')));
    configureModule('TEST01', null, service);
    const { componentInstance: c } = createFixture();
    tick(2000); // first poll → error handler → NETWORK_ERROR
    expect(c.paymentState).toBe('NETWORK_ERROR');
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('transitions to NETWORK_ERROR immediately (not after 6 attempts) (AC#5)', fakeAsync(() => {
    const service = makeService(BASE_ORDER, throwError(new Error('err')));
    configureModule('TEST01', null, service);
    const { componentInstance: c } = createFixture();
    tick(2000); // poll 1 → immediate NETWORK_ERROR
    // Only 2 total calls: initial fetch + first poll
    expect(service.getOrderById).toHaveBeenCalledTimes(2);
    expect(c.paymentState).toBe('NETWORK_ERROR');
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('polling interval is cancelled on NETWORK_ERROR', fakeAsync(() => {
    const service = makeService(BASE_ORDER, throwError(new Error('err')));
    configureModule('TEST01', null, service);
    const { componentInstance: c } = createFixture();
    tick(2000);
    expect(c['_pollInterval']).toBeNull();
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));
});

// ── Group 5: tryAgain() (AC#5) ────────────────────────────────────────────────

describe('SucessComponent — tryAgain()', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('tryAgain() resets paymentState to CONFIRMING (AC#5)', fakeAsync(() => {
    const service = makeService(BASE_ORDER, throwError(new Error('err')));
    configureModule('TEST01', null, service);
    const { componentInstance: c } = createFixture();
    tick(2000); // → NETWORK_ERROR
    expect(c.paymentState).toBe('NETWORK_ERROR');
    c.tryAgain();
    expect(c.paymentState).toBe('CONFIRMING');
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('tryAgain() resets _pollAttempts to 0 (AC#5)', fakeAsync(() => {
    const service = makeService(BASE_ORDER, throwError(new Error('err')));
    configureModule('TEST01', null, service);
    const { componentInstance: c } = createFixture();
    tick(2000); // → NETWORK_ERROR
    c.tryAgain();
    expect(c['_pollAttempts']).toBe(0);
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('tryAgain() fires a new poll on the next tick (AC#5)', fakeAsync(() => {
    let callIndex = 0;
    // call 1: initial fetch; call 2: first poll (error); call 3: retry poll (paid)
    const svc = {
      getOrderById: jasmine.createSpy('getOrderById').and.callFake(() => {
        callIndex++;
        if (callIndex <= 2) return callIndex === 1 ? of(BASE_ORDER) : throwError(new Error('e'));
        return of(PAID_ORDER);
      })
    };
    configureModule('TEST01', null, svc);
    const { componentInstance: c } = createFixture();
    tick(2000); // poll 1 → NETWORK_ERROR
    c.tryAgain();
    tick(0);    // _startPolling(0) fires immediately
    expect(c.paymentState).toBe('CONFIRMED');
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));
});

// ── Group 6: continue() / redirect timer ──────────────────────────────────────

describe('SucessComponent — continue()', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('continue() clears the redirect timer', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(PAID_ORDER));
    configureModule('TEST01', TRUSTED_REF, service);
    const { componentInstance: c } = createFixture();
    tick(2000); // → CONFIRMED → redirect timer started
    expect(c['_redirectTimer']).not.toBeNull();
    // Guard: null out redirectRef so window.location.href is not assigned
    // (that would crash the Karma runner).
    c.redirectRef = null;
    c.continue();
    expect(c['_redirectTimer']).toBeNull();
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));
});

// ── Group 7: ngOnDestroy cleanup (AC#11) ──────────────────────────────────────

describe('SucessComponent — ngOnDestroy()', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('ngOnDestroy() clears the initial poll timer (AC#11)', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(BASE_ORDER));
    configureModule('TEST01', null, service);
    const { componentInstance: c } = createFixture();
    // Before 2000 ms, _initialPollTimer is still set
    expect(c['_initialPollTimer']).not.toBeNull();
    c.ngOnDestroy();
    expect(c['_initialPollTimer']).toBeNull();
    discardPeriodicTasks();
  }));

  it('ngOnDestroy() clears the poll interval once polling started (AC#11)', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(BASE_ORDER));
    configureModule('TEST01', null, service);
    const { componentInstance: c } = createFixture();
    tick(2000); // first poll fires, interval now running
    expect(c['_pollInterval']).not.toBeNull();
    c.ngOnDestroy();
    expect(c['_pollInterval']).toBeNull();
    discardPeriodicTasks();
  }));

  it('ngOnDestroy() clears the redirect timer (AC#11)', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(PAID_ORDER));
    configureModule('TEST01', TRUSTED_REF, service);
    const { componentInstance: c } = createFixture();
    tick(2000); // → CONFIRMED → redirect timer started
    expect(c['_redirectTimer']).not.toBeNull();
    c.ngOnDestroy();
    expect(c['_redirectTimer']).toBeNull();
    discardPeriodicTasks();
  }));

  it('ngOnDestroy() is idempotent — calling twice does not throw (AC#11)', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(BASE_ORDER));
    configureModule('TEST01', null, service);
    const { componentInstance: c } = createFixture();
    c.ngOnDestroy();
    expect(() => c.ngOnDestroy()).not.toThrow();
    discardPeriodicTasks();
  }));
});

// ── Group 8: getDanceFile() (AC#12) ───────────────────────────────────────────

describe('SucessComponent — getDanceFile()', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('getDanceFile() returns a lottie.host URL (AC#12)', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(BASE_ORDER));
    configureModule('TEST01', null, service);
    const { componentInstance: c } = createFixture();
    expect(c.getDanceFile()).toMatch(/^https:\/\/lottie\.host\//);
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));
});
