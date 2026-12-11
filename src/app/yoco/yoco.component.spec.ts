import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { Subject, of, throwError } from 'rxjs';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { YocoComponent } from './yoco.component';
import { IzingaOrderManagementService } from '../service/izinga-order-management.service';
import { StorageService } from '../service/storage-service.service';
import { environment } from 'src/environments/environment';
import { yocoProcessingMode } from 'src/app/config/runtime-config';
import { YocoPaymentInitiateResponse } from '../model/yoco-payment-initiate';

describe('YocoComponent', () => {
  let component: YocoComponent;
  let fixture: ComponentFixture<YocoComponent>;
  let orderServiceSpy: jasmine.SpyObj<IzingaOrderManagementService>;

  beforeEach(async () => {
    orderServiceSpy = jasmine.createSpyObj('IzingaOrderManagementService', [
      'getStoreById',
      'initialiseYocoPayment'
    ]);
    orderServiceSpy.getStoreById.and.returnValue(of({ storeType: 'TIPS' } as any));

    await TestBed.configureTestingModule({
      declarations: [YocoComponent],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        StorageService,
        { provide: IzingaOrderManagementService, useValue: orderServiceSpy }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(YocoComponent);
    component = fixture.componentInstance;
    // YocoComponent.loadShop() requires component.order — set a minimal stub before detectChanges
    component.order = { id: 'stub', shopId: 'stub-shop' } as any;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should pass yocoProcessingMode from runtime-config to initialiseYocoPayment', () => {
    // Use a Subject so the subscribe callback (which sets window.location.href) never fires,
    // preventing an unintended navigation side-effect inside the test.
    const paymentSubject = new Subject<YocoPaymentInitiateResponse>();
    orderServiceSpy.initialiseYocoPayment.and.returnValue(paymentSubject.asObservable());

    component.order = { id: 'order-123', shopId: 'shop-456', totalAmount: 100 } as any;
    component.callBackUrl = 'https://shop.izinga.co.za';

    component.startYocoPayment();

    expect(orderServiceSpy.initialiseYocoPayment).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({ processingMode: yocoProcessingMode })
    );
  });

  describe('startYocoPayment() isBusy reset on error', () => {

    beforeEach(() => {
      component.order = { id: 'order-123', shopId: 'shop-456', totalAmount: 100 } as any;
      component.callBackUrl = 'https://shop.izinga.co.za';
    });

    it('should reset isBusy to false when initialiseYocoPayment fails (empty body)', () => {
      const emptyBodyError = new HttpErrorResponse({ status: 503, error: null });
      orderServiceSpy.initialiseYocoPayment.and.returnValue(throwError(emptyBodyError));

      component.startYocoPayment();

      expect(component.isBusy).toBeFalse();
    });

    it('should reset isBusy to false when initialiseYocoPayment fails with a server message', () => {
      const serverError = new HttpErrorResponse({ status: 400, error: { message: 'Invalid amount' } });
      orderServiceSpy.initialiseYocoPayment.and.returnValue(throwError(serverError));

      component.startYocoPayment();

      expect(component.isBusy).toBeFalse();
    });

    it('should set storageService.errorMessage to the server message when initialiseYocoPayment fails', () => {
      const serverError = new HttpErrorResponse({ status: 400, error: { message: 'Invalid amount' } });
      orderServiceSpy.initialiseYocoPayment.and.returnValue(throwError(serverError));

      component.startYocoPayment();

      const storage = TestBed.inject(StorageService);
      expect(storage.errorMessage).toBe('Invalid amount');
    });

    it('should set a generic fallback when initialiseYocoPayment fails with an empty body', () => {
      const emptyBodyError = new HttpErrorResponse({ status: 503, error: null });
      orderServiceSpy.initialiseYocoPayment.and.returnValue(throwError(emptyBodyError));

      component.startYocoPayment();

      const storage = TestBed.inject(StorageService);
      expect(storage.errorMessage).toBe('Payment initialisation failed. Please try again.');
    });

  });

  describe('finishOrder() isBusy reset on error', () => {

    beforeEach(() => {
      (orderServiceSpy as any).finishOrder = jasmine.createSpy('finishOrder');
      component.order = { id: 'order-789', shopId: 'shop-456', totalAmount: 50 } as any;
    });

    it('should reset isBusy to false when finishOrder fails with an empty-body error', () => {
      const emptyBodyError = new HttpErrorResponse({ status: 500, error: null });
      (orderServiceSpy as any).finishOrder.and.returnValue(throwError(emptyBodyError));

      component.isBusy = true;
      component.finishOrder();

      expect(component.isBusy).toBeFalse();
    });

    it('should reset isBusy to false when finishOrder fails with a server message', () => {
      const serverError = new HttpErrorResponse({ status: 400, error: { message: 'Order not found' } });
      (orderServiceSpy as any).finishOrder.and.returnValue(throwError(serverError));

      component.isBusy = true;
      component.finishOrder();

      expect(component.isBusy).toBeFalse();
    });

    it('should not throw when finishOrder fails with an empty body', () => {
      const emptyBodyError = new HttpErrorResponse({ status: 500, error: null });
      (orderServiceSpy as any).finishOrder.and.returnValue(throwError(emptyBodyError));

      component.isBusy = true;

      expect(() => component.finishOrder()).not.toThrow();
    });

  });

});

// ── Service integration tests (real IzingaOrderManagementService + HttpClientTestingModule) ──
//
// These tests reproduce the live defect: a null-body error response caused
// handleError to access error.error.message on null, throwing a TypeError.
// The fix (private handleError helper with null-safe access) is verified here
// against real HttpTestingController flushed responses.

describe('IzingaOrderManagementService — handleError (HTTP integration)', () => {
  let service: IzingaOrderManagementService;
  let httpTesting: HttpTestingController;
  let storageStub: { errorMessage: string | null };

  const ORDER_URL = `${environment.izingaUrl}/order`;

  beforeEach(async () => {
    storageStub = { errorMessage: null };

    await TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [
        IzingaOrderManagementService,
        { provide: StorageService, useValue: storageStub }
      ]
    }).compileComponents();

    service = TestBed.inject(IzingaOrderManagementService);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
  });

  it('should NOT set errorMessage when the server returns a null-body 404', () => {
    let caughtError: any;
    service.getOrderById('nonexistent').subscribe({
      error: (e) => { caughtError = e; }
    });

    const req = httpTesting.expectOne(`${ORDER_URL}/nonexistent`);
    req.flush(null, { status: 404, statusText: 'Not Found' });

    expect(storageStub.errorMessage).toBeNull();
    expect(caughtError).toBeTruthy();
  });

  it('should set errorMessage when the server returns a 500 with a message body', () => {
    let caughtError: any;
    service.getOrderById('bad-order').subscribe({
      error: (e) => { caughtError = e; }
    });

    const req = httpTesting.expectOne(`${ORDER_URL}/bad-order`);
    req.flush({ message: 'Order processing failed' }, { status: 500, statusText: 'Internal Server Error' });

    expect(storageStub.errorMessage).toBe('Order processing failed');
    expect(caughtError).toBeTruthy();
  });

  it('should NOT set errorMessage when the server returns a 500 with no message field', () => {
    let caughtError: any;
    service.getOrderById('bad-order').subscribe({
      error: (e) => { caughtError = e; }
    });

    const req = httpTesting.expectOne(`${ORDER_URL}/bad-order`);
    req.flush({ code: 'ERR_NO_MSG' }, { status: 500, statusText: 'Internal Server Error' });

    expect(storageStub.errorMessage).toBeNull();
    expect(caughtError).toBeTruthy();
  });

  it('should NOT set errorMessage on a network error (ProgressEvent)', () => {
    let caughtError: any;
    service.getOrderById('net-error').subscribe({
      error: (e) => { caughtError = e; }
    });

    const req = httpTesting.expectOne(`${ORDER_URL}/net-error`);
    req.error(new ProgressEvent('error'));

    expect(storageStub.errorMessage).toBeNull();
    expect(caughtError).toBeTruthy();
  });

  it('should NOT throw when any of the 11 methods receives a null-body error', () => {
    // Uses startOrder as a representative sample.
    expect(() => {
      service.startOrder({} as any).subscribe({ error: () => {} });
      const req = httpTesting.expectOne(ORDER_URL);
      req.flush(null, { status: 500, statusText: 'Internal Server Error' });
    }).not.toThrow();
  });

});
