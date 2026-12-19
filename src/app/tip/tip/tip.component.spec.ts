import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { By } from '@angular/platform-browser';
import { of, throwError } from 'rxjs';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { TipComponent } from './tip.component';
import { IzingaOrderManagementService } from 'src/app/service/izinga-order-management.service';
import { StorageService } from 'src/app/service/storage-service.service';
import { tipPayerId } from 'src/app/config/runtime-config';

describe('TipComponent', () => {
  let component: TipComponent;
  let fixture: ComponentFixture<TipComponent>;
  let izingaServiceSpy: jasmine.SpyObj<IzingaOrderManagementService>;
  let storageStub: { errorMessage: any };

  beforeEach(async () => {
    izingaServiceSpy = jasmine.createSpyObj('IzingaOrderManagementService', [
      'getStoreById',
      'getTipRecipient',
      'getLinkedUserToCard',
      'startOrder'
    ]);
    izingaServiceSpy.getStoreById.and.returnValue(of(null));
    izingaServiceSpy.getTipRecipient.and.returnValue(of(null));
    izingaServiceSpy.getLinkedUserToCard.and.returnValue(of(null));

    // Plain stub so component writes are reflected when the test reads them back
    storageStub = { errorMessage: null };

    await TestBed.configureTestingModule({
      declarations: [TipComponent],
      imports: [FormsModule],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        { provide: IzingaOrderManagementService, useValue: izingaServiceSpy },
        { provide: StorageService, useValue: storageStub },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { paramMap: convertToParamMap({}), queryParamMap: convertToParamMap({}) },
            queryParams: of({})
          }
        },
        { provide: Router, useValue: { navigate: jasmine.createSpy('navigate') } }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(TipComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should set customerId to the tip customer account id when initiating payment', () => {
    izingaServiceSpy.startOrder.and.returnValue(of({ id: 'tip-order-1' } as any));

    component.tippingStore = {
      id: 'store-123',
      name: 'iZinga Tip Store',
      stockList: [{ name: 'Tip', images: ['https://example.com/img.jpg'] }]
    } as any;
    component.messanger = { id: 'messenger-456', name: 'John Doe' } as any;
    component.tipAmount = 50;

    component.startYocoPayment();

    expect(izingaServiceSpy.startOrder).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({ customerId: tipPayerId })
    );
  });

  describe('tipAmount default and isValidAmount guard', () => {

    it('tipAmount starts as null so the input renders empty', () => {
      // A fresh component should not pre-fill with 0
      expect(component.tipAmount).toBeNull();
    });

    it('isValidAmount returns false for null amount', () => {
      component.tipAmount = null;
      expect(component.isValidAmount).toBeFalse();
    });

    it('isValidAmount returns false for 9 (below minimum)', () => {
      component.tipAmount = 9;
      expect(component.isValidAmount).toBeFalse();
    });

    it('isValidAmount returns false for 3001 (above maximum)', () => {
      component.tipAmount = 3001;
      expect(component.isValidAmount).toBeFalse();
    });

    it('isValidAmount returns true for 10 (minimum boundary)', () => {
      component.tipAmount = 10;
      expect(component.isValidAmount).toBeTrue();
    });

    it('isValidAmount returns true for 3000 (maximum boundary)', () => {
      component.tipAmount = 3000;
      expect(component.isValidAmount).toBeTrue();
    });

    it('startYocoPayment() should not call startOrder when tipAmount is null', () => {
      component.tipAmount = null;
      component.startYocoPayment();
      expect(izingaServiceSpy.startOrder).not.toHaveBeenCalled();
    });

    it('startYocoPayment() should not call startOrder when tipAmount is below 10', () => {
      component.tipAmount = 5;
      component.startYocoPayment();
      expect(izingaServiceSpy.startOrder).not.toHaveBeenCalled();
    });

    it('startYocoPayment() should not call startOrder when tipAmount is above 3000', () => {
      component.tipAmount = 5000;
      component.startYocoPayment();
      expect(izingaServiceSpy.startOrder).not.toHaveBeenCalled();
    });

  });

  describe('startYocoPayment() error handling', () => {

    beforeEach(() => {
      component.tippingStore = {
        id: 'store-123',
        name: 'iZinga Tip Store',
        stockList: [{ name: 'Tip', images: ['https://example.com/img.jpg'] }]
      } as any;
      component.messanger = { id: 'messenger-456', name: 'John Doe' } as any;
      component.tipAmount = 50;
    });

    it('should set storage.errorMessage to the server message when startOrder fails with a message', () => {
      const serverError = new HttpErrorResponse({ status: 500, error: { message: 'Order limit reached' } });
      izingaServiceSpy.startOrder.and.returnValue(throwError(serverError));

      component.startYocoPayment();

      expect(storageStub.errorMessage).toBe('Order limit reached');
    });

    it('should set a generic fallback when startOrder fails with an empty body (null error)', () => {
      const networkError = new HttpErrorResponse({ status: 0, error: null });
      izingaServiceSpy.startOrder.and.returnValue(throwError(networkError));

      component.startYocoPayment();

      expect(storageStub.errorMessage).toBe('Could not start your order. Please try again.');
    });

    it('should not throw when startOrder fails', () => {
      const error = new HttpErrorResponse({ status: 503, error: null });
      izingaServiceSpy.startOrder.and.returnValue(throwError(error));

      expect(() => component.startYocoPayment()).not.toThrow();
    });

  });

  describe('lookupMessengerByMobile()', () => {

    it('should set messanger and clear lookupError on successful lookup', () => {
      const mockUser = { id: 'user-1', name: 'Jane Doe', imageUrl: null } as any;
      izingaServiceSpy.getTipRecipient.and.returnValue(of(mockUser));
      component.mobileNumber = '0821234567';
      component.lookupError = 'stale error';

      component.lookupMessengerByMobile();

      expect(component.messanger).toEqual(mockUser);
      expect(component.lookupError).toBeNull();
      expect(storageStub.errorMessage).toBeNull();
    });

    it('should call getTipRecipient (not getCustomerByPhoneNumber) for phone lookups', () => {
      izingaServiceSpy.getTipRecipient.and.returnValue(of({ id: 'u1', name: 'Jane', imageUrl: null }));
      component.mobileNumber = '0821234567';

      component.lookupMessengerByMobile();

      expect(izingaServiceSpy.getTipRecipient).toHaveBeenCalledOnceWith('0821234567');
    });

    it('should set inline lookupError (not global banner) on a 404 response', () => {
      const error404 = new HttpErrorResponse({ status: 404, error: { message: 'Not found' } });
      izingaServiceSpy.getTipRecipient.and.returnValue(throwError(error404));
      component.mobileNumber = '0821234567';

      expect(() => component.lookupMessengerByMobile()).not.toThrow();

      expect(component.lookupError).toBe('No user found with that mobile number. Please check and try again.');
      expect(component.messanger).toBeNull();
      expect(storageStub.errorMessage).toBeNull();
    });

    it('should set global storage.errorMessage (not inline lookupError) on a 5xx error', () => {
      const error500 = new HttpErrorResponse({ status: 500, error: { message: 'Internal server error' } });
      izingaServiceSpy.getTipRecipient.and.returnValue(throwError(error500));
      component.mobileNumber = '0821234567';

      expect(() => component.lookupMessengerByMobile()).not.toThrow();

      expect(component.lookupError).toBeNull();
      expect(storageStub.errorMessage).toBe('Internal server error');
    });

    it('should not throw an unhandled exception on a network error (status 0)', () => {
      const networkError = new HttpErrorResponse({ status: 0, error: null });
      izingaServiceSpy.getTipRecipient.and.returnValue(throwError(networkError));
      component.mobileNumber = '0821234567';

      expect(() => component.lookupMessengerByMobile()).not.toThrow();

      expect(component.lookupError).toBeNull();
      expect(storageStub.errorMessage).toBe('An unexpected error occurred. Please try again.');
    });

    it('should clear lookupError before each new lookup attempt', () => {
      const error404 = new HttpErrorResponse({ status: 404, error: { message: 'Not found' } });
      izingaServiceSpy.getTipRecipient.and.returnValue(throwError(error404));
      component.mobileNumber = '0821234567';
      component.lookupMessengerByMobile();
      expect(component.lookupError).toBeTruthy();

      // Second attempt — succeeds
      const mockUser = { id: 'user-2', name: 'Valid User', imageUrl: null } as any;
      izingaServiceSpy.getTipRecipient.and.returnValue(of(mockUser));
      component.lookupMessengerByMobile();

      expect(component.lookupError).toBeNull();
      expect(component.messanger).toEqual(mockUser);
    });

    it('should clear lookupError when clearLookupError() is called (input change)', () => {
      component.lookupError = 'stale error';
      component.clearLookupError();
      expect(component.lookupError).toBeNull();
    });

  });
});

// ── Template tests (real template, fixes 1 / 3 / 5 / 6) ─────────────────────────────────
//
// These tests render the real component template in a TestBed-compiled fixture.
// NO_ERRORS_SCHEMA suppresses child-component errors; FormsModule drives ngModel.

describe('TipComponent — template: Fix 1 (validation outside input-group)', () => {
  let component: TipComponent;
  let fixture: ComponentFixture<TipComponent>;
  let izingaServiceSpy: jasmine.SpyObj<IzingaOrderManagementService>;

  beforeEach(async () => {
    izingaServiceSpy = jasmine.createSpyObj('IzingaOrderManagementService', [
      'getStoreById', 'getTipRecipient',
      'getLinkedUserToCard', 'startOrder'
    ]);
    izingaServiceSpy.getStoreById.and.returnValue(of(null));
    izingaServiceSpy.getTipRecipient.and.returnValue(of(null));
    izingaServiceSpy.getLinkedUserToCard.and.returnValue(of(null));

    await TestBed.configureTestingModule({
      declarations: [TipComponent],
      imports: [FormsModule],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        { provide: IzingaOrderManagementService, useValue: izingaServiceSpy },
        { provide: StorageService, useValue: { errorMessage: null } },
        {
          provide: ActivatedRoute,
          useValue: { queryParams: of({}), snapshot: { paramMap: convertToParamMap({}), queryParamMap: convertToParamMap({}) } }
        },
        { provide: Router, useValue: { navigate: jasmine.createSpy() } }
      ]
    }).compileComponents();
    fixture = TestBed.createComponent(TipComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('phone validation message is a sibling of the input, not inside it (PAY-RESKIN-01: .input-group removed)', fakeAsync(() => {
    const inputEl = fixture.debugElement.query(By.css('[name="mobileNumber"]'));
    // Trigger an invalid value and touch state so the *ngIf validation block renders
    inputEl.nativeElement.value = '123';
    inputEl.nativeElement.dispatchEvent(new Event('input'));
    inputEl.nativeElement.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
    tick();
    fixture.detectChanges();

    // .input-group wrapper was removed in PAY-RESKIN-01; input now uses .iz-input directly
    const inputGroup = fixture.debugElement.query(By.css('.input-group'));
    expect(inputGroup).toBeNull();  // .input-group must NOT exist — removed in PAY-RESKIN-01

    // The input must carry the error class
    expect(inputEl.nativeElement.classList.contains('iz-input--error')).toBeTrue();

    // Validation must follow as a sibling of the input (not inside it)
    const siblingError = inputEl.nativeElement.nextElementSibling as HTMLElement;
    expect(siblingError).not.toBeNull();
    expect(siblingError.classList.contains('text-danger')).toBeTrue();
  }));
});

describe('TipComponent — template: Fix 3 (Enter key)', () => {
  let component: TipComponent;
  let fixture: ComponentFixture<TipComponent>;
  let izingaServiceSpy: jasmine.SpyObj<IzingaOrderManagementService>;

  beforeEach(async () => {
    izingaServiceSpy = jasmine.createSpyObj('IzingaOrderManagementService', [
      'getStoreById', 'getTipRecipient',
      'getLinkedUserToCard', 'startOrder'
    ]);
    izingaServiceSpy.getStoreById.and.returnValue(of(null));
    izingaServiceSpy.getTipRecipient.and.returnValue(of({ id: 'u1', name: 'Jane', imageUrl: null }));
    izingaServiceSpy.getLinkedUserToCard.and.returnValue(of(null));

    await TestBed.configureTestingModule({
      declarations: [TipComponent],
      imports: [FormsModule],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        { provide: IzingaOrderManagementService, useValue: izingaServiceSpy },
        { provide: StorageService, useValue: { errorMessage: null } },
        {
          provide: ActivatedRoute,
          useValue: { queryParams: of({}), snapshot: { paramMap: convertToParamMap({}), queryParamMap: convertToParamMap({}) } }
        },
        { provide: Router, useValue: { navigate: jasmine.createSpy() } }
      ]
    }).compileComponents();
    fixture = TestBed.createComponent(TipComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('Enter on a valid phone number triggers lookupMessengerByMobile()', fakeAsync(() => {
    const inputEl = fixture.debugElement.query(By.css('[name="mobileNumber"]'));
    inputEl.nativeElement.value = '0821234567';
    inputEl.nativeElement.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    tick();
    fixture.detectChanges();

    inputEl.nativeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    fixture.detectChanges();
    tick();

    expect(izingaServiceSpy.getTipRecipient).toHaveBeenCalled();
  }));

  it('Enter on an invalid phone number does NOT trigger lookup', fakeAsync(() => {
    const inputEl = fixture.debugElement.query(By.css('[name="mobileNumber"]'));
    inputEl.nativeElement.value = '123';
    inputEl.nativeElement.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    tick();

    inputEl.nativeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    fixture.detectChanges();
    tick();

    expect(izingaServiceSpy.getTipRecipient).not.toHaveBeenCalled();
  }));

  it('Enter on the amount field with a valid amount calls startOrder (same guard as Continue button)', fakeAsync(() => {
    izingaServiceSpy.startOrder.and.returnValue(of({ id: 'order-1' } as any));
    component.tippingStore = {
      id: 'store-1', name: 'Store', stockList: [{ name: 'Tip', images: ['img.jpg'] }]
    } as any;
    component.messanger = { id: 'mess-1', name: 'Jane', imageUrl: null } as any;
    component.tipAmount = 50;
    fixture.detectChanges();
    tick();
    fixture.detectChanges();

    const amountInput = fixture.debugElement.query(By.css('[name="tipAmount"]'));
    expect(amountInput).not.toBeNull('amount input must render when messanger is set');

    amountInput.nativeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    fixture.detectChanges();
    tick();

    expect(izingaServiceSpy.startOrder).toHaveBeenCalled();
  }));

  it('Enter on the amount field with an invalid amount does NOT call startOrder', fakeAsync(() => {
    component.messanger = { id: 'mess-1', name: 'Jane', imageUrl: null } as any;
    component.tipAmount = null;
    fixture.detectChanges();
    tick();
    fixture.detectChanges();

    const amountInput = fixture.debugElement.query(By.css('[name="tipAmount"]'));
    amountInput.nativeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    fixture.detectChanges();
    tick();

    expect(izingaServiceSpy.startOrder).not.toHaveBeenCalled();
  }));
});

describe('TipComponent — template: Fix 5 (messengerLookupError)', () => {
  let component: TipComponent;
  let fixture: ComponentFixture<TipComponent>;
  let izingaServiceSpy: jasmine.SpyObj<IzingaOrderManagementService>;

  beforeEach(async () => {
    izingaServiceSpy = jasmine.createSpyObj('IzingaOrderManagementService', [
      'getStoreById', 'getTipRecipient',
      'getLinkedUserToCard', 'startOrder'
    ]);
    izingaServiceSpy.getStoreById.and.returnValue(of(null));
    izingaServiceSpy.getTipRecipient.and.returnValue(of(null));
    izingaServiceSpy.getLinkedUserToCard.and.returnValue(of(null));

    await TestBed.configureTestingModule({
      declarations: [TipComponent],
      imports: [FormsModule],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        { provide: IzingaOrderManagementService, useValue: izingaServiceSpy },
        { provide: StorageService, useValue: { errorMessage: null } },
        {
          provide: ActivatedRoute,
          useValue: { queryParams: of({}), snapshot: { paramMap: convertToParamMap({}), queryParamMap: convertToParamMap({}) } }
        },
        { provide: Router, useValue: { navigate: jasmine.createSpy() } }
      ]
    }).compileComponents();
    fixture = TestBed.createComponent(TipComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('sets messengerLookupError when getTipRecipient fails', () => {
    izingaServiceSpy.getTipRecipient.and.returnValue(
      throwError(new HttpErrorResponse({ status: 404 }))
    );
    component.getCustomer('unknown-id');
    expect(component.messengerLookupError).toBe(
      "We couldn't find that messenger. Search by phone number instead."
    );
  });

  it('getCustomer() calls getTipRecipient (not getCustomerById) with the given id', () => {
    izingaServiceSpy.getTipRecipient.and.returnValue(
      of({ id: 'u1', name: 'Jane', imageUrl: null })
    );
    component.getCustomer('u1');
    expect(izingaServiceSpy.getTipRecipient).toHaveBeenCalledOnceWith('u1');
  });

  it('shows messengerLookupError inside the card body (Fix 1 — moved in-card)', fakeAsync(() => {
    component.messengerLookupError = "We couldn't find that messenger. Search by phone number instead.";
    fixture.detectChanges();
    tick();
    fixture.detectChanges();

    // After Fix 1 the error div has no .text-danger class — find it by text content
    const cardBody = fixture.debugElement.query(By.css('.card-body'));
    expect(cardBody).not.toBeNull('.card-body must exist');
    const errorEl = Array.from(cardBody.nativeElement.querySelectorAll('div'))
      .find((el: Element) => (el as HTMLElement).textContent.includes("We couldn't find that messenger")) as HTMLElement | undefined;
    expect(errorEl).not.toBeUndefined('error text must render when messengerLookupError is set');

    // The error div must be INSIDE .card-body (not above the card)
    expect(cardBody.nativeElement.contains(errorEl)).toBeTrue();
  }));

  it('does not throw when getTipRecipient errors', () => {
    izingaServiceSpy.getTipRecipient.and.returnValue(
      throwError(new HttpErrorResponse({ status: 500 }))
    );
    expect(() => component.getCustomer('any-id')).not.toThrow();
  });
});

describe('TipComponent — template: Fix 6 (messenger image fallback)', () => {
  let component: TipComponent;
  let fixture: ComponentFixture<TipComponent>;

  beforeEach(async () => {
    const spy = jasmine.createSpyObj('IzingaOrderManagementService', [
      'getStoreById', 'getTipRecipient',
      'getLinkedUserToCard', 'startOrder'
    ]);
    spy.getStoreById.and.returnValue(of(null));
    spy.getTipRecipient.and.returnValue(of(null));
    spy.getLinkedUserToCard.and.returnValue(of(null));

    await TestBed.configureTestingModule({
      declarations: [TipComponent],
      imports: [FormsModule],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        { provide: IzingaOrderManagementService, useValue: spy },
        { provide: StorageService, useValue: { errorMessage: null } },
        {
          provide: ActivatedRoute,
          useValue: { queryParams: of({}), snapshot: { paramMap: convertToParamMap({}), queryParamMap: convertToParamMap({}) } }
        },
        { provide: Router, useValue: { navigate: jasmine.createSpy() } }
      ]
    }).compileComponents();
    fixture = TestBed.createComponent(TipComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('messenger image uses default src when imageUrl is null', fakeAsync(() => {
    component.messanger = { id: '1', name: 'Test User', imageUrl: null } as any;
    fixture.detectChanges();
    tick();
    fixture.detectChanges();

    const img = fixture.debugElement.query(By.css('img.welcome-logo'));
    expect(img.nativeElement.src).toMatch(/ai-2\.jpg/);
  }));

  it('messenger image uses default src when imageUrl is empty string', fakeAsync(() => {
    component.messanger = { id: '1', name: 'Test User', imageUrl: '' } as any;
    fixture.detectChanges();
    tick();
    fixture.detectChanges();

    const img = fixture.debugElement.query(By.css('img.welcome-logo'));
    expect(img.nativeElement.src).toMatch(/ai-2\.jpg/);
  }));

  it('messenger image uses provided imageUrl when present', fakeAsync(() => {
    component.messanger = { id: '1', name: 'Test', imageUrl: 'https://example.com/photo.jpg' } as any;
    fixture.detectChanges();
    tick();
    fixture.detectChanges();

    const img = fixture.debugElement.query(By.css('img.welcome-logo'));
    expect(img.nativeElement.src).toBe('https://example.com/photo.jpg');
  }));

  it('onMessengerImageError replaces img src with the default avatar', () => {
    const imgEl = document.createElement('img');
    const event = { target: imgEl } as unknown as Event;
    component.onMessengerImageError(event);
    expect(imgEl.src).toMatch(/ai-2\.jpg/);
  });
});

// ── Template tests: Fix A (unlinked / not-found card) ───────────────────────
//
// getLinkedUserToCard null body → cardUnlinked = true; no window.location.href
// getLinkedUserToCard 404/410 → cardUnlinked = true
// getLinkedUserToCard linked card → loads normally (no notice)

describe('TipComponent — template: Fix A (unlinked / not-found card)', () => {
  let component: TipComponent;
  let fixture: ComponentFixture<TipComponent>;
  let izingaServiceSpy: jasmine.SpyObj<IzingaOrderManagementService>;

  function buildModule(linkCodeResponse: any) {
    return TestBed.configureTestingModule({
      declarations: [TipComponent],
      imports: [FormsModule],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        { provide: IzingaOrderManagementService, useValue: izingaServiceSpy },
        { provide: StorageService, useValue: { errorMessage: null } },
        {
          provide: ActivatedRoute,
          useValue: {
            queryParams: of({ linkCode: 'QR-001' }),
            snapshot: {
              paramMap: convertToParamMap({}),
              queryParamMap: convertToParamMap({ linkCode: 'QR-001' })
            }
          }
        },
        { provide: Router, useValue: { navigate: jasmine.createSpy() } }
      ]
    }).compileComponents();
  }

  beforeEach(() => {
    izingaServiceSpy = jasmine.createSpyObj('IzingaOrderManagementService', [
      'getStoreById', 'getTipRecipient',
      'getLinkedUserToCard', 'startOrder'
    ]);
    izingaServiceSpy.getStoreById.and.returnValue(of(null));
    izingaServiceSpy.getTipRecipient.and.returnValue(of(null));
  });

  afterEach(() => TestBed.resetTestingModule());

  it('null body response → cardUnlinked = true (card unlinked, no driver-site redirect)', async () => {
    izingaServiceSpy.getLinkedUserToCard.and.returnValue(of(null));
    await buildModule(null);
    fixture = TestBed.createComponent(TipComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    // cardUnlinked must be set — the old window.location.href redirect is gone
    expect(component.cardUnlinked).toBeTrue();
    // messangerId and messanger must NOT be populated
    expect(component.messangerId).toBeFalsy();
    expect(component.messanger).toBeFalsy();
  });

  it('null body response → shows unlinked card notice inside .card-body (R7)', fakeAsync(async () => {
    izingaServiceSpy.getLinkedUserToCard.and.returnValue(of(null));
    await buildModule(null);
    fixture = TestBed.createComponent(TipComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    tick();
    fixture.detectChanges();

    // Fix 1: notice is now INSIDE the card; paragraph has no .text-danger class
    const cardBody = fixture.debugElement.query(By.css('.card-body'));
    expect(cardBody).not.toBeNull('.card-body must exist');
    const noticePara = Array.from(cardBody.nativeElement.querySelectorAll('p'))
      .find((el: Element) => (el as HTMLElement).textContent.includes("This card isn't linked to anyone yet")) as HTMLElement | undefined;
    expect(noticePara).not.toBeUndefined('unlinked notice paragraph must render inside .card-body');

    const link = fixture.debugElement.query(By.css('a.card-link-cta'));
    expect(link).not.toBeNull('card-link-cta must be present');
    expect(link.nativeElement.getAttribute('href')).toContain('earn.izinga.co.za');
    expect(link.nativeElement.getAttribute('target')).toBe('_blank');
    expect(link.nativeElement.getAttribute('rel')).toContain('noopener');
    expect(link.nativeElement.getAttribute('rel')).toContain('noreferrer');
    expect(link.nativeElement.getAttribute('aria-label')).toBe('Link my card — opens in a new tab');
    expect(link.nativeElement.textContent).toContain('Link my card');

    // No element must reference onboard.izinga.co.za
    expect(fixture.nativeElement.innerHTML).not.toContain('onboard.izinga.co.za');
    // R7: no navigation must have occurred
    expect(window.location.href).not.toContain('onboard.izinga.co.za');
  }));

  it('404 error response → cardUnlinked = true; notice renders in .card-body (R7)', fakeAsync(async () => {
    izingaServiceSpy.getLinkedUserToCard.and.returnValue(
      throwError(new HttpErrorResponse({ status: 404 }))
    );
    await buildModule(null);
    fixture = TestBed.createComponent(TipComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    tick();
    fixture.detectChanges();

    expect(component.cardUnlinked).toBeTrue();
    expect(component.messengerLookupError).toBeFalsy();

    // R7: DOM assertion — notice must be inside .card-body
    const cardBody = fixture.debugElement.query(By.css('.card-body'));
    const link = fixture.debugElement.query(By.css('a.card-link-cta'));
    expect(link).not.toBeNull('card-link-cta must render for 404');
    expect(link.nativeElement.getAttribute('href')).toContain('earn.izinga.co.za');
    expect(cardBody.nativeElement.contains(link.nativeElement)).toBeTrue();
    expect(fixture.nativeElement.innerHTML).not.toContain('onboard.izinga.co.za');
    expect(window.location.href).not.toContain('onboard.izinga.co.za');
  }));

  it('410 error response → cardUnlinked = true; notice renders in .card-body (R7)', fakeAsync(async () => {
    izingaServiceSpy.getLinkedUserToCard.and.returnValue(
      throwError(new HttpErrorResponse({ status: 410 }))
    );
    await buildModule(null);
    fixture = TestBed.createComponent(TipComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    tick();
    fixture.detectChanges();

    expect(component.cardUnlinked).toBeTrue();

    // R7: DOM assertion — notice must be inside .card-body
    const cardBody = fixture.debugElement.query(By.css('.card-body'));
    const link = fixture.debugElement.query(By.css('a.card-link-cta'));
    expect(link).not.toBeNull('card-link-cta must render for 410');
    expect(link.nativeElement.getAttribute('href')).toContain('earn.izinga.co.za');
    expect(cardBody.nativeElement.contains(link.nativeElement)).toBeTrue();
    expect(fixture.nativeElement.innerHTML).not.toContain('onboard.izinga.co.za');
  }));

  it('other error response → messengerLookupError set, cardUnlinked stays false', fakeAsync(async () => {
    izingaServiceSpy.getLinkedUserToCard.and.returnValue(
      throwError(new HttpErrorResponse({ status: 500 }))
    );
    await buildModule(null);
    fixture = TestBed.createComponent(TipComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    tick();

    expect(component.cardUnlinked).toBeFalse();
    expect(component.messengerLookupError).toContain("couldn't find that messenger");
  }));

  it('linked card response → cardUnlinked stays false and loads normally', fakeAsync(async () => {
    izingaServiceSpy.getLinkedUserToCard.and.returnValue(of({ userId: 'user-1' } as any));
    izingaServiceSpy.getTipRecipient.and.returnValue(of({ id: 'user-1', name: 'Jane', imageUrl: null }));
    await buildModule(null);
    fixture = TestBed.createComponent(TipComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    tick();

    expect(component.cardUnlinked).toBeFalse();
    expect(component.messangerId).toBe('user-1');
  }));
});

// ── Fix 2, Fix 3, R6 (round 2 code-review fixes) ─────────────────────────────────────────

describe('TipComponent — Fix 2 (notices clear on messenger load)', () => {
  let component: TipComponent;
  let fixture: ComponentFixture<TipComponent>;
  let izingaServiceSpy: jasmine.SpyObj<IzingaOrderManagementService>;

  beforeEach(async () => {
    izingaServiceSpy = jasmine.createSpyObj('IzingaOrderManagementService', [
      'getStoreById', 'getTipRecipient',
      'getLinkedUserToCard', 'startOrder'
    ]);
    izingaServiceSpy.getStoreById.and.returnValue(of(null));
    izingaServiceSpy.getTipRecipient.and.returnValue(of(null));
    izingaServiceSpy.getLinkedUserToCard.and.returnValue(of(null));

    await TestBed.configureTestingModule({
      declarations: [TipComponent],
      imports: [FormsModule],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        { provide: IzingaOrderManagementService, useValue: izingaServiceSpy },
        { provide: StorageService, useValue: { errorMessage: null } },
        {
          provide: ActivatedRoute,
          useValue: { queryParams: of({}), snapshot: { paramMap: convertToParamMap({}), queryParamMap: convertToParamMap({}) } }
        },
        { provide: Router, useValue: { navigate: jasmine.createSpy() } }
      ]
    }).compileComponents();
    fixture = TestBed.createComponent(TipComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('Fix 2 TS: getCustomer() success clears cardUnlinked and messengerLookupError', () => {
    const mockUser = { id: 'u1', name: 'Jane', imageUrl: null } as any;
    izingaServiceSpy.getTipRecipient.and.returnValue(of(mockUser));
    // Pre-set both flags to truthy values
    component.cardUnlinked = true;
    component.messengerLookupError = 'some prior error';

    component.getCustomer('u1');

    expect(component.messanger).toEqual(mockUser);
    expect(component.cardUnlinked).toBeFalse();
    expect(component.messengerLookupError).toBeNull();
  });

  it('Fix 2 DOM: cardUnlinked notice disappears once messanger is set', fakeAsync(() => {
    // Start with cardUnlinked = true, no messenger
    component.cardUnlinked = true;
    component.messanger = null;
    fixture.detectChanges();
    tick();
    fixture.detectChanges();

    // Notice link must render
    let link = fixture.debugElement.query(By.css('a.card-link-cta'));
    expect(link).not.toBeNull('card-link-cta must render when cardUnlinked=true and messanger=null');

    // Now a messenger loads
    component.messanger = { id: 'u1', name: 'Jane' } as any;
    fixture.detectChanges();
    tick();
    fixture.detectChanges();

    link = fixture.debugElement.query(By.css('a.card-link-cta'));
    expect(link).toBeNull('card-link-cta must disappear once messanger is set');
  }));

  it('Fix 2 DOM: messengerLookupError notice disappears once messanger is set', fakeAsync(() => {
    component.messengerLookupError = "We couldn't find that messenger. Search by phone number instead.";
    component.messanger = null;
    fixture.detectChanges();
    tick();
    fixture.detectChanges();

    const cardBody = fixture.debugElement.query(By.css('.card-body'));
    const errorElBefore = Array.from(cardBody.nativeElement.querySelectorAll('div'))
      .find((el: Element) => (el as HTMLElement).textContent.includes("We couldn't find that messenger")) as HTMLElement | undefined;
    expect(errorElBefore).not.toBeUndefined('error notice must render before messenger loads');

    // Now a messenger loads
    component.messanger = { id: 'u1', name: 'Jane' } as any;
    fixture.detectChanges();
    tick();
    fixture.detectChanges();

    const errorElAfter = Array.from(cardBody.nativeElement.querySelectorAll('div'))
      .find((el: Element) => (el as HTMLElement).textContent.includes("We couldn't find that messenger")) as HTMLElement | undefined;
    expect(errorElAfter).toBeUndefined('error notice must disappear once messanger is set');
  }));
});

describe('TipComponent — Fix 3 (text-capitalize name in intro)', () => {
  let component: TipComponent;
  let fixture: ComponentFixture<TipComponent>;

  beforeEach(async () => {
    const spy = jasmine.createSpyObj('IzingaOrderManagementService', [
      'getStoreById', 'getTipRecipient',
      'getLinkedUserToCard', 'startOrder'
    ]);
    spy.getStoreById.and.returnValue(of(null));
    spy.getTipRecipient.and.returnValue(of(null));
    spy.getLinkedUserToCard.and.returnValue(of(null));

    await TestBed.configureTestingModule({
      declarations: [TipComponent],
      imports: [FormsModule],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        { provide: IzingaOrderManagementService, useValue: spy },
        { provide: StorageService, useValue: { errorMessage: null } },
        {
          provide: ActivatedRoute,
          useValue: { queryParams: of({}), snapshot: { paramMap: convertToParamMap({}), queryParamMap: convertToParamMap({}) } }
        },
        { provide: Router, useValue: { navigate: jasmine.createSpy() } }
      ]
    }).compileComponents();
    fixture = TestBed.createComponent(TipComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('Fix 3: intro sentence wraps messenger name in .text-capitalize span', fakeAsync(() => {
    component.messanger = { id: 'u1', name: 'thabo mokoena' } as any;
    fixture.detectChanges();
    tick();
    fixture.detectChanges();

    // Find the intro paragraph
    const paras = fixture.debugElement.queryAll(By.css('p'));
    const introPara = paras.find(p =>
      (p.nativeElement as HTMLElement).textContent.includes('You are tipping')
    );
    expect(introPara).not.toBeUndefined('intro sentence paragraph must render');

    const nameSpan = (introPara.nativeElement as HTMLElement).querySelector('.text-capitalize');
    expect(nameSpan).not.toBeNull('.text-capitalize span must exist inside the intro paragraph');
    expect(nameSpan.textContent).toBe('thabo mokoena');
  }));
});

describe('TipComponent — R6 (fallback guard)', () => {
  let component: TipComponent;
  let fixture: ComponentFixture<TipComponent>;

  beforeEach(async () => {
    const spy = jasmine.createSpyObj('IzingaOrderManagementService', [
      'getStoreById', 'getTipRecipient',
      'getLinkedUserToCard', 'startOrder'
    ]);
    spy.getStoreById.and.returnValue(of(null));
    spy.getTipRecipient.and.returnValue(of(null));
    spy.getLinkedUserToCard.and.returnValue(of(null));

    await TestBed.configureTestingModule({
      declarations: [TipComponent],
      imports: [FormsModule],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        { provide: IzingaOrderManagementService, useValue: spy },
        { provide: StorageService, useValue: { errorMessage: null } },
        {
          provide: ActivatedRoute,
          useValue: { queryParams: of({}), snapshot: { paramMap: convertToParamMap({}), queryParamMap: convertToParamMap({}) } }
        },
        { provide: Router, useValue: { navigate: jasmine.createSpy() } }
      ]
    }).compileComponents();
    fixture = TestBed.createComponent(TipComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('R6: onMessengerImageError does NOT reassign src when it is already the fallback', () => {
    const imgEl = document.createElement('img');
    // Pre-set src to the resolved fallback URL
    imgEl.src = window.location.origin + '/assets/images/ai-2.jpg';
    const srcBefore = imgEl.src;
    const event = { target: imgEl } as any;
    component.onMessengerImageError(event);
    expect(imgEl.src).toBe(srcBefore);
  });
});

// ── linkMyCardHref getter ─────────────────────────────────────────────────────────────────

describe('TipComponent — linkMyCardHref getter', () => {
  let component: TipComponent;
  let fixture: ComponentFixture<TipComponent>;

  beforeEach(async () => {
    const spy = jasmine.createSpyObj('IzingaOrderManagementService', [
      'getStoreById', 'getTipRecipient',
      'getLinkedUserToCard', 'startOrder'
    ]);
    spy.getStoreById.and.returnValue(of(null));
    spy.getTipRecipient.and.returnValue(of(null));
    spy.getLinkedUserToCard.and.returnValue(of(null));

    await TestBed.configureTestingModule({
      declarations: [TipComponent],
      imports: [FormsModule],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        { provide: IzingaOrderManagementService, useValue: spy },
        { provide: StorageService, useValue: { errorMessage: null } },
        {
          provide: ActivatedRoute,
          useValue: { queryParams: of({}), snapshot: { paramMap: convertToParamMap({}), queryParamMap: convertToParamMap({}) } }
        },
        { provide: Router, useValue: { navigate: jasmine.createSpy() } }
      ]
    }).compileComponents();
    fixture = TestBed.createComponent(TipComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('returns plain earn URL when cardId is absent', () => {
    component.cardId = undefined;
    expect(component.linkMyCardHref).toBe('https://earn.izinga.co.za/');
  });

  it('returns plain earn URL when cardId is empty string', () => {
    component.cardId = '';
    expect(component.linkMyCardHref).toBe('https://earn.izinga.co.za/');
  });

  it('returns plain earn URL when cardId fails the 5-char regex (too long)', () => {
    component.cardId = 'QR-001';
    expect(component.linkMyCardHref).toBe('https://earn.izinga.co.za/');
  });

  it('returns plain earn URL when cardId fails the 5-char regex (contains hyphen)', () => {
    component.cardId = 'AB-12';
    expect(component.linkMyCardHref).toBe('https://earn.izinga.co.za/');
  });

  it('appends uppercased code when cardId is exactly 5 alphanumeric chars (lowercase input)', () => {
    component.cardId = 'ab123';
    expect(component.linkMyCardHref).toBe('https://earn.izinga.co.za/?linkCode=AB123');
  });

  it('appends uppercased code when cardId is exactly 5 alphanumeric chars (already uppercase)', () => {
    component.cardId = 'XY7Z2';
    expect(component.linkMyCardHref).toBe('https://earn.izinga.co.za/?linkCode=XY7Z2');
  });

  it('appends uppercased code when cardId is all digits', () => {
    component.cardId = '12345';
    expect(component.linkMyCardHref).toBe('https://earn.izinga.co.za/?linkCode=12345');
  });

  // Reviewer notes — whitespace and length edge-cases
  it('returns plain earn URL when cardId has a leading space (" ab12")', () => {
    component.cardId = ' ab12';
    expect(component.linkMyCardHref).toBe('https://earn.izinga.co.za/');
  });

  it('returns plain earn URL when cardId has an internal space ("ab 12")', () => {
    component.cardId = 'ab 12';
    expect(component.linkMyCardHref).toBe('https://earn.izinga.co.za/');
  });

  it('returns plain earn URL when cardId is 4 chars ("AB12")', () => {
    component.cardId = 'AB12';
    expect(component.linkMyCardHref).toBe('https://earn.izinga.co.za/');
  });

  // Reviewer note — template binding: route linkCode drives the rendered href
  it('template: route linkCode "abc12" → rendered href equals earn URL with uppercased code', fakeAsync(() => {
    component.cardId = 'abc12';
    component.cardUnlinked = true;
    fixture.detectChanges();
    tick();
    fixture.detectChanges();

    const link = fixture.debugElement.query(By.css('a.card-link-cta'));
    expect(link).not.toBeNull('card-link-cta must render when cardUnlinked is true');
    expect(link.nativeElement.getAttribute('href'))
      .toBe('https://earn.izinga.co.za/?linkCode=ABC12');
  }));
});

// ── HTTP integration tests (real IzingaOrderManagementService + HttpClientTestingModule) ──
//
// These tests reproduce the live defect: a null-body HTTP 404 caused
// getCustomerByPhoneNumber's catchError to call error.error.message on null,
// throwing a TypeError that bypassed the component's 404 branch entirely.
// The fix (removing catchError from that method) is verified here against real
// HttpTestingController flushed responses — mocked-service tests cannot catch this.

describe('TipComponent — HTTP integration (real service)', () => {
  let component: TipComponent;
  let fixture: ComponentFixture<TipComponent>;
  let httpTesting: HttpTestingController;
  let storageStub: { errorMessage: string | null };

  const STORE_URL     = 'http://localhost/store/adace792-5b97-4708-b1d3-ff8448854b30';
  const TIP_RECIP_URL = 'http://localhost/public/tip-recipient/0821234567';

  beforeEach(async () => {
    storageStub = { errorMessage: null };

    await TestBed.configureTestingModule({
      declarations: [TipComponent],
      imports: [FormsModule, HttpClientTestingModule],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        IzingaOrderManagementService,
        { provide: StorageService, useValue: storageStub },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { paramMap: convertToParamMap({}), queryParamMap: convertToParamMap({}) },
            queryParams: of({})
          }
        },
        { provide: Router, useValue: { navigate: jasmine.createSpy('navigate') } }
      ]
    }).compileComponents();

    httpTesting = TestBed.inject(HttpTestingController);
    fixture    = TestBed.createComponent(TipComponent);
    component  = fixture.componentInstance;

    // Trigger ngOnInit — fires getStoreById
    fixture.detectChanges();
    // Drain the initial store request so afterEach verify() stays clean
    httpTesting.match(STORE_URL).forEach(r => r.flush(null));
  });

  afterEach(() => {
    httpTesting.verify();
  });

  it('should call GET /public/tip-recipient/{phone} (not /user/{phone}) for phone lookup', () => {
    component.mobileNumber = '0821234567';
    component.lookupMessengerByMobile();

    // Must match the PUBLIC endpoint — not the token-gated /user/ path
    const req = httpTesting.expectOne(TIP_RECIP_URL);
    req.flush({ id: 'u1', name: 'Jane', imageUrl: null });

    expect(component.messanger).toEqual({ id: 'u1', name: 'Jane', imageUrl: null } as any);
    expect(component.lookupError).toBeNull();
  });

  it('should set inline lookupError (not global banner) on a null-body 404', () => {
    component.mobileNumber = '0821234567';
    component.lookupMessengerByMobile();

    const req = httpTesting.expectOne(TIP_RECIP_URL);
    // Flush with a null body — this is the exact shape that caused the
    // TypeError inside catchError before the fix.
    req.flush(null, { status: 404, statusText: 'Not Found' });

    expect(component.lookupError).toBe(
      'No user found with that mobile number. Please check and try again.'
    );
    expect(storageStub.errorMessage).toBeNull();
  });

  it('should set global storage.errorMessage (not inline lookupError) on a null-body 500', () => {
    component.mobileNumber = '0821234567';
    component.lookupMessengerByMobile();

    const req = httpTesting.expectOne(TIP_RECIP_URL);
    req.flush(null, { status: 500, statusText: 'Internal Server Error' });

    expect(component.lookupError).toBeNull();
    expect(storageStub.errorMessage).toBe('An unexpected error occurred. Please try again.');
  });

  it('should call GET /public/tip-recipient/{id} (not /user/{id}) for id-based lookup', () => {
    component.lookupMessengerByMobile();  // no-op (no mobileNumber)

    // Simulate a messengerId-based lookup (as triggered by ngOnInit from queryParams)
    const RECIP_ID_URL = 'http://localhost/public/tip-recipient/messenger-abc';
    component['izingaService']['getTipRecipient']('messenger-abc').subscribe();

    const req = httpTesting.expectOne(RECIP_ID_URL);
    req.flush({ id: 'messenger-abc', name: 'Sipho', imageUrl: null });
    // No error expected
    expect(storageStub.errorMessage).toBeNull();
  });
});

// ── TIP-SLIDER-01: new logic tests ───────────────────────────────────────────

describe('TipComponent — snapToRound()', () => {
  let component: TipComponent;

  beforeEach(async () => {
    const spy = jasmine.createSpyObj('IzingaOrderManagementService', [
      'getStoreById', 'getTipRecipient',
      'getLinkedUserToCard', 'startOrder'
    ]);
    spy.getStoreById.and.returnValue(of(null));
    spy.getTipRecipient.and.returnValue(of(null));
    spy.getLinkedUserToCard.and.returnValue(of(null));

    await TestBed.configureTestingModule({
      declarations: [TipComponent],
      imports: [FormsModule],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        { provide: IzingaOrderManagementService, useValue: spy },
        { provide: StorageService, useValue: { errorMessage: null } },
        {
          provide: ActivatedRoute,
          useValue: { queryParams: of({}), snapshot: { paramMap: convertToParamMap({}), queryParamMap: convertToParamMap({}) } }
        },
        { provide: Router, useValue: { navigate: jasmine.createSpy() } }
      ]
    }).compileComponents();
    const fixture = TestBed.createComponent(TipComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('snaps 23 to 20 (within ±7 of 20)', () => {
    expect(component.snapToRound(23)).toBe(20);
  });

  it('snaps 48 to 50 (within ±7 of 50)', () => {
    expect(component.snapToRound(48)).toBe(50);
  });

  it('snaps 57 to 50 (within ±7 of 50)', () => {
    expect(component.snapToRound(57)).toBe(50);
  });

  it('snaps 97 to 100 (within ±7 of 100)', () => {
    expect(component.snapToRound(97)).toBe(100);
  });

  it('snaps 503 to 500 (within ±7 of 500)', () => {
    expect(component.snapToRound(503)).toBe(500);
  });

  it('leaves 65 unchanged (not within ±7 of any snap value)', () => {
    expect(component.snapToRound(65)).toBe(65);
  });

  it('leaves 125 unchanged (not within ±7 of any snap value)', () => {
    expect(component.snapToRound(125)).toBe(125);
  });

  it('snaps exact snap value 200 to 200', () => {
    expect(component.snapToRound(200)).toBe(200);
  });
});

describe('TipComponent — getMessengerFirstName()', () => {
  let component: TipComponent;

  beforeEach(async () => {
    const spy = jasmine.createSpyObj('IzingaOrderManagementService', [
      'getStoreById', 'getTipRecipient',
      'getLinkedUserToCard', 'startOrder'
    ]);
    spy.getStoreById.and.returnValue(of(null));
    spy.getTipRecipient.and.returnValue(of(null));
    spy.getLinkedUserToCard.and.returnValue(of(null));

    await TestBed.configureTestingModule({
      declarations: [TipComponent],
      imports: [FormsModule],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        { provide: IzingaOrderManagementService, useValue: spy },
        { provide: StorageService, useValue: { errorMessage: null } },
        {
          provide: ActivatedRoute,
          useValue: { queryParams: of({}), snapshot: { paramMap: convertToParamMap({}), queryParamMap: convertToParamMap({}) } }
        },
        { provide: Router, useValue: { navigate: jasmine.createSpy() } }
      ]
    }).compileComponents();
    const fixture = TestBed.createComponent(TipComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('returns "they" when messenger is null', () => {
    component.messanger = null;
    expect(component.getMessengerFirstName()).toBe('they');
  });

  it('returns "they" when messenger name is empty string', () => {
    component.messanger = { id: 'u1', name: '' } as any;
    expect(component.getMessengerFirstName()).toBe('they');
  });

  it('returns "they" when messenger name is whitespace only', () => {
    component.messanger = { id: 'u1', name: '   ' } as any;
    expect(component.getMessengerFirstName()).toBe('they');
  });

  it('extracts and title-cases the first word of a full name', () => {
    component.messanger = { id: 'u1', name: 'kagiso dlamini' } as any;
    expect(component.getMessengerFirstName()).toBe('Kagiso');
  });

  it('title-cases a single-word name', () => {
    component.messanger = { id: 'u1', name: 'thabo' } as any;
    expect(component.getMessengerFirstName()).toBe('Thabo');
  });

  it('title-cases an all-uppercase name', () => {
    component.messanger = { id: 'u1', name: 'NOMSA DUBE' } as any;
    expect(component.getMessengerFirstName()).toBe('Nomsa');
  });
});

describe('TipComponent — feeExplainerBody', () => {
  let component: TipComponent;

  beforeEach(async () => {
    const spy = jasmine.createSpyObj('IzingaOrderManagementService', [
      'getStoreById', 'getTipRecipient',
      'getLinkedUserToCard', 'startOrder'
    ]);
    spy.getStoreById.and.returnValue(of(null));
    spy.getTipRecipient.and.returnValue(of(null));
    spy.getLinkedUserToCard.and.returnValue(of(null));

    await TestBed.configureTestingModule({
      declarations: [TipComponent],
      imports: [FormsModule],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        { provide: IzingaOrderManagementService, useValue: spy },
        { provide: StorageService, useValue: { errorMessage: null } },
        {
          provide: ActivatedRoute,
          useValue: { queryParams: of({}), snapshot: { paramMap: convertToParamMap({}), queryParamMap: convertToParamMap({}) } }
        },
        { provide: Router, useValue: { navigate: jasmine.createSpy() } }
      ]
    }).compileComponents();
    const fixture = TestBed.createComponent(TipComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('uses first name when messenger is set', () => {
    component.messanger = { id: 'u1', name: 'Kagiso Dlamini' } as any;
    expect(component.feeExplainerBody).toBe(
      'This covers payment processing so that Kagiso gets the full tip.'
    );
  });

  it('uses "they" fallback when messenger is null', () => {
    component.messanger = null;
    expect(component.feeExplainerBody).toBe(
      'This covers payment processing so that they get the full tip.'
    );
  });

  it('never contains the word "withdrawal"', () => {
    component.messanger = { id: 'u1', name: 'Thabo' } as any;
    expect(component.feeExplainerBody.toLowerCase()).not.toContain('withdrawal');
  });

  it('"withdrawal" is absent in the explainer body template itself', () => {
    expect(component.FEE_EXPLAINER_BODY_TEMPLATE.toLowerCase()).not.toContain('withdrawal');
  });
});

describe('TipComponent — preset chips and slider defaults', () => {
  let component: TipComponent;

  beforeEach(async () => {
    const spy = jasmine.createSpyObj('IzingaOrderManagementService', [
      'getStoreById', 'getTipRecipient',
      'getLinkedUserToCard', 'startOrder'
    ]);
    spy.getStoreById.and.returnValue(of(null));
    spy.getTipRecipient.and.returnValue(of(null));
    spy.getLinkedUserToCard.and.returnValue(of(null));

    await TestBed.configureTestingModule({
      declarations: [TipComponent],
      imports: [FormsModule],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        { provide: IzingaOrderManagementService, useValue: spy },
        { provide: StorageService, useValue: { errorMessage: null } },
        {
          provide: ActivatedRoute,
          useValue: { queryParams: of({}), snapshot: { paramMap: convertToParamMap({}), queryParamMap: convertToParamMap({}) } }
        },
        { provide: Router, useValue: { navigate: jasmine.createSpy() } }
      ]
    }).compileComponents();
    const fixture = TestBed.createComponent(TipComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('tipAmount starts as null at component init (backward compat)', () => {
    expect(component.tipAmount).toBeNull();
  });

  it('sliderValue starts at 50 at component init', () => {
    expect(component.sliderValue).toBe(50);
  });

  it('PRESETS contains [20, 50, 100, 200]', () => {
    expect(component.PRESETS).toEqual([20, 50, 100, 200]);
  });

  it('isPresetActive returns true when tipAmount matches preset', () => {
    component.tipAmount = 100;
    expect(component.isPresetActive(100)).toBeTrue();
  });

  it('isPresetActive returns false when tipAmount differs from preset', () => {
    component.tipAmount = 50;
    expect(component.isPresetActive(100)).toBeFalse();
  });

  it('onPresetSelect sets tipAmount to the preset', () => {
    component.onPresetSelect(100);
    expect(component.tipAmount).toBe(100);
  });

  it('onPresetSelect sets sliderValue to the preset', () => {
    component.onPresetSelect(200);
    expect(component.sliderValue).toBe(200);
  });

  it('onPresetSelect clears customAmount', () => {
    component.customAmount = '750';
    component.onPresetSelect(50);
    expect(component.customAmount).toBe('');
  });

  it('onPresetSelect clears isAboveSliderMax', () => {
    component.isAboveSliderMax = true;
    component.onPresetSelect(50);
    expect(component.isAboveSliderMax).toBeFalse();
  });

  it('getCustomer success sets tipAmount to 50', () => {
    const spy = TestBed.inject(IzingaOrderManagementService) as jasmine.SpyObj<IzingaOrderManagementService>;
    spy.getTipRecipient.and.returnValue(of({ id: 'u1', name: 'Jane', imageUrl: null }));
    component.tipAmount = null;
    component.getCustomer('u1');
    expect(component.tipAmount).toBe(50);
  });

  it('getCustomer success sets sliderValue to 50', () => {
    const spy = TestBed.inject(IzingaOrderManagementService) as jasmine.SpyObj<IzingaOrderManagementService>;
    spy.getTipRecipient.and.returnValue(of({ id: 'u1', name: 'Jane', imageUrl: null }));
    component.sliderValue = 10;
    component.getCustomer('u1');
    expect(component.sliderValue).toBe(50);
  });
});

describe('TipComponent — custom amount and fee calculations', () => {
  let component: TipComponent;

  beforeEach(async () => {
    const spy = jasmine.createSpyObj('IzingaOrderManagementService', [
      'getStoreById', 'getTipRecipient',
      'getLinkedUserToCard', 'startOrder'
    ]);
    spy.getStoreById.and.returnValue(of(null));
    spy.getTipRecipient.and.returnValue(of(null));
    spy.getLinkedUserToCard.and.returnValue(of(null));

    await TestBed.configureTestingModule({
      declarations: [TipComponent],
      imports: [FormsModule],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        { provide: IzingaOrderManagementService, useValue: spy },
        { provide: StorageService, useValue: { errorMessage: null } },
        {
          provide: ActivatedRoute,
          useValue: { queryParams: of({}), snapshot: { paramMap: convertToParamMap({}), queryParamMap: convertToParamMap({}) } }
        },
        { provide: Router, useValue: { navigate: jasmine.createSpy() } }
      ]
    }).compileComponents();
    const fixture = TestBed.createComponent(TipComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('processingFee is 0 when tipAmount is null', () => {
    component.tipAmount = null;
    expect(component.processingFee).toBe(0);
  });

  it('processingFee is 6.5% of tipAmount (R50 → R3.25)', () => {
    component.tipAmount = 50;
    expect(component.processingFee).toBeCloseTo(3.25, 2);
  });

  it('totalAmount is tipAmount × 1.065 (R100 → R106.50)', () => {
    component.tipAmount = 100;
    expect(component.totalAmount).toBeCloseTo(106.5, 2);
  });

  it('isCustomAmountInvalid is false when customAmount is empty', () => {
    component.customAmount = '';
    expect(component.isCustomAmountInvalid).toBeFalse();
  });

  it('isCustomAmountInvalid is true when customAmount is below R10', () => {
    component.customAmount = '5';
    expect(component.isCustomAmountInvalid).toBeTrue();
  });

  it('isCustomAmountInvalid is true when customAmount is above R3000', () => {
    component.customAmount = '3001';
    expect(component.isCustomAmountInvalid).toBeTrue();
  });

  it('isCustomAmountInvalid is false for a valid in-range amount', () => {
    component.customAmount = '750';
    expect(component.isCustomAmountInvalid).toBeFalse();
  });

  it('onCustomAmountChange with valid amount updates tipAmount', () => {
    component.customAmount = '200';
    component.onCustomAmountChange();
    expect(component.tipAmount).toBe(200);
  });

  it('onCustomAmountChange with amount > SLIDER_MAX sets isAboveSliderMax', () => {
    component.customAmount = '750';
    component.onCustomAmountChange();
    expect(component.isAboveSliderMax).toBeTrue();
  });

  it('onCustomAmountChange with amount ≤ SLIDER_MAX clears isAboveSliderMax', () => {
    component.isAboveSliderMax = true;
    component.customAmount = '100';
    component.onCustomAmountChange();
    expect(component.isAboveSliderMax).toBeFalse();
  });

  it('onCustomAmountChange with cleared field reverts tipAmount to sliderValue', () => {
    component.sliderValue = 150;
    component.tipAmount = 750;
    component.customAmount = '';
    component.onCustomAmountChange();
    expect(component.tipAmount).toBe(150);
  });

  it('payButtonLabel is "Pay via Yoco" when tipAmount is null', () => {
    component.tipAmount = null;
    expect(component.payButtonLabel).toBe('Pay via Yoco');
  });

  it('payButtonLabel includes total amount in rand when valid', () => {
    component.tipAmount = 50;
    // R50 × 1.065 = R53.25
    expect(component.payButtonLabel).toBe('Pay R53.25 via Yoco');
  });

  it('payButtonLabel does not contain "%"', () => {
    component.tipAmount = 100;
    expect(component.payButtonLabel).not.toContain('%');
  });

  it('isPayDisabled is true when tipAmount is null', () => {
    component.tipAmount = null;
    expect(component.isPayDisabled).toBeTrue();
  });

  it('isPayDisabled is false when tipAmount is valid and customAmount is empty', () => {
    component.tipAmount = 50;
    component.customAmount = '';
    expect(component.isPayDisabled).toBeFalse();
  });

  it('isPayDisabled is true when isProcessing is true', () => {
    component.tipAmount = 50;
    component.isProcessing = true;
    expect(component.isPayDisabled).toBeTrue();
  });

  it('isPayDisabled is true when customAmount is invalid', () => {
    component.tipAmount = 50;
    component.customAmount = '5';
    expect(component.isPayDisabled).toBeTrue();
  });

  // ── Stale-value regression + display getters ───────────────────────────────

  it('onCustomAmountChange with out-of-range 5000 sets tipAmount to null', () => {
    component.tipAmount = 50;
    component.customAmount = '5000';
    component.onCustomAmountChange();
    expect(component.tipAmount).toBeNull();
  });

  it('onCustomAmountChange with below-range 5 sets tipAmount to null', () => {
    component.tipAmount = 50;
    component.customAmount = '5';
    component.onCustomAmountChange();
    expect(component.tipAmount).toBeNull();
  });

  it('stale-value regression: type 75, then 5000 — fee/total must not be R4.88/R79.88', () => {
    // Establish a valid amount first
    component.customAmount = '75';
    component.onCustomAmountChange();
    expect(component.tipAmount).toBe(75);

    // Now type an out-of-range value
    component.customAmount = '5000';
    component.onCustomAmountChange();

    // tipAmount must be cleared — no stale values
    expect(component.tipAmount).toBeNull();
    expect(component.processingFeeText).toBe('—');
    expect(component.totalAmountText).toBe('—');
  });

  it('processingFeeText is "—" when tipAmount is null', () => {
    component.tipAmount = null;
    expect(component.processingFeeText).toBe('—');
  });

  it('processingFeeText is "R3.25" when tipAmount is 50', () => {
    component.tipAmount = 50;
    expect(component.processingFeeText).toBe('R3.25');
  });

  it('processingFeeText is "R4.88" when tipAmount is 75', () => {
    component.tipAmount = 75;
    expect(component.processingFeeText).toBe('R4.88');
  });

  it('totalAmountText is "—" when tipAmount is null', () => {
    component.tipAmount = null;
    expect(component.totalAmountText).toBe('—');
  });

  it('totalAmountText is "R53.25" when tipAmount is 50', () => {
    component.tipAmount = 50;
    expect(component.totalAmountText).toBe('R53.25');
  });

  it('totalAmountText is "R79.88" when tipAmount is 75', () => {
    component.tipAmount = 75;
    expect(component.totalAmountText).toBe('R79.88');
  });

  it('displayAmount shows the typed value when custom field has content (5000)', () => {
    component.customAmount = '5000';
    component.tipAmount = null;
    expect(component.displayAmount).toBe('5000');
  });

  it('displayAmount shows "5" for custom input "5" (below range)', () => {
    component.customAmount = '5';
    expect(component.displayAmount).toBe('5');
  });

  it('displayAmount falls back to tipAmount when custom field is empty', () => {
    component.customAmount = '';
    component.tipAmount = 50;
    expect(component.displayAmount).toBe('50');
  });

  it('displayAmount returns "0" when custom field is empty and tipAmount is null', () => {
    component.customAmount = '';
    component.tipAmount = null;
    expect(component.displayAmount).toBe('0');
  });

  it('comma decimal separator: "52,5" → tipAmount = 52.5', () => {
    component.customAmount = '52,5';
    component.onCustomAmountChange();
    expect(component.tipAmount).toBeCloseTo(52.5, 2);
  });

  it('comma decimal separator: "52,5" → isCustomAmountInvalid is false', () => {
    component.customAmount = '52,5';
    expect(component.isCustomAmountInvalid).toBeFalse();
  });

  it('comma decimal separator: "52,5" → processingFeeText is "R3.41"', () => {
    component.customAmount = '52,5';
    component.onCustomAmountChange();
    expect(component.processingFeeText).toBe('R3.41');
  });

  it('onCustomAmountChange: tipAmount keeps exact typed value, slider rounds separately', () => {
    // Coordinator spec: "Do NOT round typed amounts to R5. The slider position may round; the amount may not."
    component.customAmount = '73';
    component.onCustomAmountChange();
    // tipAmount = exact 73, NOT rounded to 75
    expect(component.tipAmount).toBe(73);
    // slider value rounded to nearest step (5): 73 → 75
    expect(component.sliderValue).toBe(75);
  });
});

describe('TipComponent — fee explainer bottom sheet', () => {
  let component: TipComponent;
  let fixture: ComponentFixture<TipComponent>;

  beforeEach(async () => {
    const spy = jasmine.createSpyObj('IzingaOrderManagementService', [
      'getStoreById', 'getTipRecipient',
      'getLinkedUserToCard', 'startOrder'
    ]);
    spy.getStoreById.and.returnValue(of(null));
    spy.getTipRecipient.and.returnValue(of(null));
    spy.getLinkedUserToCard.and.returnValue(of(null));

    await TestBed.configureTestingModule({
      declarations: [TipComponent],
      imports: [FormsModule],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        { provide: IzingaOrderManagementService, useValue: spy },
        { provide: StorageService, useValue: { errorMessage: null } },
        {
          provide: ActivatedRoute,
          useValue: { queryParams: of({}), snapshot: { paramMap: convertToParamMap({}), queryParamMap: convertToParamMap({}) } }
        },
        { provide: Router, useValue: { navigate: jasmine.createSpy() } }
      ]
    }).compileComponents();
    fixture = TestBed.createComponent(TipComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('showFeeExplainer starts false', () => {
    expect(component.showFeeExplainer).toBeFalse();
  });

  it('openFeeExplainer sets showFeeExplainer to true', () => {
    component.openFeeExplainer();
    expect(component.showFeeExplainer).toBeTrue();
  });

  it('closeFeeExplainer sets showFeeExplainer to false', () => {
    component.showFeeExplainer = true;
    component.closeFeeExplainer();
    expect(component.showFeeExplainer).toBeFalse();
  });

  it('tapping the real .iz-sheet-scrim element closes the sheet (PAY-RESKIN-01: target===currentTarget)', fakeAsync(() => {
    // Open the sheet so the scrim is rendered
    component.openFeeExplainer();
    fixture.detectChanges();
    tick(50);

    const scrimDe = fixture.debugElement.query(By.css('.iz-sheet-scrim'));
    expect(scrimDe).not.toBeNull();  // scrim must be in DOM when sheet is open

    // Click the scrim element itself (target === currentTarget)
    scrimDe.nativeElement.click();
    fixture.detectChanges();
    tick(50);

    expect(component.showFeeExplainer).toBeFalse();  // sheet must close when scrim is clicked
  }));

  it('tapping inside the .iz-sheet body does NOT close the sheet', fakeAsync(() => {
    component.openFeeExplainer();
    fixture.detectChanges();
    tick(50);

    // Click the inner sheet panel (bubbles up to scrim, but target !== currentTarget)
    const sheetDe = fixture.debugElement.query(By.css('.iz-sheet'));
    expect(sheetDe).not.toBeNull();  // sheet panel must be in DOM

    sheetDe.nativeElement.click();
    fixture.detectChanges();
    tick(50);

    expect(component.showFeeExplainer).toBeTrue();  // sheet must stay open when inner body is clicked
  }));

  it('onDocumentEscape closes sheet when showFeeExplainer is true', () => {
    component.showFeeExplainer = true;
    component.onDocumentEscape();
    expect(component.showFeeExplainer).toBeFalse();
  });

  it('onDocumentEscape does nothing when showFeeExplainer is already false', () => {
    component.showFeeExplainer = false;
    expect(() => component.onDocumentEscape()).not.toThrow();
    expect(component.showFeeExplainer).toBeFalse();
  });
});

describe('TipComponent — isProcessing guard', () => {
  let component: TipComponent;

  beforeEach(async () => {
    const spy = jasmine.createSpyObj('IzingaOrderManagementService', [
      'getStoreById', 'getTipRecipient',
      'getLinkedUserToCard', 'startOrder'
    ]);
    spy.getStoreById.and.returnValue(of(null));
    spy.getTipRecipient.and.returnValue(of(null));
    spy.getLinkedUserToCard.and.returnValue(of(null));
    spy.startOrder.and.returnValue(of({ id: 'order-1' } as any));

    await TestBed.configureTestingModule({
      declarations: [TipComponent],
      imports: [FormsModule],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        { provide: IzingaOrderManagementService, useValue: spy },
        { provide: StorageService, useValue: { errorMessage: null } },
        {
          provide: ActivatedRoute,
          useValue: { queryParams: of({}), snapshot: { paramMap: convertToParamMap({}), queryParamMap: convertToParamMap({}) } }
        },
        { provide: Router, useValue: { navigate: jasmine.createSpy() } }
      ]
    }).compileComponents();
    const fixture = TestBed.createComponent(TipComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('startYocoPayment() does not call startOrder when isProcessing is true', () => {
    const spy = TestBed.inject(IzingaOrderManagementService) as jasmine.SpyObj<IzingaOrderManagementService>;
    component.isProcessing = true;
    component.tipAmount = 50;
    component.tippingStore = {
      id: 'store-1', name: 'Store', stockList: [{ name: 'Tip', images: ['img.jpg'] }]
    } as any;
    component.messanger = { id: 'mess-1', name: 'Jane' } as any;

    component.startYocoPayment();

    expect(spy.startOrder).not.toHaveBeenCalled();
  });
});

// ── OWQ-01: no "withdrawal" anywhere in the template ─────────────────────────

describe('TipComponent — OWQ-01: no "withdrawal" in template text', () => {
  let component: TipComponent;
  let fixture: ComponentFixture<TipComponent>;

  beforeEach(async () => {
    const spy = jasmine.createSpyObj('IzingaOrderManagementService', [
      'getStoreById', 'getTipRecipient',
      'getLinkedUserToCard', 'startOrder'
    ]);
    spy.getStoreById.and.returnValue(of(null));
    spy.getTipRecipient.and.returnValue(of(null));
    spy.getLinkedUserToCard.and.returnValue(of(null));

    await TestBed.configureTestingModule({
      declarations: [TipComponent],
      imports: [FormsModule],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        { provide: IzingaOrderManagementService, useValue: spy },
        { provide: StorageService, useValue: { errorMessage: null } },
        {
          provide: ActivatedRoute,
          useValue: { queryParams: of({}), snapshot: { paramMap: convertToParamMap({}), queryParamMap: convertToParamMap({}) } }
        },
        { provide: Router, useValue: { navigate: jasmine.createSpy() } }
      ]
    }).compileComponents();
    fixture = TestBed.createComponent(TipComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('the word "withdrawal" does not appear in the rendered page (no messenger)', fakeAsync(() => {
    fixture.detectChanges();
    tick();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent.toLowerCase()).not.toContain('withdrawal');
  }));

  it('the word "withdrawal" does not appear when messenger is loaded and fee sheet is open', fakeAsync(() => {
    component.messanger = { id: 'u1', name: 'Thabo' } as any;
    component.tipAmount = 50;
    component.showFeeExplainer = true;
    fixture.detectChanges();
    tick();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent.toLowerCase()).not.toContain('withdrawal');
  }));
});

// ── DOM-level tests: type=text custom amount input ─────────────────────────────
// These tests simulate actual keystrokes via nativeElement.value + dispatchEvent
// to verify that type=text does not mangle comma separators and that the format
// guard rejects exponential notation, letters and double separators.

describe('TipComponent — DOM-level custom amount (type=text, format guard)', () => {
  let component: TipComponent;
  let fixture: ComponentFixture<TipComponent>;

  beforeEach(async () => {
    const spy = jasmine.createSpyObj('IzingaOrderManagementService', [
      'getStoreById', 'getTipRecipient',
      'getLinkedUserToCard', 'startOrder'
    ]);
    spy.getStoreById.and.returnValue(of(null));
    spy.getTipRecipient.and.returnValue(of(null));
    spy.getLinkedUserToCard.and.returnValue(of(null));

    await TestBed.configureTestingModule({
      declarations: [TipComponent],
      imports: [FormsModule],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        { provide: IzingaOrderManagementService, useValue: spy },
        { provide: StorageService, useValue: { errorMessage: null } },
        {
          provide: ActivatedRoute,
          useValue: { queryParams: of({}), snapshot: { paramMap: convertToParamMap({}), queryParamMap: convertToParamMap({}) } }
        },
        { provide: Router, useValue: { navigate: jasmine.createSpy() } }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(TipComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    // Render the tip form by providing a messenger
    component.messanger = { name: 'Test Messenger', userId: 'dom-test' } as any;
    fixture.detectChanges();
  });

  /** Sets nativeElement.value and fires an 'input' event (simulates real typing). */
  function setInputValue(value: string): void {
    const input: HTMLInputElement = fixture.nativeElement.querySelector('.tip-custom-input');
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
  }

  it('DOM: "52,5" → tipAmount ≈ 52.5, fee R3.41 (comma not mangled by type=text)', () => {
    setInputValue('52,5');
    expect(component.tipAmount).toBeCloseTo(52.5, 2);
    expect(component.processingFeeText).toBe('R3.41');
  });

  it('DOM: "52.5" → tipAmount ≈ 52.5, fee R3.41', () => {
    setInputValue('52.5');
    expect(component.tipAmount).toBeCloseTo(52.5, 2);
    expect(component.processingFeeText).toBe('R3.41');
  });

  it('DOM: "abc" → tipAmount null, fee "—" (letters rejected by format guard)', () => {
    component.tipAmount = 50; // set a stale value first to prove it is cleared
    setInputValue('abc');
    expect(component.tipAmount).toBeNull();
    expect(component.processingFeeText).toBe('—');
  });

  it('DOM: "1e3" → tipAmount null, fee "—" (exponential notation rejected)', () => {
    component.tipAmount = 50;
    setInputValue('1e3');
    expect(component.tipAmount).toBeNull();
    expect(component.processingFeeText).toBe('—');
  });

  it('DOM: "10,,5" → tipAmount null, fee "—" (double separator rejected)', () => {
    component.tipAmount = 50;
    setInputValue('10,,5');
    expect(component.tipAmount).toBeNull();
    expect(component.processingFeeText).toBe('—');
  });
});
