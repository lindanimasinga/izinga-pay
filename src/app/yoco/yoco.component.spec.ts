import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { Subject, of } from 'rxjs';
import { YocoComponent } from './yoco.component';
import { IzingaOrderManagementService } from '../service/izinga-order-management.service';
import { StorageService } from '../service/storage-service.service';
import { environment } from 'src/environments/environment';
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

  it('should pass environment.yocoProcessingMode to initialiseYocoPayment', () => {
    // Use a Subject so the subscribe callback (which sets window.location.href) never fires,
    // preventing an unintended navigation side-effect inside the test.
    const paymentSubject = new Subject<YocoPaymentInitiateResponse>();
    orderServiceSpy.initialiseYocoPayment.and.returnValue(paymentSubject.asObservable());

    component.order = { id: 'order-123', shopId: 'shop-456', totalAmount: 100 } as any;
    component.callBackUrl = 'https://shop.izinga.co.za';

    component.startYocoPayment();

    expect(orderServiceSpy.initialiseYocoPayment).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({ processingMode: environment.yocoProcessingMode })
    );
  });
});
