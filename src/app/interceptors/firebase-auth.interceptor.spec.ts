import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { HTTP_INTERCEPTORS, HttpClient } from '@angular/common/http';
import { FirebaseAuthInterceptor } from './firebase-auth.interceptor';
import { FirebaseService } from '../service/firebase.service';
import { environment } from 'src/environments/environment';

describe('FirebaseAuthInterceptor', () => {
  let http: HttpClient;
  let httpMock: HttpTestingController;
  let mockFirebaseService: jasmine.SpyObj<FirebaseService>;

  const izingaUrl = environment.izingaUrl;

  beforeEach(() => {
    mockFirebaseService = jasmine.createSpyObj('FirebaseService', [], {
      currentUser: null
    });

    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [
        {
          provide: HTTP_INTERCEPTORS,
          useClass: FirebaseAuthInterceptor,
          multi: true
        },
        { provide: FirebaseService, useValue: mockFirebaseService }
      ]
    });

    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('should NOT add Authorization header when no user is signed in', () => {
    http.get(`${izingaUrl}/user/123`).subscribe();

    const req = httpMock.expectOne(`${izingaUrl}/user/123`);
    expect(req.request.headers.has('Authorization')).toBeFalse();
    req.flush({});
  });

  it('should add Authorization Bearer header when user is signed in', (done) => {
    const fakeToken = 'fake-id-token-xyz';
    const fakeUser = {
      getIdToken: () => Promise.resolve(fakeToken)
    } as any;

    // Override currentUser to return fakeUser
    Object.defineProperty(mockFirebaseService, 'currentUser', { get: () => fakeUser });

    http.get(`${izingaUrl}/user/abc123`).subscribe(() => {
      done();
    });

    // Wait for the promise in the interceptor to resolve
    setTimeout(() => {
      const req = httpMock.expectOne(`${izingaUrl}/user/abc123`);
      expect(req.request.headers.get('Authorization')).toBe(`Bearer ${fakeToken}`);
      req.flush({});
    }, 0);
  });

  it('should NOT intercept requests to external URLs', () => {
    const externalUrl = 'https://external.example.com/api/data';
    http.get(externalUrl).subscribe();

    const req = httpMock.expectOne(externalUrl);
    expect(req.request.headers.has('Authorization')).toBeFalse();
    req.flush({});
  });

  it('should NOT add Authorization header for non-izinga URLs even when user is signed in', () => {
    const fakeUser = {
      getIdToken: () => Promise.resolve('some-token')
    } as any;
    Object.defineProperty(mockFirebaseService, 'currentUser', { get: () => fakeUser });

    const yocoUrl = 'https://pay.yoco.com/checkout';
    http.get(yocoUrl).subscribe();

    const req = httpMock.expectOne(yocoUrl);
    expect(req.request.headers.has('Authorization')).toBeFalse();
    req.flush({});
  });
});
