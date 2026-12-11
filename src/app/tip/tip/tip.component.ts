import { Component, ViewChild } from '@angular/core';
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
export class TipComponent {

  messanger: UserProfile
  messangerId: string
  cardId: string
  /** Set when a messengerId / linkCode lookup fails; shown above the search card. */
  messengerLookupError: string;
  /** True when the linkCode resolves to a card that exists but is not yet linked to anyone. */
  cardUnlinked = false;
  /** null so the number input starts empty rather than showing 0. */
  tipAmount: number = null
  tippingStore: StoreProfile
  mobileNumber: string;
  lookupError: string;

  /** Reference to the tip-amount ngModel so we can mark it touched on submit. */
  @ViewChild('tipAmountInput') tipAmountInput: NgModel;

  constructor(
    private izingaService: IzingaOrderManagementService,
    private route: ActivatedRoute,
    private router: Router,
    private storage: StorageService
  ) {}

  ngOnInit(): void {
    console.log(`Loading messanger details...`)
    this.route.queryParams.subscribe(queryParamMap => {
      this.messangerId = queryParamMap['messengerId']
      this.cardId = queryParamMap['linkCode']

      if(this.messangerId) {
        this.getCustomer(this.messangerId)
      } else if (this.cardId) {
        this.izingaService.getLinkedUserToCard(this.cardId)
        .subscribe({
            next: (mssg) => {
              if(mssg) {
                this.messangerId = mssg.userId;
                this.getCustomer(mssg.userId);
              } else {
                // Card exists in the system but has no linked user yet.
                // Do NOT redirect to onboard.izinga.co.za — that is a driver sign-up
                // site, not a tipping customer destination.  Show an inline notice
                // instead so the customer can search by phone number.
                this.cardUnlinked = true;
              }
            },
            error: (err: any) => {
              const status = err?.status;
              if (status === 404 || status === 410) {
                // Card not found — treat as unlinked
                this.cardUnlinked = true;
              } else {
                this.messengerLookupError = "We couldn't find that messenger. Search by phone number instead.";
              }
            }
        })
      } else {
        console.error("No user Id or cardId provided")
      }
    })

    this.izingaService.getStoreById(environment.tipStoreId)
      .subscribe(store => this.tippingStore = store)
  }
  
  /** Builds the earn.izinga.co.za link for the unlinked-card CTA.
   *  Appends ?linkCode=<UPPER_CODE> only when cardId is a valid 5-char alphanumeric code.
   */
  get linkMyCardHref(): string {
    if (this.cardId && /^[A-Z0-9]{5}$/i.test(this.cardId)) {
      return 'https://earn.izinga.co.za/?linkCode=' + encodeURIComponent(this.cardId.toUpperCase());
    }
    return 'https://earn.izinga.co.za/';
  }

  /** True when the entered amount is a real number within the allowed range. */
  get isValidAmount(): boolean {
    return this.tipAmount >= 10 && this.tipAmount <= 3000;
  }

  startYocoPayment() {
    // Guard: null/undefined/NaN all fail the >= check, so only a real number
    // in [10, 3000] reaches startOrder.  Mark the input touched so the
    // template's validation message becomes visible on the first submit attempt.
    if (!this.isValidAmount) {
      this.tipAmountInput?.control.markAsTouched();
      return;
    }

    console.log(`loading payment screen.. ${this.tipAmount}`)
    var stock = this.tippingStore.stockList[0]
    var order: Order = {
      shopId: this.tippingStore.id,
      orderType: Order.OrderTypeEnum.INSTORE,
      tip: this.tipAmount,
      basket : {
        items : [
          {
            name:  stock.name,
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
        additionalInstructions:  "",
        type: ShippingData.TypeEnum.DELIVERY
      }
    }
    this.izingaService.startOrder(order)
      .subscribe({
        next: (createdOrder) => {
          console.log("Tipping Order initiated... Redirecting to payment screen")
          // Persist messenger name so the success screen can personalise the message
          // without an extra profile fetch.  Wrapped in try/catch: private-mode
          // browsers and storage-full errors must not break the payment redirect.
          try {
            sessionStorage.setItem(`messenger-${createdOrder.id}`, this.messanger.name);
          } catch (_) { /* storage unavailable — success screen falls back gracefully */ }
          this.router.navigate([''], { queryParams: {"TransactionReference": createdOrder.id, "status": "init", "type": "yoco", "callback": window.location.origin} })
        },
        error: (err: HttpErrorResponse) => {
          this.storage.errorMessage = err?.error?.message || 'Could not start your order. Please try again.';
        }
      })
  }

  getCustomer(messangerId: string) {
    this.izingaService.getCustomerById(messangerId)
        .subscribe({
          next: (mssg) => {
            this.messanger = mssg;
            // Fix 2: clear both notice flags so neither lingers once a messenger is loaded
            this.cardUnlinked = false;
            this.messengerLookupError = null;
          },
          error: () => {
            this.messengerLookupError = "We couldn't find that messenger. Search by phone number instead.";
          }
        });
  }

  /** Fix 3: Enter on the phone field — marks touched, triggers lookup only when valid. */
  onMobileEnter(input: NgModel) {
    input.control.markAsTouched();
    if (input.valid) {
      this.lookupMessengerByMobile();
    }
  }

  /** Fix 6 / R6: Image (error) handler — replace broken messenger photo with the default avatar.
   *  Guards against an infinite loop: if the fallback asset itself fails to load,
   *  the browser fires (error) again.  We only swap when the current src is NOT
   *  already the resolved fallback URL.
   */
  onMessengerImageError(event: any) {
    const fallback = 'assets/images/ai-2.jpg';
    const img = event.target as HTMLImageElement;
    if (img.src !== window.location.origin + '/' + fallback) {
      img.src = fallback;
    }
  }

  lookupMessengerByMobile() {
    if(!this.mobileNumber) {
      console.error("No mobile number provided")
      return
    }
    this.lookupError = null;
    this.izingaService.getCustomerByPhoneNumber(this.mobileNumber)
      .subscribe({
        next: (mssg) => {
          if(mssg) {
            this.messanger = mssg;
            // Fix 2: clear notice flags so neither lingers once a messenger is loaded
            this.cardUnlinked = false;
            this.messengerLookupError = null;
          } else {
            this.lookupError = "No user found with that mobile number. Please check and try again."
          }
        },
        error: (err: HttpErrorResponse) => {
          if(err.status === 404) {
            this.lookupError = "No user found with that mobile number. Please check and try again."
          } else {
            // Non-404 (5xx, network failure) — fall back to global error banner
            this.storage.errorMessage = err.error?.message || "An unexpected error occurred. Please try again."
          }
        }
      })
  }

  clearLookupError() {
    this.lookupError = null;
  }
}

