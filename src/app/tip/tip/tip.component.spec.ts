import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { of } from 'rxjs';
import { TipComponent } from './tip.component';
import { IzingaOrderManagementService } from 'src/app/service/izinga-order-management.service';

describe('TipComponent', () => {
  let component: TipComponent;
  let fixture: ComponentFixture<TipComponent>;
  let izingaServiceSpy: jasmine.SpyObj<IzingaOrderManagementService>;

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

    await TestBed.configureTestingModule({
      declarations: [TipComponent],
      imports: [FormsModule],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        { provide: IzingaOrderManagementService, useValue: izingaServiceSpy },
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
});
