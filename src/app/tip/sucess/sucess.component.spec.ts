/**
 * SucessComponent spec — four-state payment-confirmation polling + Siyabonga hero.
 *
 * The component shows four distinct states:
 *   CONFIRMING — spinner shown while polling the backend
 *   CONFIRMED  — payment confirmed; Siyabonga rotating-word hero + order summary
 *   DELAYED    — full 2-minute polling window exhausted without confirmation
 *   NETWORK_ERROR — HTTP error on any poll
 *
 * Two-phase polling strategy:
 *   FAST phase: 2000 ms initial delay, then 6 × 3000 ms polls (~20 s total)
 *   SLOW phase: after fast phase, 10 × 10000 ms polls (100 s more)
 *   DELAYED is only shown once BOTH phases are exhausted (≈ 120 s total).
 *
 * Important test-infrastructure notes:
 *
 * 1. The constructor fires TWO getOrderById calls while timers are managed:
 *    - Call 1: immediate initial fetch (populates order for CONFIRMING context row)
 *    - Calls 2–N: polling calls, started after FAST_POLL_INITIAL_DELAY_MS (2000 ms)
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
 *   AC#4  → 'transitions to DELAYED after full polling window'
 *   AC#5  → 'transitions to NETWORK_ERROR on HTTP error', 'tryAgain restarts'
 *   AC#6  → 'initial fetch populates order for CONFIRMING'
 *   AC#8  → 'redirect timer does NOT start on init', 'redirect timer starts on CONFIRMED'
 *   AC#11 → 'ngOnDestroy clears all timers', 'ngOnDestroy is idempotent'
 *   AC#12 → 'Siyabonga hero appears on CONFIRMED', 'hero absent in other states'
 */
import {
  ComponentFixture,
  TestBed,
  fakeAsync,
  tick,
  discardPeriodicTasks
} from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { Component, CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { By } from '@angular/platform-browser';
import { of, throwError } from 'rxjs';

import { SucessComponent } from './sucess.component';
import { IzingaOrderManagementService } from 'src/app/service/izinga-order-management.service';
import { StorageService } from 'src/app/service/storage-service.service';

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
      { provide: ActivatedRoute, useValue: makeRoute(id, ref) },
      { provide: StorageService, useValue: { errorMessage: null } }
    ]
  }).compileComponents();
}

function createFixture(): ComponentFixture<SucessComponent> {
  const fixture = TestBed.createComponent(SucessComponent);
  fixture.detectChanges();
  return fixture;
}

/**
 * Advance fakeAsync clock through the full fast phase:
 * 2000 ms initial delay + 5 × 3000 ms interval ticks = 17000 ms total.
 * After this call the component is in the slow phase with CONFIRMING still set.
 */
function tickThroughFastPhase(): void {
  tick(2000);   // fast poll 1
  tick(3000);   // fast poll 2
  tick(3000);   // fast poll 3
  tick(3000);   // fast poll 4
  tick(3000);   // fast poll 5
  tick(3000);   // fast poll 6 (last fast — switches to slow-phase interval)
}

/**
 * Advance fakeAsync clock through the full slow phase:
 * 10 × 10000 ms = 100000 ms. DELAYED is set when the last response returns.
 */
function tickThroughSlowPhase(): void {
  for (let i = 0; i < 10; i++) {
    tick(10000);
  }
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

  it('Siyabonga rotating-word hero appears in the DOM when CONFIRMED (AC#12)', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(PAID_ORDER));
    configureModule('TEST01', null, service);
    const fixture = createFixture();
    const c = fixture.componentInstance;
    tick(2000); // poll → CONFIRMED
    fixture.detectChanges();
    const hero = fixture.debugElement.query(By.css('.rotating-words'));
    expect(hero).not.toBeNull();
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

  it('still CONFIRMING after 5 fast polls (not yet DELAYED)', fakeAsync(() => {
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

  it('still CONFIRMING after all 6 fast polls (entering slow phase, not yet DELAYED) (AC#4)', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(BASE_ORDER));
    configureModule('TEST01', null, service);
    const { componentInstance: c } = createFixture();
    // Exhaust fast phase
    tickThroughFastPhase();
    // Should still be CONFIRMING — now in slow phase
    expect(c.paymentState).toBe('CONFIRMING');
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('transitions to DELAYED only after full polling window (6 fast + 10 slow polls) (AC#4)', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(BASE_ORDER));
    configureModule('TEST01', null, service);
    const { componentInstance: c } = createFixture();
    // Fast phase
    tickThroughFastPhase();
    expect(c.paymentState).toBe('CONFIRMING'); // still polling
    // Slow phase — DELAYED on the 10th response
    tickThroughSlowPhase();
    expect(c.paymentState).toBe('DELAYED');
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('no redirect timer when DELAYED and ref present (AC#4)', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(BASE_ORDER));
    configureModule('TEST01', TRUSTED_REF, service);
    const { componentInstance: c } = createFixture();
    tickThroughFastPhase();
    tickThroughSlowPhase();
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

  it('transitions to NETWORK_ERROR immediately (not after multiple attempts) (AC#5)', fakeAsync(() => {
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

  it('tryAgain() resets both poll-attempt counters to 0 (AC#5)', fakeAsync(() => {
    const service = makeService(BASE_ORDER, throwError(new Error('err')));
    configureModule('TEST01', null, service);
    const { componentInstance: c } = createFixture();
    tick(2000); // → NETWORK_ERROR
    c.tryAgain();
    expect(c['_fastPollAttempts']).toBe(0);
    expect(c['_slowPollAttempts']).toBe(0);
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

  it('ngOnDestroy() clears the fast-phase poll interval (AC#11)', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(BASE_ORDER));
    configureModule('TEST01', null, service);
    const { componentInstance: c } = createFixture();
    tick(2000); // first poll fires, fast-phase interval now running
    expect(c['_pollInterval']).not.toBeNull();
    c.ngOnDestroy();
    expect(c['_pollInterval']).toBeNull();
    discardPeriodicTasks();
  }));

  it('ngOnDestroy() clears the slow-phase poll interval (AC#11)', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(BASE_ORDER));
    configureModule('TEST01', null, service);
    const { componentInstance: c } = createFixture();
    // Advance into the slow phase
    tickThroughFastPhase();
    expect(c['_pollInterval']).not.toBeNull(); // slow-phase interval now running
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

// ── Group 8: CONFIRMED state — Siyabonga hero (AC#12) ────────────────────────
// (These tests replaced the stale getDanceFile/danceFileUrl assertions that
//  were present on the polling branch before the Siyabonga spec landed.)

describe('SucessComponent — CONFIRMED state Siyabonga hero (AC#12)', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('.rotating-words container is present in CONFIRMED state (AC#12)', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(PAID_ORDER));
    configureModule('TEST01', null, service);
    const fixture = createFixture();
    tick(2000);
    fixture.detectChanges();
    expect(fixture.debugElement.query(By.css('.rotating-words'))).not.toBeNull();
    fixture.componentInstance.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('.rotating-words has role="img" in CONFIRMED state (AC#12)', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(PAID_ORDER));
    configureModule('TEST01', null, service);
    const fixture = createFixture();
    tick(2000);
    fixture.detectChanges();
    const el: HTMLElement = fixture.debugElement.query(By.css('.rotating-words')).nativeElement;
    expect(el.getAttribute('role')).toBe('img');
    fixture.componentInstance.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('.rotating-words has correct aria-label in CONFIRMED state (AC#12)', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(PAID_ORDER));
    configureModule('TEST01', null, service);
    const fixture = createFixture();
    tick(2000);
    fixture.detectChanges();
    const el: HTMLElement = fixture.debugElement.query(By.css('.rotating-words')).nativeElement;
    expect(el.getAttribute('aria-label')).toBe('Siyabonga, Enkosi, Dankie, Thank you');
    fixture.componentInstance.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('renders exactly four word spans in CONFIRMED state (AC#12)', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(PAID_ORDER));
    configureModule('TEST01', null, service);
    const fixture = createFixture();
    tick(2000);
    fixture.detectChanges();
    expect(fixture.debugElement.queryAll(By.css('.rotating-words .word')).length).toBe(4);
    fixture.componentInstance.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('each word span has aria-hidden="true" in CONFIRMED state (AC#12)', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(PAID_ORDER));
    configureModule('TEST01', null, service);
    const fixture = createFixture();
    tick(2000);
    fixture.detectChanges();
    fixture.debugElement.queryAll(By.css('.rotating-words .word')).forEach(span => {
      expect((span.nativeElement as HTMLElement).getAttribute('aria-hidden')).toBe('true');
    });
    fixture.componentInstance.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('word spans contain the expected language greetings in order (AC#12)', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(PAID_ORDER));
    configureModule('TEST01', null, service);
    const fixture = createFixture();
    tick(2000);
    fixture.detectChanges();
    const texts = fixture.debugElement.queryAll(By.css('.rotating-words .word'))
      .map(s => (s.nativeElement as HTMLElement).textContent.trim());
    expect(texts).toEqual(['Siyabonga', 'Enkosi', 'Dankie', 'Thank you']);
    fixture.componentInstance.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('.subheading-sharp is present in CONFIRMED state (AC#12)', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(PAID_ORDER));
    configureModule('TEST01', null, service);
    const fixture = createFixture();
    tick(2000);
    fixture.detectChanges();
    expect(fixture.debugElement.query(By.css('.subheading-sharp'))).not.toBeNull();
    fixture.componentInstance.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('subheading text contains the expected copy (AC#12)', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(PAID_ORDER));
    configureModule('TEST01', null, service);
    const fixture = createFixture();
    tick(2000);
    fixture.detectChanges();
    const sub: HTMLElement = fixture.debugElement.query(By.css('.subheading-sharp')).nativeElement;
    expect(sub.textContent).toContain('Sharp');
    expect(sub.textContent).toContain('that means a lot');
    fixture.componentInstance.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('no <lottie-player> element is rendered in CONFIRMED state (AC#12)', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(PAID_ORDER));
    configureModule('TEST01', null, service);
    const fixture = createFixture();
    tick(2000);
    fixture.detectChanges();
    expect(fixture.debugElement.queryAll(By.css('lottie-player')).length).toBe(0);
    fixture.componentInstance.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('"Woooh Thank you!!" text is NOT present in CONFIRMED state (AC#12)', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(PAID_ORDER));
    configureModule('TEST01', null, service);
    const fixture = createFixture();
    tick(2000);
    fixture.detectChanges();
    expect(fixture.debugElement.nativeElement.innerHTML).not.toContain('Woooh Thank you');
    fixture.componentInstance.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('getDanceFile is not a method on the component (AC#12)', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(BASE_ORDER));
    configureModule('TEST01', null, service);
    const { componentInstance: c } = createFixture();
    expect((c as any).getDanceFile).toBeUndefined();
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));
});

// ── Group 9: Two-phase polling behaviour ──────────────────────────────────────

describe('SucessComponent — two-phase polling', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('slow-phase polls fire every 10000 ms (not 3000 ms) after fast phase', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(BASE_ORDER));
    configureModule('TEST01', null, service);
    const { componentInstance: c } = createFixture();
    // Exhaust fast phase: 1 initial + 6 fast polls = 7 total calls
    tickThroughFastPhase();
    const countAfterFast = service.getOrderById.calls.count();
    // No slow poll yet — 9999 ms into the slow interval
    tick(9999);
    expect(service.getOrderById.calls.count()).toBe(countAfterFast);
    // Cross the 10000 ms mark → first slow poll fires
    tick(1);
    expect(service.getOrderById.calls.count()).toBe(countAfterFast + 1);
    // Second slow poll at another 10000 ms
    tick(10000);
    expect(service.getOrderById.calls.count()).toBe(countAfterFast + 2);
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('total API calls across both phases: 1 initial + 6 fast + 10 slow = 17', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(BASE_ORDER));
    configureModule('TEST01', null, service);
    const { componentInstance: c } = createFixture();
    tickThroughFastPhase();
    tickThroughSlowPhase();
    // 1 initial fetch + 6 fast polls + 10 slow polls = 17
    expect(service.getOrderById).toHaveBeenCalledTimes(17);
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('transitions to CONFIRMED during the slow phase', fakeAsync(() => {
    // Calls: 1=initial, 2-7=fast polls (unpaid), 8=first slow poll (paid)
    let callIndex = 0;
    const svc = {
      getOrderById: jasmine.createSpy('getOrderById').and.callFake(() => {
        callIndex++;
        if (callIndex <= 7) return of(BASE_ORDER);
        return of(PAID_ORDER);
      })
    };
    configureModule('TEST01', null, svc);
    const { componentInstance: c } = createFixture();
    tickThroughFastPhase();
    expect(c.paymentState).toBe('CONFIRMING');
    tick(10000); // first slow poll → CONFIRMED
    expect(c.paymentState).toBe('CONFIRMED');
    expect(c['_pollInterval']).toBeNull();
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('redirect timer starts when CONFIRMED during slow phase with ref present', fakeAsync(() => {
    let callIndex = 0;
    const svc = {
      getOrderById: jasmine.createSpy('getOrderById').and.callFake(() => {
        callIndex++;
        if (callIndex <= 7) return of(BASE_ORDER);
        return of(PAID_ORDER);
      })
    };
    configureModule('TEST01', TRUSTED_REF, svc);
    const { componentInstance: c } = createFixture();
    tickThroughFastPhase();
    expect(c['_redirectTimer']).toBeNull();
    tick(10000); // first slow poll → CONFIRMED → redirect timer
    expect(c.paymentState).toBe('CONFIRMED');
    expect(c['_redirectTimer']).not.toBeNull();
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('NETWORK_ERROR during slow phase is immediate (not deferred to end of window)', fakeAsync(() => {
    // Calls: 1=initial, 2-7=fast polls (unpaid), 8=first slow poll (error)
    let callIndex = 0;
    const svc = {
      getOrderById: jasmine.createSpy('getOrderById').and.callFake(() => {
        callIndex++;
        if (callIndex <= 7) return of(BASE_ORDER);
        return throwError(new Error('slow phase network error'));
      })
    };
    configureModule('TEST01', null, svc);
    const { componentInstance: c } = createFixture();
    tickThroughFastPhase();
    expect(c.paymentState).toBe('CONFIRMING');
    tick(10000); // first slow poll → NETWORK_ERROR immediately
    expect(c.paymentState).toBe('NETWORK_ERROR');
    expect(c['_pollInterval']).toBeNull();
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('DELAYED is NOT shown after only 9 slow polls', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(BASE_ORDER));
    configureModule('TEST01', null, service);
    const { componentInstance: c } = createFixture();
    tickThroughFastPhase();
    for (let i = 0; i < 9; i++) {
      tick(10000);
    }
    // 9 slow polls done — still CONFIRMING, not yet DELAYED
    expect(c.paymentState).toBe('CONFIRMING');
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));
});

// ── Group 10: Messenger name interpolation ────────────────────────────────────

describe('SucessComponent — messenger name interpolation', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('messengerName getter returns toAddress from order when present', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(BASE_ORDER));
    configureModule('TEST01', null, service);
    const { componentInstance: c } = createFixture();
    // BASE_ORDER has shippingData.toAddress = 'Sipho'
    expect(c.messengerName).toBe('Sipho');
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('messengerName getter returns "your messenger" fallback when toAddress is empty', fakeAsync(() => {
    const noNameOrder = { ...BASE_ORDER, shippingData: { fee: 0, toAddress: '' } };
    const service = makeService(noNameOrder, of(noNameOrder));
    configureModule('TEST01', null, service);
    const { componentInstance: c } = createFixture();
    expect(c.messengerName).toBe('your messenger');
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('messengerName getter returns "your messenger" fallback when order not yet loaded', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(BASE_ORDER));
    configureModule('TEST01', null, service);
    const { componentInstance: c } = createFixture();
    // Simulate order not yet populated
    c.order = undefined as any;
    expect(c.messengerName).toBe('your messenger');
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('DELAYED state renders messenger name in body text', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(BASE_ORDER));
    configureModule('TEST01', null, service);
    const fixture = createFixture();
    const c = fixture.componentInstance;
    // Set state directly — avoids ticking 117 s through the full polling window
    c.paymentState = 'DELAYED';
    fixture.detectChanges();
    const text: string = fixture.nativeElement.textContent;
    expect(text).toContain('Sipho will be notified');
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('DELAYED state uses "your messenger" fallback when name absent', fakeAsync(() => {
    const noNameOrder = { ...BASE_ORDER, shippingData: { fee: 0, toAddress: '' } };
    const service = makeService(noNameOrder, of(noNameOrder));
    configureModule('TEST01', null, service);
    const fixture = createFixture();
    const c = fixture.componentInstance;
    c.paymentState = 'DELAYED';
    fixture.detectChanges();
    const text: string = fixture.nativeElement.textContent;
    expect(text).toContain('your messenger will be notified');
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('NETWORK_ERROR state renders messenger name in body text', fakeAsync(() => {
    const service = makeService(BASE_ORDER, throwError(new Error('err')));
    configureModule('TEST01', null, service);
    const fixture = createFixture();
    const c = fixture.componentInstance;
    tick(2000); // → NETWORK_ERROR
    fixture.detectChanges();
    const text: string = fixture.nativeElement.textContent;
    expect(text).toContain('Sipho will be notified');
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('NETWORK_ERROR state uses "your messenger" fallback when name absent', fakeAsync(() => {
    const noNameOrder = { ...BASE_ORDER, shippingData: { fee: 0, toAddress: '' } };
    const service = makeService(noNameOrder, throwError(new Error('err')));
    configureModule('TEST01', null, service);
    const fixture = createFixture();
    const c = fixture.componentInstance;
    tick(2000); // → NETWORK_ERROR
    fixture.detectChanges();
    const text: string = fixture.nativeElement.textContent;
    expect(text).toContain('your messenger will be notified');
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));
});

// ── Group 12: Messenger name — profile fetch + fallback chain ─────────────────
//
// Tests for the getTipRecipient profile fetch added to the initial order load.
// These use a richer makeServiceWithProfile helper that exposes getTipRecipient
// alongside getOrderById.
// The public endpoint GET /public/tip-recipient/{id} is called — not /user/{id}.

function makeServiceWithProfile(firstResponse: any, pollResponse: any, profileResponse: any) {
  let callCount = 0;
  return {
    getOrderById: jasmine.createSpy('getOrderById').and.callFake(() => {
      callCount++;
      return callCount === 1 ? of(firstResponse) : pollResponse;
    }),
    getTipRecipient: jasmine.createSpy('getTipRecipient').and.returnValue(profileResponse)
  };
}

/** Order with a messengerId so the profile fetch is triggered. */
const ORDER_WITH_MESSENGER_ID: any = {
  ...BASE_ORDER,
  shippingData: { fee: 0, toAddress: 'sipho', messengerId: 'mess-001' }
};

describe('SucessComponent — messenger name profile fetch', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('profile fetched → messengerName uses profile.name (title-cased)', fakeAsync(() => {
    const profile: Partial<any> = { id: 'mess-001', name: 'sipho ndlovu' };
    const svc = makeServiceWithProfile(ORDER_WITH_MESSENGER_ID, of(ORDER_WITH_MESSENGER_ID), of(profile));
    configureModule('TEST01', null, svc);
    const { componentInstance: c } = createFixture();
    // of() resolves synchronously — profile is available immediately
    expect(c.messengerName).toBe('Sipho Ndlovu');
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('profile fetch 404 → messengerName falls back to sessionStorage name (title-cased)', fakeAsync(() => {
    const svc = makeServiceWithProfile(
      ORDER_WITH_MESSENGER_ID, of(ORDER_WITH_MESSENGER_ID),
      throwError(new Error('404'))
    );
    configureModule('TEST01', null, svc);
    const { componentInstance: c } = createFixture();
    // Inject a storage name as if TipComponent had written it
    c['_messengerNameFromStorage'] = 'sipho from storage';
    expect(c.messengerName).toBe('Sipho From Storage');
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('profile fetch error → no paymentState change, polling continues normally', fakeAsync(() => {
    const svc = makeServiceWithProfile(
      ORDER_WITH_MESSENGER_ID, of(ORDER_WITH_MESSENGER_ID),
      throwError(new Error('network'))
    );
    configureModule('TEST01', null, svc);
    const { componentInstance: c } = createFixture();
    // paymentState must remain CONFIRMING — profile error must not interfere
    expect(c.paymentState).toBe('CONFIRMING');
    // Advance to first poll — still no state change from profile error
    tick(2000);
    expect(c.paymentState).toBe('CONFIRMING');
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('no profile fetch when messengerId is absent', fakeAsync(() => {
    // BASE_ORDER has no messengerId
    const svc = makeServiceWithProfile(BASE_ORDER, of(BASE_ORDER), of(null));
    configureModule('TEST01', null, svc);
    const { componentInstance: c } = createFixture();
    expect(svc.getTipRecipient).not.toHaveBeenCalled();
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('calls getTipRecipient (not getCustomerById) with the messengerId from the order', fakeAsync(() => {
    const profile: Partial<any> = { id: 'mess-001', name: 'sipho ndlovu', imageUrl: null };
    const svc = makeServiceWithProfile(ORDER_WITH_MESSENGER_ID, of(ORDER_WITH_MESSENGER_ID), of(profile));
    configureModule('TEST01', null, svc);
    const { componentInstance: c } = createFixture();
    expect(svc.getTipRecipient).toHaveBeenCalledOnceWith('mess-001');
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('sessionStorage name → messengerName title-cased when no profile', fakeAsync(() => {
    // No messengerId, so no profile fetch
    const svc = makeServiceWithProfile(BASE_ORDER, of(BASE_ORDER), of(null));
    configureModule('TEST01', null, svc);
    const { componentInstance: c } = createFixture();
    c['_messengerNameFromStorage'] = 'thabo mokoena';
    expect(c.messengerName).toBe('Thabo Mokoena');
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('toAddress → messengerName title-cased when neither profile nor storage name', fakeAsync(() => {
    const lowerOrder = { ...BASE_ORDER, shippingData: { fee: 0, toAddress: 'sipho' } };
    const svc = makeServiceWithProfile(lowerOrder, of(lowerOrder), of(null));
    configureModule('TEST01', null, svc);
    const { componentInstance: c } = createFixture();
    // No profile fetch (no messengerId), no storage name → falls through to toAddress
    expect(c.messengerName).toBe('Sipho');
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('"your messenger" fallback when all three sources are absent', fakeAsync(() => {
    const noNameOrder = {
      ...BASE_ORDER, shippingData: { fee: 0, toAddress: '' }
    };
    const svc = makeServiceWithProfile(noNameOrder, of(noNameOrder), of(null));
    configureModule('TEST01', null, svc);
    const { componentInstance: c } = createFixture();
    expect(c.messengerName).toBe('your messenger');
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('CONFIRMING context row uses messengerName (not raw toAddress)', fakeAsync(() => {
    const profile: Partial<any> = { id: 'mess-001', name: 'nandi mkhize' };
    const svc = makeServiceWithProfile(ORDER_WITH_MESSENGER_ID, of(ORDER_WITH_MESSENGER_ID), of(profile));
    configureModule('TEST01', null, svc);
    const fixture = createFixture();
    const c = fixture.componentInstance;
    fixture.detectChanges();
    const text: string = fixture.nativeElement.textContent;
    // The CONFIRMING context row must use the fetched + title-cased name
    expect(text).toContain('Nandi Mkhize');
    expect(text).not.toContain('sipho'); // raw lower-case toAddress must NOT appear
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));
});

// ── Group 11: Siyabonga hero state isolation (AC#12) ──────────────────────────
// The rotating-words hero must be absent during CONFIRMING, DELAYED and
// NETWORK_ERROR — it is exclusive to the CONFIRMED state.

describe('SucessComponent — Siyabonga hero state isolation (AC#12)', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('.rotating-words is NOT in the DOM during CONFIRMING state', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(BASE_ORDER));
    configureModule('TEST01', null, service);
    const fixture = createFixture();
    // No tick — component is in CONFIRMING
    expect(fixture.componentInstance.paymentState).toBe('CONFIRMING');
    fixture.detectChanges();
    expect(fixture.debugElement.query(By.css('.rotating-words'))).toBeNull();
    fixture.componentInstance.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('.rotating-words is NOT in the DOM during DELAYED state', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(BASE_ORDER));
    configureModule('TEST01', null, service);
    const fixture = createFixture();
    fixture.componentInstance.paymentState = 'DELAYED';
    fixture.detectChanges();
    expect(fixture.debugElement.query(By.css('.rotating-words'))).toBeNull();
    fixture.componentInstance.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('.rotating-words is NOT in the DOM during NETWORK_ERROR state', fakeAsync(() => {
    const service = makeService(BASE_ORDER, throwError(new Error('err')));
    configureModule('TEST01', null, service);
    const fixture = createFixture();
    tick(2000); // → NETWORK_ERROR
    fixture.detectChanges();
    expect(fixture.componentInstance.paymentState).toBe('NETWORK_ERROR');
    expect(fixture.debugElement.query(By.css('.rotating-words'))).toBeNull();
    fixture.componentInstance.ngOnDestroy();
    discardPeriodicTasks();
  }));
});

// ── Group 13: Fix 5 (self-ref guard) + R4 (_navigate seam) ───────────────────
//
// SucessWithFakeLocation overrides currentHref() to return a fixed local URL so
// _isSelfRef() can be exercised without touching window.location, and overrides
// _navigate() to capture calls instead of actually navigating away.

@Component({ selector: 'app-sucess-fake-location', template: '' })
class SucessWithFakeLocation extends SucessComponent {
  navigateCalls: string[] = [];
  protected override currentHref(): string {
    return 'http://localhost:9876/pay/confirm;id=TEST01';
  }
  protected override _navigate(url: string): void {
    this.navigateCalls.push(url);
  }
}

function configureModuleWithSubclass(id: string, ref: string | null, service: any) {
  TestBed.configureTestingModule({
    declarations: [SucessWithFakeLocation],
    schemas: [CUSTOM_ELEMENTS_SCHEMA],
    providers: [
      { provide: IzingaOrderManagementService, useValue: service },
      { provide: ActivatedRoute, useValue: makeRoute(id, ref) },
      { provide: StorageService, useValue: { errorMessage: null } }
    ]
  }).compileComponents();
}

function createSubclassFixture(): ComponentFixture<SucessWithFakeLocation> {
  const fixture = TestBed.createComponent(SucessWithFakeLocation);
  fixture.detectChanges();
  return fixture;
}

describe('SucessComponent — Fix 5 (self-ref guard) + R4 (_navigate seam)', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('absolute self-ref URL → redirectRef stays null (Fix 5)', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(BASE_ORDER));
    const selfRef = 'http://localhost:9876/pay/confirm;id=TEST01';
    configureModuleWithSubclass('TEST01', selfRef, service);
    const { componentInstance: c } = createSubclassFixture();
    expect(c.redirectRef).toBeNull();
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('relative same-path ref → redirectRef stays null (Fix 5)', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(BASE_ORDER));
    configureModuleWithSubclass('TEST01', '/pay/confirm;id=TEST01', service);
    const { componentInstance: c } = createSubclassFixture();
    expect(c.redirectRef).toBeNull();
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('cross-origin ref → redirectRef is set normally (Fix 5)', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(BASE_ORDER));
    configureModuleWithSubclass('TEST01', TRUSTED_REF, service);
    const { componentInstance: c } = createSubclassFixture();
    expect(c.redirectRef).toBe(TRUSTED_REF);
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('redirect timer calls _navigate after 9000 ms (R4)', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(PAID_ORDER));
    configureModuleWithSubclass('TEST01', TRUSTED_REF, service);
    const { componentInstance: c } = createSubclassFixture();
    tick(2000); // first poll → PAID_ORDER → CONFIRMED → 9000 ms timer starts
    expect(c.navigateCalls.length).toBe(0);
    tick(9000); // timer fires → _navigate called
    expect(c.navigateCalls).toEqual([TRUSTED_REF]);
    c.ngOnDestroy();
  }));
});

// ── Group 14: R1 (profile-fetch error clears storage banner) ─────────────────
//
// When getTipRecipient fails and the HTTP handler has already written
// err.error.message to storage.errorMessage, the component must clear it
// (the profile-fetch error is a silent UX degradation, not a user banner).
// Only the matching message is cleared; an unrelated banner is left alone.

function configureModuleWithStorage(id: string, ref: string | null, service: any, storageStub: any) {
  TestBed.configureTestingModule({
    declarations: [SucessComponent],
    schemas: [CUSTOM_ELEMENTS_SCHEMA],
    providers: [
      { provide: IzingaOrderManagementService, useValue: service },
      { provide: ActivatedRoute, useValue: makeRoute(id, ref) },
      { provide: StorageService, useValue: storageStub }
    ]
  }).compileComponents();
}

describe('SucessComponent — R1 (profile-fetch error clears storage banner)', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('profile error with matching body msg → clears errorMessage', fakeAsync(() => {
    const storageStub: any = { errorMessage: 'User not found' };
    const svc = makeServiceWithProfile(
      ORDER_WITH_MESSENGER_ID, of(ORDER_WITH_MESSENGER_ID),
      throwError({ error: { message: 'User not found' } })
    );
    configureModuleWithStorage('TEST01', null, svc, storageStub);
    const { componentInstance: c } = createFixture();
    // throwError is synchronous → callback ran during component construction
    expect(storageStub.errorMessage).toBeNull();
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('profile error with no body → no crash, errorMessage stays null', fakeAsync(() => {
    const storageStub: any = { errorMessage: null };
    const svc = makeServiceWithProfile(
      ORDER_WITH_MESSENGER_ID, of(ORDER_WITH_MESSENGER_ID),
      throwError({ error: null })
    );
    configureModuleWithStorage('TEST01', null, svc, storageStub);
    const { componentInstance: c } = createFixture();
    expect(storageStub.errorMessage).toBeNull();
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('pre-existing unrelated banner stays when profile fails with different msg', fakeAsync(() => {
    const storageStub: any = { errorMessage: 'Different error' };
    const svc = makeServiceWithProfile(
      ORDER_WITH_MESSENGER_ID, of(ORDER_WITH_MESSENGER_ID),
      throwError({ error: { message: 'User not found' } })
    );
    configureModuleWithStorage('TEST01', null, svc, storageStub);
    const { componentInstance: c } = createFixture();
    expect(storageStub.errorMessage).toBe('Different error');
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));
});

// ── Group 15: R3 (_toTitleCase all-caps guard) ────────────────────────────────
//
// All-caps names (e.g. "THABO MOKOENA") must be lowercased before title-casing
// so they appear as "Thabo Mokoena" rather than passing through shouting.
// Mixed-case names ("McKenzie", "DeVilliers") must be preserved as typed.

describe('SucessComponent — R3 (_toTitleCase all-caps guard)', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('all-caps full name → title-cased', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(BASE_ORDER));
    configureModule('TEST01', null, service);
    const { componentInstance: c } = createFixture();
    c['_messengerNameFromStorage'] = 'THABO MOKOENA';
    expect(c.messengerName).toBe('Thabo Mokoena');
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('all-caps single word → title-cased', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(BASE_ORDER));
    configureModule('TEST01', null, service);
    const { componentInstance: c } = createFixture();
    c['_messengerNameFromStorage'] = 'SIPHO';
    expect(c.messengerName).toBe('Sipho');
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('mixed-case name → first char only title-cased, rest preserved', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(BASE_ORDER));
    configureModule('TEST01', null, service);
    const { componentInstance: c } = createFixture();
    c['_messengerNameFromStorage'] = 'McKenzie';
    // "McKenzie" is not all-caps → guard skips; \b\w only matches M at word start
    expect(c.messengerName).toBe('McKenzie');
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('already title-cased name → unchanged', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(BASE_ORDER));
    configureModule('TEST01', null, service);
    const { componentInstance: c } = createFixture();
    c['_messengerNameFromStorage'] = 'Sipho Ndlovu';
    expect(c.messengerName).toBe('Sipho Ndlovu');
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('lowercase name → title-cased', fakeAsync(() => {
    const service = makeService(BASE_ORDER, of(BASE_ORDER));
    configureModule('TEST01', null, service);
    const { componentInstance: c } = createFixture();
    c['_messengerNameFromStorage'] = 'thabo mokoena';
    expect(c.messengerName).toBe('Thabo Mokoena');
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));

  it('empty string → falls through to "your messenger" fallback', fakeAsync(() => {
    const noNameOrder = { ...BASE_ORDER, shippingData: { fee: 0, toAddress: '' } };
    const service = makeService(noNameOrder, of(noNameOrder));
    configureModule('TEST01', null, service);
    const { componentInstance: c } = createFixture();
    c['_messengerNameFromStorage'] = '';
    expect(c.messengerName).toBe('your messenger');
    c.ngOnDestroy();
    discardPeriodicTasks();
  }));
});
