import { Component, OnDestroy } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Order } from 'src/app/model/order';
import { IzingaOrderManagementService } from 'src/app/service/izinga-order-management.service';

export type PaymentState = 'CONFIRMING' | 'CONFIRMED' | 'DELAYED' | 'NETWORK_ERROR';

@Component({
  selector: 'app-sucess',
  templateUrl: './sucess.component.html',
  styleUrls: ['./sucess.component.css']
})
export class SucessComponent implements OnDestroy {

  order: Order;
  redirectRef: string | null = null;
  paymentState: PaymentState = 'CONFIRMING';
  danceFileUrl: string = '';

  private _redirectTimer: ReturnType<typeof setTimeout> | null = null;
  private _initialPollTimer: ReturnType<typeof setTimeout> | null = null;
  private _pollInterval: ReturnType<typeof setInterval> | null = null;
  private _pollAttempts = 0;
  private _pollGeneration = 0;

  private readonly MAX_POLL_ATTEMPTS = 6;
  private readonly INITIAL_POLL_DELAY_MS = 2000;
  private readonly POLL_INTERVAL_MS = 3000;
  private _orderId: string;

  constructor(private izingaService: IzingaOrderManagementService, activatedRoute: ActivatedRoute) {
    this._orderId = activatedRoute.snapshot.paramMap.get('id');

    // Initial fetch: populates order data for the CONFIRMING context row.
    // The polling calls further below will also refresh this.order.
    this.izingaService.getOrderById(this._orderId).subscribe({
      next: (order) => { this.order = order; }
    });

    const rawRef = activatedRoute.snapshot.queryParamMap.get('ref');
    if (rawRef) {
      this.redirectRef = rawRef;
    }

    // Start polling after a 2 s initial delay so the backend can process
    // Yoco's confirmation before we first check.
    this._startPolling(this.INITIAL_POLL_DELAY_MS);
  }

  // ── Polling ────────────────────────────────────────────────────────────────

  private _startPolling(initialDelay: number): void {
    this.paymentState = 'CONFIRMING';
    this._pollAttempts = 0;
    this._pollGeneration++;          // invalidates any in-flight responses from a previous polling run
    const gen = this._pollGeneration;

    this._initialPollTimer = setTimeout(() => {
      this._initialPollTimer = null;
      // Set up the interval BEFORE firing the first poll so that _clearPolling()
      // inside _executePoll() can cancel it even when the HTTP observable resolves
      // synchronously (e.g. in tests that use of() — which is synchronous).
      this._pollInterval = setInterval(() => this._executePoll(gen), this.POLL_INTERVAL_MS);
      this._executePoll(gen);
    }, initialDelay);
  }

  private _executePoll(gen: number): void {
    if (gen !== this._pollGeneration) return;   // stale generation — ignore

    // Guard: if all allowed attempts have already been fired, do not send another
    // HTTP call; the DELAYED transition is handled when the last call returns.
    if (this._pollAttempts >= this.MAX_POLL_ATTEMPTS) return;

    this._pollAttempts++;
    const isLastAttempt = this._pollAttempts === this.MAX_POLL_ATTEMPTS;

    // Clear the interval once the last attempt is in-flight so no further ticks
    // queue up while we await the final response.
    if (isLastAttempt) {
      if (this._pollInterval !== null) {
        clearInterval(this._pollInterval);
        this._pollInterval = null;
      }
    }

    this.izingaService.getOrderById(this._orderId).subscribe({
      next: (order) => {
        if (gen !== this._pollGeneration) return;   // stale — discard

        this.order = order;

        if (order.shopPaid === true || order.stage === 'STAGE_7_ALL_PAID') {
          this._clearPolling();
          this.paymentState = 'CONFIRMED';
          this.danceFileUrl = this.getDanceFile();   // set once on CONFIRMED entry
          this._startRedirectTimer();
        } else if (isLastAttempt) {
          // All 6 polls exhausted without confirmation.
          this.paymentState = 'DELAYED';
        }
        // Otherwise: not last attempt, not paid — interval will fire the next poll.
      },
      error: () => {
        if (gen !== this._pollGeneration) return;
        this._clearPolling();
        this.paymentState = 'NETWORK_ERROR';
      }
    });
  }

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
        window.location.href = this.redirectRef;
      }, 3000);
    }
  }

  // ── Public actions ─────────────────────────────────────────────────────────

  /** Restart polling from CONFIRMING state; available from NETWORK_ERROR. */
  tryAgain(): void {
    this._clearPolling();
    if (this._redirectTimer !== null) {
      clearTimeout(this._redirectTimer);
      this._redirectTimer = null;
    }
    // Fire first retry poll immediately (no 2 s delay — user already waiting).
    this._startPolling(0);
  }

  /** Navigate to the callback URL immediately, bypassing the 3 s auto-redirect. */
  continue(): void {
    if (this._redirectTimer !== null) {
      clearTimeout(this._redirectTimer);
      this._redirectTimer = null;
    }
    if (this.redirectRef) {
      window.location.href = this.redirectRef;
    }
  }

  /** Close the browser tab (DELAYED state ghost button). */
  closeWindow(): void {
    window.close();
  }

  // ── Lifecycle ──────────────────────────────────────────────────────────────

  ngOnDestroy(): void {
    this._clearPolling();
    if (this._redirectTimer !== null) {
      clearTimeout(this._redirectTimer);
      this._redirectTimer = null;
    }
  }

  // ── Lottie helper ──────────────────────────────────────────────────────────

  getDanceFile(): string {
    const random = Math.random() * 3;
    let file = 'https://lottie.host/3b2b08ed-2c8f-4296-9a7e-fb39d0e48aa2/9MD0ZD3xpt.json';
    if (random >= 1) {
      file = 'https://lottie.host/353e9521-51e3-4830-aec9-dd16f10ba7ef/YsB7e7XBAq.json';
    }
    return file;
  }
}
