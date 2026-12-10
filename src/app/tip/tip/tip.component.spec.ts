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

describe('TipComponent', () => {
  let component: TipComponent;
  let fixture: ComponentFixture<TipComponent>;
  let izingaServiceSpy: jasmine.SpyObj<IzingaOrderManagementService>;
  let storageStub: { errorMessage: any };

  beforeEach(async () => {
    izingaServiceSpy = jasmine.createSpyObj('IzingaOrderManagementService', [
      'getStoreById',
      'getCustomerById',
      'getCustomerByPhoneNumber',
      'getLinkedUserToCard',
      'startOrder'
    ]);
    izingaServiceSpy.getStoreById.and.returnValue(of(null));
    izingaServiceSpy.getCustomerById.and.returnValue(of(null));
    izingaServiceSpy.getCustomerByPhoneNumber.and.returnValue(of(null));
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
      jasmine.objectContaining({ customerId: '8dLhP4Y4bfPUwVIMedD5An4P59d2' })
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
      const mockUser = { id: 'user-1', name: 'Jane Doe' } as any;
      izingaServiceSpy.getCustomerByPhoneNumber.and.returnValue(of(mockUser));
      component.mobileNumber = '0821234567';
      component.lookupError = 'stale error';

      component.lookupMessengerByMobile();

      expect(component.messanger).toEqual(mockUser);
      expect(component.lookupError).toBeNull();
      expect(storageStub.errorMessage).toBeNull();
    });

    it('should set inline lookupError (not global banner) on a 404 response', () => {
      const error404 = new HttpErrorResponse({ status: 404, error: { message: 'Not found' } });
      izingaServiceSpy.getCustomerByPhoneNumber.and.returnValue(throwError(error404));
      component.mobileNumber = '0821234567';

      expect(() => component.lookupMessengerByMobile()).not.toThrow();

      expect(component.lookupError).toBe('No user found with that mobile number. Please check and try again.');
      expect(component.messanger).toBeUndefined();
      expect(storageStub.errorMessage).toBeNull();
    });

    it('should set global storage.errorMessage (not inline lookupError) on a 5xx error', () => {
      const error500 = new HttpErrorResponse({ status: 500, error: { message: 'Internal server error' } });
      izingaServiceSpy.getCustomerByPhoneNumber.and.returnValue(throwError(error500));
      component.mobileNumber = '0821234567';

      expect(() => component.lookupMessengerByMobile()).not.toThrow();

      expect(component.lookupError).toBeNull();
      expect(storageStub.errorMessage).toBe('Internal server error');
    });

    it('should not throw an unhandled exception on a network error (status 0)', () => {
      const networkError = new HttpErrorResponse({ status: 0, error: null });
      izingaServiceSpy.getCustomerByPhoneNumber.and.returnValue(throwError(networkError));
      component.mobileNumber = '0821234567';

      expect(() => component.lookupMessengerByMobile()).not.toThrow();

      expect(component.lookupError).toBeNull();
      expect(storageStub.errorMessage).toBe('An unexpected error occurred. Please try again.');
    });

    it('should clear lookupError before each new lookup attempt', () => {
      const error404 = new HttpErrorResponse({ status: 404, error: { message: 'Not found' } });
      izingaServiceSpy.getCustomerByPhoneNumber.and.returnValue(throwError(error404));
      component.mobileNumber = '0821234567';
      component.lookupMessengerByMobile();
      expect(component.lookupError).toBeTruthy();

      // Second attempt — succeeds
      const mockUser = { id: 'user-2', name: 'Valid User' } as any;
      izingaServiceSpy.getCustomerByPhoneNumber.and.returnValue(of(mockUser));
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
      'getStoreById', 'getCustomerById', 'getCustomerByPhoneNumber',
      'getLinkedUserToCard', 'startOrder'
    ]);
    izingaServiceSpy.getStoreById.and.returnValue(of(null));
    izingaServiceSpy.getCustomerById.and.returnValue(of(null));
    izingaServiceSpy.getCustomerByPhoneNumber.and.returnValue(of(null));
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

  it('phone validation message is a sibling of .input-group, not inside it', fakeAsync(() => {
    const inputEl = fixture.debugElement.query(By.css('[name="mobileNumber"]'));
    // Trigger an invalid value and touch state so the *ngIf validation block renders
    inputEl.nativeElement.value = '123';
    inputEl.nativeElement.dispatchEvent(new Event('input'));
    inputEl.nativeElement.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
    tick();
    fixture.detectChanges();

    const inputGroup = fixture.debugElement.query(By.css('.input-group'));
    expect(inputGroup).not.toBeNull('input-group must exist');

    // Validation must NOT appear inside the flex container
    const errorInGroup = inputGroup.nativeElement.querySelector('.text-danger');
    expect(errorInGroup).toBeNull('validation must NOT be inside .input-group');

    // Validation must follow immediately after the input-group as a sibling
    const siblingError = inputGroup.nativeElement.nextElementSibling as HTMLElement;
    expect(siblingError).not.toBeNull('a sibling element must follow .input-group');
    expect(siblingError.classList.contains('text-danger')).toBeTrue();
  }));
});

describe('TipComponent — template: Fix 3 (Enter key)', () => {
  let component: TipComponent;
  let fixture: ComponentFixture<TipComponent>;
  let izingaServiceSpy: jasmine.SpyObj<IzingaOrderManagementService>;

  beforeEach(async () => {
    izingaServiceSpy = jasmine.createSpyObj('IzingaOrderManagementService', [
      'getStoreById', 'getCustomerById', 'getCustomerByPhoneNumber',
      'getLinkedUserToCard', 'startOrder'
    ]);
    izingaServiceSpy.getStoreById.and.returnValue(of(null));
    izingaServiceSpy.getCustomerById.and.returnValue(of(null));
    izingaServiceSpy.getCustomerByPhoneNumber.and.returnValue(of({ id: 'u1', name: 'Jane' } as any));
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

    expect(izingaServiceSpy.getCustomerByPhoneNumber).toHaveBeenCalled();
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

    expect(izingaServiceSpy.getCustomerByPhoneNumber).not.toHaveBeenCalled();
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
      'getStoreById', 'getCustomerById', 'getCustomerByPhoneNumber',
      'getLinkedUserToCard', 'startOrder'
    ]);
    izingaServiceSpy.getStoreById.and.returnValue(of(null));
    izingaServiceSpy.getCustomerById.and.returnValue(of(null));
    izingaServiceSpy.getCustomerByPhoneNumber.and.returnValue(of(null));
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

  it('sets messengerLookupError when getCustomerById fails', () => {
    izingaServiceSpy.getCustomerById.and.returnValue(
      throwError(new HttpErrorResponse({ status: 404 }))
    );
    component.getCustomer('unknown-id');
    expect(component.messengerLookupError).toBe(
      "We couldn't find that messenger. Search by phone number instead."
    );
  });

  it('shows messengerLookupError in the DOM above the card', fakeAsync(() => {
    component.messengerLookupError = "We couldn't find that messenger. Search by phone number instead.";
    fixture.detectChanges();
    tick();
    fixture.detectChanges();

    const errorDiv = fixture.debugElement.query(By.css('.text-danger'));
    expect(errorDiv).not.toBeNull('error div should render when messengerLookupError is set');
    expect(errorDiv.nativeElement.textContent).toContain("We couldn't find that messenger");

    // The error div must appear BEFORE the .card in the DOM
    const errorEl = errorDiv.nativeElement as HTMLElement;
    const cardEl = fixture.debugElement.query(By.css('.card')).nativeElement as HTMLElement;
    const position = errorEl.compareDocumentPosition(cardEl);
    // DOCUMENT_POSITION_FOLLOWING = 4 — card comes after the error
    expect(position & Node.DOCUMENT_POSITION_FOLLOWING).toBeGreaterThan(0);
  }));

  it('does not throw when getCustomerById errors', () => {
    izingaServiceSpy.getCustomerById.and.returnValue(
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
      'getStoreById', 'getCustomerById', 'getCustomerByPhoneNumber',
      'getLinkedUserToCard', 'startOrder'
    ]);
    spy.getStoreById.and.returnValue(of(null));
    spy.getCustomerById.and.returnValue(of(null));
    spy.getCustomerByPhoneNumber.and.returnValue(of(null));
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
      'getStoreById', 'getCustomerById', 'getCustomerByPhoneNumber',
      'getLinkedUserToCard', 'startOrder'
    ]);
    izingaServiceSpy.getStoreById.and.returnValue(of(null));
    izingaServiceSpy.getCustomerById.and.returnValue(of(null));
    izingaServiceSpy.getCustomerByPhoneNumber.and.returnValue(of(null));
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

  it('null body response → shows unlinked card notice in DOM', fakeAsync(async () => {
    izingaServiceSpy.getLinkedUserToCard.and.returnValue(of(null));
    await buildModule(null);
    fixture = TestBed.createComponent(TipComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    tick();
    fixture.detectChanges();

    const notice = fixture.debugElement.query(By.css('.text-danger'));
    expect(notice).not.toBeNull('unlinked notice must render');
    expect(notice.nativeElement.textContent).toContain("This card isn't linked to anyone yet");

    const link = fixture.debugElement.query(By.css('a[href*="onboard.izinga.co.za"]'));
    expect(link).not.toBeNull('secondary link to onboard.izinga.co.za must be present');
    expect(link.nativeElement.getAttribute('target')).toBe('_blank');
    expect(link.nativeElement.getAttribute('rel')).toContain('noopener');
  }));

  it('404 error response → cardUnlinked = true (not messengerLookupError)', fakeAsync(async () => {
    izingaServiceSpy.getLinkedUserToCard.and.returnValue(
      throwError(new HttpErrorResponse({ status: 404 }))
    );
    await buildModule(null);
    fixture = TestBed.createComponent(TipComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    tick();

    expect(component.cardUnlinked).toBeTrue();
    expect(component.messengerLookupError).toBeFalsy();
  }));

  it('410 error response → cardUnlinked = true', fakeAsync(async () => {
    izingaServiceSpy.getLinkedUserToCard.and.returnValue(
      throwError(new HttpErrorResponse({ status: 410 }))
    );
    await buildModule(null);
    fixture = TestBed.createComponent(TipComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    tick();

    expect(component.cardUnlinked).toBeTrue();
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
    izingaServiceSpy.getCustomerById.and.returnValue(of({ id: 'user-1', name: 'Jane' } as any));
    await buildModule(null);
    fixture = TestBed.createComponent(TipComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    tick();

    expect(component.cardUnlinked).toBeFalse();
    expect(component.messangerId).toBe('user-1');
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

  const STORE_URL = 'http://localhost/store/adace792-5b97-4708-b1d3-ff8448854b30';
  const USER_URL  = 'http://localhost/user/0821234567';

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

  it('should set inline lookupError (not global banner) on a null-body 404', () => {
    component.mobileNumber = '0821234567';
    component.lookupMessengerByMobile();

    const req = httpTesting.expectOne(USER_URL);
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

    const req = httpTesting.expectOne(USER_URL);
    req.flush(null, { status: 500, statusText: 'Internal Server Error' });

    expect(component.lookupError).toBeNull();
    expect(storageStub.errorMessage).toBe('An unexpected error occurred. Please try again.');
  });
});
