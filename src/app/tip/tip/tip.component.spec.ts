import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { of, throwError } from 'rxjs';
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
