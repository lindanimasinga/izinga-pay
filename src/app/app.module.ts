import { BrowserModule } from '@angular/platform-browser';
import { NgModule, CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';

import { AppRoutingModule } from './app-routing.module';
import { AppComponent } from './app.component';
import { IzingaOrderManagementService } from './service/izinga-order-management.service';
import { StorageService } from './service/storage-service.service';
import { PaymentService } from './service/payment.service';
import { FormsModule } from '@angular/forms';
import { HttpClientModule, HTTP_INTERCEPTORS } from '@angular/common/http';
import {PayfastComponent} from './payfast/payfast.component'
import {OzowPaymentComponent} from './ozow-payment/ozow-payment.component';
import { PayComponent } from './pay/pay.component';
import { YocoComponent } from './yoco/yoco.component';
import { TipComponent } from './tip/tip/tip.component';
import { SucessComponent } from './tip/sucess/sucess.component'
import { FirebaseAuthInterceptor } from './interceptors/firebase-auth.interceptor';

@NgModule({
  declarations: [
    AppComponent,
    PayfastComponent,
    OzowPaymentComponent,
    PayComponent,
    YocoComponent,
    TipComponent,
    SucessComponent
  ],
  imports: [
    BrowserModule,
    AppRoutingModule,
    FormsModule,
    AppRoutingModule,
    HttpClientModule
  ],
  providers: [
    IzingaOrderManagementService,
    StorageService,
    PaymentService,
    {
      provide: HTTP_INTERCEPTORS,
      useClass: FirebaseAuthInterceptor,
      multi: true
    }
  ],
  bootstrap: [AppComponent],
  schemas: [CUSTOM_ELEMENTS_SCHEMA]
})
export class AppModule { }
