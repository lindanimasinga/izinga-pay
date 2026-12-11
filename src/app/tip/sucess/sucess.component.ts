import { Component, OnDestroy } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Order } from 'src/app/model/order';
import { UserProfile } from 'src/app/model/userProfile';
import { IzingaOrderManagementService } from 'src/app/service/izinga-order-management.service';
import { StorageService } from 'src/app/service/storage-service.service';

export type PaymentState = 'CONFIRMING' | 'CONFIRMED' | 'DELAYED' | 'NETWORK_ERROR';

/**
 * Two-phase polling strategy:
 *
 * FAST phase — 2 s initial delay, then poll every 3 s × 6 attempts (~20 s).
 *   Gives responsive feedback for the common fast-confirmation case.
 *
 * SLOW phase — after all 6 fast polls return without confirmation, continue
 *   polling every 10 s for up to 10 more attempts (100 s), giving a total
 *   window of ~120 s (2 minutes) from component load.
 *
 * DELAYED is only shown once both phases are exhausted without confirmation.
 * NETWORK_ERROR is still immediate on any HTTP error in either phase.
 */
@Component({
  selector: 'app-sucess',
  templateUrl: './sucess.component.html',
  styleUrls: ['./sucess.component.css']
})
export class SucessComponent implements OnDestroy {

  order: Order;
  redirectRef: string | null = null;
  paymentState: PaymentState = 'CONFIRMING';

  /** Messenger profile fetched after the initial order load. */
  private _messengerProfile: UserProfile | null = null;
  /**
   * Messenger name read from sessionStorage — written by TipComponent before
   * it redirects here.  Used as a fast fallback when the profile fetch has not
   * yet resolved or failed.
   */
  private _messengerNameFromStorage: string | null = null;

  private _redirectTimer: ReturnType<typeof setTimeout> | null = null;
  private _initialPollTimer: ReturnType<typeof setTimeout> | null = null;
  private _pollInterval: ReturnType<typeof setInterval> | null = null;
  private _fastPollAttempts = 0;
  private _slowPollAttempts = 0;
  private _pollGeneration = 0;

  // Fast phase: 2 s delay → 6 polls × 3 s ≈ 20 s
  private readonly FAST_POLL_MAX_ATTEMPTS = 6;
  private readonly FAST_POLL_INITIAL_DELAY_MS = 2000;
  private readonly FAST_POLL_INTERVAL_MS = 3000;

  // Slow phase: 10 polls × 10 s = 100 s → 20 s + 100 s ≈ 120 s total window
  private readonly SLOW_POLL_MAX_ATTEMPTS = 10;
  private readonly SLOW_POLL_INTERVAL_MS = 10000;

  /**
   * Delay before auto-redirecting to the callback URL after CONFIRMED.
   * 9000 ms = one full 8.8 s animation rotation (Siyabonga → Enkosi → Dankie →
   * Thank you) with ~200 ms of buffer, so the user sees the complete hero cycle
   * before being taken away.
   */
  private readonly REDIRECT_DELAY_MS = 9000;

  private _orderId: string;

  constructor(private izingaService: IzingaOrderManagementService, activatedRoute: ActivatedRoute, private storage: StorageService) {
    this._orderId = activatedRoute.snapshot.paramMap.get('id');

    // Read messenger name persisted by TipComponent.startYocoPayment() before it
    // redirected here.  Wrapped in try/catch: private-mode browsers can throw.
    try {
      this._messengerNameFromStorage = sessionStorage.getItem(`messenger-${this._orderId}`);
    } catch (_) { /* storage unavailable — messengerName falls back gracefully */ }

    // Initial fetch: populates order data for the CONFIRMING context row.
    // The polling calls below will also refresh this.order.
    this.izingaService.getOrderById(this._orderId).subscribe({
      next: (order) => {
        this.order = order;
        // Fetch messenger profile for a personalised name in the DELAYED /
        // NETWORK_ERROR states.  Failure is silently swallowed — the fallback
        // chain in messengerName handles all missing-name cases.
        const messengerId = order?.shippingData?.messengerId;
        if (messengerId) {
          this.izingaService.getCustomerById(messengerId).subscribe({
            next: (profile) => { this._messengerProfile = profile; },
            error: (err: any) => {
              // R1: if the HTTP handler already wrote the error body to storage,
              // clear it — the failed profile fetch is a silent UX degradation,
              // not a user-visible error.  Only clear when the message matches
              // exactly, so an unrelated banner set by another call is never wiped.
              const bodyMsg: string | null = err?.error?.message ?? null;
              if (bodyMsg && this.storage.errorMessage === bodyMsg) {
                this.storage.errorMessage = null;
              }
            }
          });
        }
      }
    });

    const rawRef = activatedRoute.snapshot.queryParamMap.get('ref');
    if (rawRef && !this._isSelfRef(rawRef)) {
      this.redirectRef = rawRef;
    }

    // Start fast-phase polling after a 2 s initial delay so the backend can
    // process Yoco's confirmation before we first check.
    this._startPolling(this.FAST_POLL_INITIAL_DELAY_MS);
  }

  // ── Polling ────────────────────────────────────────────────────────────────

  private _startPolling(initialDelay: number): void {
    this.paymentState = 'CONFIRMING';
    this._fastPollAttempts = 0;
    this._slowPollAttempts = 0;
    this._pollGeneration++;          // invalidates in-flight responses from a previous run
    const gen = this._pollGeneration;

    this._initialPollTimer = setTimeout(() => {
      this._initialPollTimer = null;
      // Set up the fast-phase interval BEFORE firing the first poll so that
      // _clearPolling() inside the subscription can cancel it even when the
      // HTTP observable resolves synchronously (e.g. of() in tests).
      this._pollInterval = setInterval(() => this._executeFastPoll(gen), this.FAST_POLL_INTERVAL_MS);
      this._executeFastPoll(gen);
    }, initialDelay);
  }

  // ── Fast phase ─────────────────────────────────────────────────────────────

  private _executeFastPoll(gen: number): void {
    if (gen !== this._pollGeneration) return;
    if (this._fastPollAttempts >= this.FAST_POLL_MAX_ATTEMPTS) return;

    this._fastPollAttempts++;
    const isLastFast = this._fastPollAttempts === this.FAST_POLL_MAX_ATTEMPTS;

    // Clear the fast-phase interval before the last attempt so no extra ticks
    // queue up while we wait for the final fast-phase HTTP response.
    if (isLastFast) {
      if (this._pollInterval !== null) {
        clearInterval(this._pollInterval);
        this._pollInterval = null;
      }
    }

    this.izingaService.getOrderById(this._orderId).subscribe({
      next: (order) => {
        if (gen !== this._pollGeneration) return;
        this.order = order;

        if (order.shopPaid === true || order.stage === 'STAGE_7_ALL_PAID') {
          this._clearPolling();
          this.paymentState = 'CONFIRMED';
          this._startRedirectTimer();
        } else if (isLastFast) {
          // All fast polls exhausted — switch to slow phase.
          this._pollInterval = setInterval(
            () => this._executeSlowPoll(gen), this.SLOW_POLL_INTERVAL_MS
          );
        }
        // Otherwise: fast poll came back unpaid, interval will fire the next one.
      },
      error: () => {
        if (gen !== this._pollGeneration) return;
        this._clearPolling();
        this.paymentState = 'NETWORK_ERROR';
      }
    });
  }

  // ── Slow phase ─────────────────────────────────────────────────────────────

  private _executeSlowPoll(gen: number): void {
    if (gen !== this._pollGeneration) return;
    if (this._slowPollAttempts >= this.SLOW_POLL_MAX_ATTEMPTS) {
      // Guard: extra tick arrived after the last slow poll was already fired.
      this._clearPolling();
      this.paymentState = 'DELAYED';
      return;
    }

    this._slowPollAttempts++;
    const isLastSlow = this._slowPollAttempts === this.SLOW_POLL_MAX_ATTEMPTS;

    // Clear the interval before firing the last slow poll so no further ticks
    // arrive while awaiting the final response.
    if (isLastSlow) {
      if (this._pollInterval !== null) {
        clearInterval(this._pollInterval);
        this._pollInterval = null;
      }
    }

    this.izingaService.getOrderById(this._orderId).subscribe({
      next: (order) => {
        if (gen !== this._pollGeneration) return;
        this.order = order;

        if (order.shopPaid === true || order.stage === 'STAGE_7_ALL_PAID') {
          this._clearPolling();
          this.paymentState = 'CONFIRMED';
          this._startRedirectTimer();
        } else if (isLastSlow) {
          // Full 2-minute window exhausted with no confirmation.
          this.paymentState = 'DELAYED';
        }
        // Otherwise: slow poll came back unpaid, interval will fire the next one.
      },
      error: () => {
        if (gen !== this._pollGeneration) return;
        this._clearPolling();
        this.paymentState = 'NETWORK_ERROR';
      }
    });
  }

  // ── Shared helpers ─────────────────────────────────────────────────────────

  private _clearPolling(): void {
    if (this._initialPollTimer !== null) {
      clearTimeout(this._initialPollTimer);
      this._initialPollTimer = null;
    }
    if (this._pollInterval !== null) {
      clearInterval(this._pollInterval);
      this._pollInterval = null;
    }
  }

  // ── Redirect timer ─────────────────────────────────────────────────────────

  private _startRedirectTimer(): void {
    if (this.redirectRef) {
      this._redirectTimer = setTimeout(() => {
        this._redirectTimer = null;
        this._navigate(this.redirectRef);
      }, this.REDIRECT_DELAY_MS);
    }
  }

  // ── Public actions ─────────────────────────────────────────────────────────

  /** Restart both polling phases from CONFIRMING; available from NETWORK_ERROR. */
  tryAgain(): void {
    this._clearPolling();
    if (this._redirectTimer !== null) {
      clearTimeout(this._redirectTimer);
      this._redirectTimer = null;
    }
    // Fire first retry poll immediately (no initial delay — user already waiting).
    this._startPolling(0);
  }

  /** Navigate to the callback URL immediately, bypassing the 9 s auto-redirect. */
  continue(): void {
    if (this._redirectTimer !== null) {
      clearTimeout(this._redirectTimer);
      this._redirectTimer = null;
    }
    if (this.redirectRef) {
      this._navigate(this.redirectRef);
    }
  }

  /** Close the browser tab (DELAYED state ghost button). */
  closeWindow(): void {
    window.close();
  }

  // ── Lifecycle ──────────────────────────────────────────────────────────────

  ngOnDestroy(): void {
    // Invalidate the current generation first so any in-flight HTTP response
    // (e.g. a fast-phase poll that lands after destroy) cannot start the
    // slow-phase interval on an already-destroyed component instance.
    this._pollGeneration++;
    this._clearPolling();
    if (this._redirectTimer !== null) {
      clearTimeout(this._redirectTimer);
      this._redirectTimer = null;
    }
  }

  // ── Template helpers ───────────────────────────────────────────────────────

  /**
   * Returns the messenger's display name, title-cased.
   *
   * Fallback chain (first truthy value wins):
   *   1. Fetched UserProfile.name  — most accurate, available after the profile
   *      fetch resolves post initial order load.
   *   2. sessionStorage name       — written by TipComponent before redirect;
   *      available immediately on load.
   *   3. order.shippingData.toAddress — set from messanger.name when the tip
   *      order was created.
   *   4. 'your messenger'          — safe generic fallback.
   *
   * Failed profile fetch: no banner, no state change — this getter simply
   * uses the next level in the chain.
   */
  get messengerName(): string {
    if (this._messengerProfile?.name) {
      return this._toTitleCase(this._messengerProfile.name);
    }
    if (this._messengerNameFromStorage) {
      return this._toTitleCase(this._messengerNameFromStorage);
    }
    const toAddr = this.order?.shippingData?.toAddress;
    return toAddr ? this._toTitleCase(toAddr) : 'your messenger';
  }

  // ── Navigation seam (R4) ──────────────────────────────────────────────────

  /** Overridable in tests to avoid assigning to window.location.href. */
  protected _navigate(url: string): void {
    window.location.href = url;
  }

  /** Returns the current page href; overridable in tests. */
  protected currentHref(): string {
    return location.href;
  }

  /**
   * Fix 5: Returns true when `ref` resolves to the same origin+pathname as this
   * page, preventing the redirect timer from sending the user back to themselves.
   * Uses URL to handle relative refs and try/catch for malformed input.
   */
  private _isSelfRef(ref: string): boolean {
    try {
      const base = new URL(this.currentHref());
      const resolved = new URL(ref, base.href);
      return resolved.origin === base.origin && resolved.pathname === base.pathname;
    } catch {
      return false;
    }
  }

  /**
   * Converts a name string to title case.
   * "thabo mokoena" → "Thabo Mokoena"
   * R3: all-caps names (e.g. "THABO MOKOENA") are lowercased first so they
   * become "Thabo Mokoena" rather than passing through shouting. Mixed-case
   * names ("McKenzie", "DeVilliers") are left as typed.
   */
  private _toTitleCase(s: string): string {
    if (!s) return s;
    const normalised = s === s.toUpperCase() ? s.toLowerCase() : s;
    return normalised.replace(/\b\w/g, c => c.toUpperCase());
  }
}
