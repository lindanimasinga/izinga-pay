import { Injectable } from '@angular/core';
import { Observable, throwError } from 'rxjs';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import {StoreProfile, Order, UserProfile, Promotion} from '../model/models'
import { StorageService } from './storage-service.service';
import { environment } from 'src/environments/environment';
import { catchError } from 'rxjs/operators';
import { YocoPaymentInitiate, YocoPaymentInitiateResponse } from '../model/yoco-payment-initiate';
import { UserCardLink } from '../model/user-card-link';

/**
 * Minimal public shape returned by GET /public/tip-recipient/{idOrPhone}.
 * Only id, name, and imageUrl are guaranteed; no auth is required to call that endpoint.
 */
export interface TipRecipient {
  id: string;
  name: string | null;
  imageUrl: string | null;
}

@Injectable({
  providedIn: 'root'
})
export class IzingaOrderManagementService {

  constructor(private http: HttpClient, private storage: StorageService) { }

  getStoreById(id : string): Observable<StoreProfile> {
    return this.http.get<StoreProfile>(`${environment.izingaUrl}/store/${id}`, {headers: this.headers});
  }

  get headers(){ 
    return {
    "Content-type": "application/json",
    "app-version": "3.0.0",
    };
  }

  startOrder(order: Order) : Observable<Order> {
    return this.http
        .post<Order>(`${environment.izingaUrl}/order`, order, {headers: this.headers})
        .pipe(catchError(err => this.handleError(err)))
  }

  finishOrder(order: Order) : Observable<Order> {
    return this.http
        .patch<Order>(`${environment.izingaUrl}/order/${order.id}`, order, {headers: this.headers})
        .pipe(catchError(err => this.handleError(err)))
  }

  applyPromo(order: Order, promoCode: string): Observable<Order> {
    return this.http
        .patch<Order>(`${environment.izingaUrl}/order/${order.id}/promocode/${promoCode}`, {headers: this.headers})
        .pipe(catchError(err => this.handleError(err)))
  }

  getAllOrdersByMobileNumber(mobileNumber: string) : Observable<Array<Order>> {
    return this.http
        .get<Array<Order>>(`${environment.izingaUrl}/order?phone=${mobileNumber}`, {headers: this.headers})
        .pipe(catchError(err => this.handleError(err)))
  }

  getAllOrdersByStoreId(storeId: string) {
    return this.http
        .get<Array<Order>>(`${environment.izingaUrl}/order?storeId=${storeId}`, {headers: this.headers})
        .pipe(catchError(err => this.handleError(err)))
  }

  getAllPromotionsByStoreId(storeId: string) {
    return this.http
        .get<Array<Promotion>>(`${environment.izingaUrl}/promotion?storeType=${environment.storeType}&storeId=${storeId}`, {headers: this.headers})
        .pipe(catchError(err => this.handleError(err)))
  }

  getOrderById(orderId: string) : Observable<Order> {
    return this.http
    .get<Order>(`${environment.izingaUrl}/order/${orderId}`, {headers: this.headers})
    .pipe(catchError(err => this.handleError(err)))
  }

  registerCustomer(userProfile: UserProfile) : Observable<UserProfile> {
    return this.http
        .post<UserProfile>(`${environment.izingaUrl}/user`, userProfile, {headers: this.headers})
        .pipe(catchError(err => this.handleError(err)))
  }

  getCustomerByPhoneNumber(mobileNumber: string): Observable<UserProfile> {
    return this.http
        .get<UserProfile>(`${environment.izingaUrl}/user/${mobileNumber}`, {headers: this.headers});
  }

  getLinkedUserToCard(cardId: string): Observable<UserCardLink>  {
    return this.http
        .get<UserProfile>(`${environment.izingaUrl}/linkCode/${cardId}`, {headers: this.headers})
        .pipe(catchError(err => this.handleError(err)))
  }

  getCustomerById(customerId: string): Observable<UserProfile> {
    return this.http
        .get<UserProfile>(`${environment.izingaUrl}/user/${customerId}`, {headers: this.headers})
        .pipe(catchError(err => this.handleError(err)))
  }

  /**
   * Looks up a tip recipient by user ID or SA mobile number.
   * Uses the PUBLIC endpoint — no auth token is required.
   * Returns only { id, name, imageUrl }; callers must not assume any other field.
   * Returns a 404 error observable when the recipient is not found.
   */
  getTipRecipient(idOrPhone: string): Observable<TipRecipient> {
    return this.http
        .get<TipRecipient>(`${environment.izingaUrl}/public/tip-recipient/${idOrPhone}`, {headers: this.headers})
        .pipe(catchError(err => this.handleError(err)));
  }

  initialiseYocoPayment(yocoData: YocoPaymentInitiate): Observable<YocoPaymentInitiateResponse> {
    return this.http
        .post<UserProfile>(`${environment.izingaUrl}/yoco/payment/initiate`, yocoData, {headers: this.headers})
        .pipe(catchError(err => this.handleError(err)))
  }

  /**
   * Null-safe error handler shared by all HTTP calls.
   * Sets the global error banner only when the server supplied a message
   * (never adds a generic fallback — callers that need user feedback supply
   * their own).  getOrderById is polled by SucessComponent which has its own
   * NETWORK_ERROR screen; a banner there would show two errors at once.
   * Always rethrows the original HttpErrorResponse so callers can react.
   */
  private handleError(error: HttpErrorResponse): Observable<never> {
    if (error?.error?.message) {
      this.storage.errorMessage = error.error.message;
    }
    return throwError(error);
  }
}
