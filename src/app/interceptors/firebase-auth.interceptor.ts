import { Injectable } from '@angular/core';
import {
  HttpInterceptor,
  HttpRequest,
  HttpHandler,
  HttpEvent
} from '@angular/common/http';
import { Observable, from } from 'rxjs';
import { switchMap } from 'rxjs/operators';
import { FirebaseService } from '../service/firebase.service';
import { environment } from 'src/environments/environment';

/**
 * FirebaseAuthInterceptor — appends `Authorization: Bearer <idToken>` to all
 * requests targeting the iZinga backend (`environment.izingaUrl`) when a
 * Firebase user is currently signed in.
 *
 * Required because the backend SEC-PII-01 fix gated `GET /user/{id}` and other
 * user endpoints behind Firebase ID-token verification.  Requests made before
 * sign-in (OTP-less flows such as the tip messenger lookup for unauthenticated
 * customers) carry no currentUser and therefore pass through without an
 * Authorization header — the backend must continue to serve those endpoints
 * publicly or via an alternative unauthenticated route.
 */
@Injectable()
export class FirebaseAuthInterceptor implements HttpInterceptor {

  constructor(private firebaseService: FirebaseService) {}

  intercept(req: HttpRequest<any>, next: HttpHandler): Observable<HttpEvent<any>> {
    // Only intercept requests to the iZinga backend.
    if (!req.url.startsWith(environment.izingaUrl)) {
      return next.handle(req);
    }

    const currentUser = this.firebaseService.currentUser;
    if (!currentUser) {
      // Not authenticated — pass through without an Authorization header.
      return next.handle(req);
    }

    // Fetch a fresh ID token (auto-refreshed by the Firebase SDK when near expiry).
    return from(currentUser.getIdToken()).pipe(
      switchMap(idToken => {
        const authReq = req.clone({
          setHeaders: {
            Authorization: `Bearer ${idToken}`,
          },
        });
        return next.handle(authReq);
      })
    );
  }
}
