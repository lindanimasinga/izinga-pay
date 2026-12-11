import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { FormsModule } from '@angular/forms';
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
