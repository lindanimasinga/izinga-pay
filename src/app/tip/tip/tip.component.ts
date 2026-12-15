import { Component, ViewChild, ElementRef, HostListener, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { NgModel } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { Order } from 'src/app/model/order';
import { ShippingData } from 'src/app/model/shippingData';
import { StoreProfile } from 'src/app/model/storeProfile';
import { UserProfile } from 'src/app/model/userProfile';
import { IzingaOrderManagementService } from 'src/app/service/izinga-order-management.service';
import { StorageService } from 'src/app/service/storage-service.service';
import { environment } from 'src/environments/environment';
import { tipPayerId } from 'src/app/config/runtime-config';

@Component({
  selector: 'app-tip',
  templateUrl: './tip.component.html',
  styleUrls: ['./tip.component.css']
})
export class TipComponent implements OnInit {

  // ── Existing properties (unchanged) ───────────────────────────────────────
  messanger: UserProfile;
  messangerId: string;
  cardId: string;
  /** Set when a messengerId / linkCode lookup fails; shown above the search card. */
  messengerLookupError: string;
  /** True when the linkCode resolves to a card that exists but is not yet linked to anyone. */
  cardUnlinked = false;
  /** null so the amount input renders empty before a messenger is resolved. */
  tipAmount: number = null;
  tippingStore: StoreProfile;
  mobileNumber: string;
  lookupError: string;

  /** Reference to the custom amount ngModel so we can mark it touched on submit. */
  @ViewChild('tipAmountInput') tipAmountInput: NgModel;

  // ── Slider constants ───────────────────────────────────────────────────────
  readonly PRESETS: ReadonlyArray<number> = [20, 50, 100, 200];
  readonly SLIDER_MIN = 10;
  readonly SLIDER_MAX = 500;
  readonly SLIDER_STEP = 5;
  readonly SNAP_VALUES: ReadonlyArray<number> = [20, 50, 100, 150, 200, 250, 300, 500];
  readonly AMOUNT_MIN = 10;
  readonly AMOUNT_MAX = 3000;
  /**
   * OWQ-01 RESOLVED (2026-12-15) — copy approved by Lindani Masinga.
   * Change this one line when copy is revised.
   * No "withdrawal" to appear anywhere in the UI.
   */
  readonly FEE_EXPLAINER_BODY_TEMPLATE =
    'This covers payment processing so that {name} gets the full tip.';

  // ── Slider / UI state ──────────────────────────────────────────────────────
  sliderValue = 50;
  customAmount = '';
  isAboveSliderMax = false;
  isProcessing = false;
  showFeeExplainer = false;
  /** True once the custom input has been interacted with; gates error display. */
  customAmountTouched = false;
  /** True while the user is dragging the slider with mouse or touch. */
  private isDragging = false;

  // ── ViewChild refs ─────────────────────────────────────────────────────────
  @ViewChild('sliderTrack') sliderTrackRef: ElementRef<HTMLElement>;
  @ViewChild('feeExplainerBtn') feeExplainerBtnRef: ElementRef<HTMLButtonElement>;
  @ViewChild('feeSheetClose') feeSheetCloseRef: ElementRef<HTMLButtonElement>;

  constructor(
    private izingaService: IzingaOrderManagementService,
    private route: ActivatedRoute,
    private router: Router,
    private storage: StorageService
  ) {}

  ngOnInit(): void {
    console.log(`Loading messanger details...`);
    this.route.queryParams.subscribe(queryParamMap => {
      this.messangerId = queryParamMap['messengerId'];
      this.cardId = queryParamMap['linkCode'];

      if (this.messangerId) {
        this.getCustomer(this.messangerId);
      } else if (this.cardId) {
        this.izingaService.getLinkedUserToCard(this.cardId)
          .subscribe({
            next: (mssg) => {
              if (mssg) {
                this.messangerId = mssg.userId;
                this.getCustomer(mssg.userId);
              } else {
                this.cardUnlinked = true;
              }
            },
            error: (err: any) => {
              const status = err?.status;
              if (status === 404 || status === 410) {
                this.cardUnlinked = true;
              } else {
                this.messengerLookupError = "We couldn't find that messenger. Search by phone number instead.";
              }
            }
          });
      } else {
        console.error('No user Id or cardId provided');
      }
    });

    this.izingaService.getStoreById(environment.tipStoreId)
      .subscribe(store => this.tippingStore = store);
  }

  /** Builds the earn.izinga.co.za link for the unlinked-card CTA. */
  get linkMyCardHref(): string {
    if (this.cardId && /^[A-Z0-9]{5}$/i.test(this.cardId)) {
      return 'https://earn.izinga.co.za/?linkCode=' + encodeURIComponent(this.cardId.toUpperCase());
    }
    return 'https://earn.izinga.co.za/';
  }

  /** True when tipAmount is a real number within the allowed range. */
  get isValidAmount(): boolean {
    return this.tipAmount >= 10 && this.tipAmount <= 3000;
  }

  // ── Slider computed properties ─────────────────────────────────────────────

  /** Percentage (0–100) for the thumb and fill positions. */
  get thumbPositionPercent(): number {
    const v = Math.min(this.sliderValue, this.SLIDER_MAX);
    return ((v - this.SLIDER_MIN) / (this.SLIDER_MAX - this.SLIDER_MIN)) * 100;
  }

  /** Processing fee (rand). */
  get processingFee(): number {
    return (this.tipAmount || 0) * 0.065;
  }

  /** Total charged to card (rand). */
  get totalAmount(): number {
    return (this.tipAmount || 0) * 1.065;
  }

  /** Pay button label — REQ-09. */
  get payButtonLabel(): string {
    if (!this.isValidAmount) return 'Pay via Yoco';
    return `Pay R${this.totalAmount.toFixed(2)} via Yoco`;
  }

  /**
   * Accepted custom-amount format: one or more digits, optionally followed by a
   * single decimal separator ("." or ",") and further digits.
   * This rejects exponential notation ("1e3"), signs ("+5", "-10"), multiple
   * separators ("10,,5") and any letters — all of which type=text would otherwise
   * allow to reach parseFloat.
   */
  private readonly AMOUNT_FORMAT_RE = /^\d+([.,]\d*)?$/;

  /**
   * True when the custom input contains text that is out of the allowed range
   * or in an unrecognised format.
   * Empty/blank → not invalid (slider drives instead).
   * Comma is accepted as a decimal separator ("52,5" == 52.5).
   */
  get isCustomAmountInvalid(): boolean {
    const str = String(this.customAmount ?? '').trim();
    if (!str) return false;
    // Reject non-numeric formats before parseFloat: letters, 'e', signs, double separators
    if (!this.AMOUNT_FORMAT_RE.test(str)) return true;
    const v = parseFloat(str.replace(',', '.'));
    return isNaN(v) || v < this.AMOUNT_MIN || v > this.AMOUNT_MAX;
  }

  /**
   * Value shown in the amount readout pill.
   * When the custom field has content and matches the accepted format, shows the
   * typed value (even when out of range) so the user can see what they typed while
   * the error message explains the issue.
   * When the format is invalid (letters, 'e', etc.) the pill shows '—'.
   * When the field is empty, shows tipAmount. Falls back to '0'.
   */
  get displayAmount(): string {
    const str = String(this.customAmount ?? '').trim();
    if (str !== '') {
      if (this.AMOUNT_FORMAT_RE.test(str)) {
        const v = parseFloat(str.replace(',', '.'));
        if (!isNaN(v)) return parseFloat(v.toFixed(2)).toString();
      }
      return '—'; // malformed input (letters, 'e', etc.)
    }
    if (this.tipAmount == null) return '0';
    return parseFloat(this.tipAmount.toFixed(2)).toString();
  }

  /**
   * Processing fee formatted for display.
   * Shows '—' when tipAmount is null (invalid or not yet selected).
   */
  get processingFeeText(): string {
    if (this.tipAmount == null) return '—';
    return 'R' + (this.tipAmount * 0.065).toFixed(2);
  }

  /**
   * Total charged to card formatted for display.
   * Shows '—' when tipAmount is null (invalid or not yet selected).
   */
  get totalAmountText(): string {
    if (this.tipAmount == null) return '—';
    return 'R' + (this.tipAmount * 1.065).toFixed(2);
  }

  /** True when the Pay button should be disabled. */
  get isPayDisabled(): boolean {
    return !this.isValidAmount || this.isProcessing || this.isCustomAmountInvalid;
  }

  /**
   * Body text for the fee explanation bottom sheet.
   * Uses the FIRST word of the messenger's name in title case.
   * Falls back to "they" when the name is blank.
   */
  get feeExplainerBody(): string {
    const firstName = this.getMessengerFirstName();
    if (firstName === 'they') {
      // "they" is plural: "they get" not "they gets"
      return 'This covers payment processing so that they get the full tip.';
    }
    return this.FEE_EXPLAINER_BODY_TEMPLATE.replace('{name}', firstName);
  }

  // ── Slider methods ─────────────────────────────────────────────────────────

  /**
   * Snaps a value to the nearest round amount within ±7 units.
   * Returns the value unchanged when no snap value is within range.
   */
  snapToRound(value: number): number {
    for (const snap of this.SNAP_VALUES) {
      if (Math.abs(value - snap) <= 7) return snap;
    }
    return value;
  }

  /**
   * Native range input `input` event handler — fires continuously during keyboard
   * navigation (pointer-events:none on the native input so this is keyboard only).
   * No snap here; keyboard steps are discrete R5 moves.
   */
  onSliderInput(): void {
    // sliderValue is already updated by [(ngModel)]
    this.tipAmount = this.sliderValue;
    this.customAmount = '';
    this.customAmountTouched = false;
    this.isAboveSliderMax = false;
  }

  /** Called from the custom track on mousedown/touchstart — starts a drag. */
  onTrackPointerDown(clientX: number, currentTarget: HTMLElement): void {
    const rect = currentTarget.getBoundingClientRect();
    const pct = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
    const val = this.pctToAmount(pct);
    this.sliderValue = val;
    this.tipAmount = val;
    this.customAmount = '';
    this.customAmountTouched = false;
    this.isAboveSliderMax = false;
    this.isDragging = true;
  }

  onTrackMouseDown(event: MouseEvent): void {
    event.preventDefault();
    this.onTrackPointerDown(event.clientX, event.currentTarget as HTMLElement);
  }

  onTrackTouchStart(event: TouchEvent): void {
    event.preventDefault();
    this.onTrackPointerDown(event.changedTouches[0].clientX, event.currentTarget as HTMLElement);
  }

  @HostListener('document:mousemove', ['$event'])
  onDocumentMouseMove(event: MouseEvent): void {
    if (!this.isDragging) return;
    this.updateDragPosition(event.clientX);
  }

  @HostListener('document:mouseup')
  onDocumentMouseUp(): void {
    if (!this.isDragging) return;
    this.isDragging = false;
    this.applySnap();
  }

  @HostListener('document:touchmove', ['$event'])
  onDocumentTouchMove(event: TouchEvent): void {
    if (!this.isDragging) return;
    this.updateDragPosition(event.changedTouches[0].clientX);
  }

  @HostListener('document:touchend')
  onDocumentTouchEnd(): void {
    if (!this.isDragging) return;
    this.isDragging = false;
    this.applySnap();
  }

  /** Returns true when the given preset is the currently selected amount. */
  isPresetActive(preset: number): boolean {
    return this.tipAmount === preset;
  }

  /** Select a preset chip — sets amount, moves slider, clears custom input. */
  onPresetSelect(preset: number): void {
    this.tipAmount = preset;
    this.sliderValue = preset;
    this.customAmount = '';
    this.customAmountTouched = false;
    this.isAboveSliderMax = false;
  }

  /**
   * Custom amount input change handler.
   * Updates tipAmount and slider position on valid values.
   * Clears tipAmount (→ null) on invalid values so fee/total show '—' instead of
   * stale numbers from the previous valid selection.
   * Accepts comma as a decimal separator ("52,5" → 52.5).
   * Rejects non-numeric formats ("abc", "1e3", "10,,5") that type=text allows in.
   */
  onCustomAmountChange(): void {
    const str = String(this.customAmount ?? '').trim();
    if (!str) {
      // Field cleared: revert tip amount to current slider value
      this.tipAmount = this.sliderValue;
      this.isAboveSliderMax = false;
      this.customAmountTouched = false;
      return;
    }
    this.customAmountTouched = true;
    // Format guard: reject letters, exponential notation, signs, double separators
    if (!this.AMOUNT_FORMAT_RE.test(str)) {
      this.tipAmount = null;
      return;
    }
    const v = parseFloat(str.replace(',', '.'));
    if (isNaN(v) || v < this.AMOUNT_MIN || v > this.AMOUNT_MAX) {
      // Out of range: null-out tipAmount so processingFeeText/totalAmountText
      // show '—' and the pay button stays disabled — no stale values remain.
      this.tipAmount = null;
      return;
    }
    // Valid
    this.tipAmount = v;
    if (v <= this.SLIDER_MAX) {
      // Slider position snaps to nearest step; tipAmount keeps the exact typed value.
      const stepped = Math.round(v / this.SLIDER_STEP) * this.SLIDER_STEP;
      this.sliderValue = Math.max(this.SLIDER_MIN, Math.min(this.SLIDER_MAX, stepped));
      this.isAboveSliderMax = false;
    } else {
      this.sliderValue = this.SLIDER_MAX;
      this.isAboveSliderMax = true;
    }
  }

  // ── Fee explainer (bottom sheet) ───────────────────────────────────────────

  openFeeExplainer(): void {
    this.showFeeExplainer = true;
    // Focus the × button after Angular renders the sheet
    setTimeout(() => this.feeSheetCloseRef?.nativeElement?.focus(), 50);
  }

  closeFeeExplainer(): void {
    this.showFeeExplainer = false;
    // Return focus to the "?" button
    setTimeout(() => this.feeExplainerBtnRef?.nativeElement?.focus(), 50);
  }

  /** Closes the bottom sheet when the user taps on the scrim (outside the panel).
   *  Checks target === currentTarget so a click on the sheet body itself is ignored.
   */
  onScrimClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.closeFeeExplainer();
    }
  }

  @HostListener('document:keydown.escape')
  onDocumentEscape(): void {
    if (this.showFeeExplainer) {
      this.closeFeeExplainer();
    }
  }

  // ── Payment ────────────────────────────────────────────────────────────────

  startYocoPayment(): void {
    if (this.isProcessing) return;
    if (!this.isValidAmount || this.isCustomAmountInvalid) {
      this.customAmountTouched = true;
      return;
    }

    console.log(`loading payment screen.. ${this.tipAmount}`);
    this.isProcessing = true;

    const stock = this.tippingStore.stockList[0];
    const order: Order = {
      shopId: this.tippingStore.id,
      orderType: Order.OrderTypeEnum.INSTORE,
      tip: this.tipAmount,
      basket: {
        items: [
          {
            name: stock.name,
            image: stock.images[0],
            price: this.tipAmount,
            quantity: 1,
            options: []
          }
        ]
      },
      customerId: tipPayerId,
      shippingData: {
        fromAddress: this.tippingStore.name,
        toAddress: this.messanger.name,
        buildingType: ShippingData.BuildingTypeEnum.HOUSE,
        messengerId: this.messanger.id,
        additionalInstructions: '',
        type: ShippingData.TypeEnum.DELIVERY
      }
    };
    this.izingaService.startOrder(order)
      .subscribe({
        next: (createdOrder) => {
          this.isProcessing = false;
          console.log('Tipping Order initiated... Redirecting to payment screen');
          try {
            sessionStorage.setItem(`messenger-${createdOrder.id}`, this.messanger.name);
          } catch (_) { /* storage unavailable — success screen falls back gracefully */ }
          this.router.navigate([''], {
            queryParams: {
              TransactionReference: createdOrder.id,
              status: 'init',
              type: 'yoco',
              callback: window.location.origin
            }
          });
        },
        error: (err: HttpErrorResponse) => {
          this.isProcessing = false;
          this.storage.errorMessage = err?.error?.message || 'Could not start your order. Please try again.';
        }
      });
  }

  getCustomer(messangerId: string): void {
    this.izingaService.getCustomerById(messangerId)
      .subscribe({
        next: (mssg) => {
          this.messanger = mssg;
          this.cardUnlinked = false;
          this.messengerLookupError = null;
          this.setDefaultAmount();
        },
        error: () => {
          this.messengerLookupError = "We couldn't find that messenger. Search by phone number instead.";
        }
      });
  }

  /** Fix 3: Enter on the phone field — marks touched, triggers lookup only when valid. */
  onMobileEnter(input: NgModel): void {
    input.control.markAsTouched();
    if (input.valid) {
      this.lookupMessengerByMobile();
    }
  }

  /** Fix 6 / R6: Image (error) handler — replace broken messenger photo with the default avatar. */
  onMessengerImageError(event: any): void {
    const fallback = 'assets/images/ai-2.jpg';
    const img = event.target as HTMLImageElement;
    if (img.src !== window.location.origin + '/' + fallback) {
      img.src = fallback;
    }
  }

  lookupMessengerByMobile(): void {
    if (!this.mobileNumber) {
      console.error('No mobile number provided');
      return;
    }
    this.lookupError = null;
    this.izingaService.getCustomerByPhoneNumber(this.mobileNumber)
      .subscribe({
        next: (mssg) => {
          if (mssg) {
            this.messanger = mssg;
            this.cardUnlinked = false;
            this.messengerLookupError = null;
            this.setDefaultAmount();
          } else {
            this.lookupError = 'No user found with that mobile number. Please check and try again.';
          }
        },
        error: (err: HttpErrorResponse) => {
          if (err.status === 404) {
            this.lookupError = 'No user found with that mobile number. Please check and try again.';
          } else {
            this.storage.errorMessage = err.error?.message || 'An unexpected error occurred. Please try again.';
          }
        }
      });
  }

  clearLookupError(): void {
    this.lookupError = null;
  }

  // ── Private helpers ────────────────────────────────────────────────────────

  /** Set the default R50 selection once a messenger has been resolved. */
  private setDefaultAmount(): void {
    this.tipAmount = 50;
    this.sliderValue = 50;
    this.customAmount = '';
    this.customAmountTouched = false;
    this.isAboveSliderMax = false;
  }

  /**
   * Returns the messenger's first name in title case.
   * Falls back to "they" when the name is blank.
   */
  getMessengerFirstName(): string {
    const name = (this.messanger?.name || '').trim();
    if (!name) return 'they';
    const first = name.split(/\s+/)[0];
    return first.charAt(0).toUpperCase() + first.slice(1).toLowerCase();
  }

  /** Converts a track-percentage to a step-rounded amount. */
  pctToAmount(pct: number): number {
    const raw = this.SLIDER_MIN + (pct / 100) * (this.SLIDER_MAX - this.SLIDER_MIN);
    return Math.round(raw / this.SLIDER_STEP) * this.SLIDER_STEP;
  }

  private updateDragPosition(clientX: number): void {
    const rect = this.sliderTrackRef?.nativeElement?.getBoundingClientRect();
    if (!rect) return;
    const pct = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
    const val = this.pctToAmount(pct);
    this.sliderValue = val;
    this.tipAmount = val;
  }

  private applySnap(): void {
    const snapped = this.snapToRound(this.sliderValue);
    this.sliderValue = snapped;
    this.tipAmount = snapped;
  }
}
