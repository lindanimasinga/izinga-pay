import { TestBed, fakeAsync, flushMicrotasks } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { IzingaOrderManagementService } from './izinga-order-management.service';
import { StorageService } from './storage-service.service';

describe('IzingaOrderManagementService', () => {
  let service: IzingaOrderManagementService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [StorageService, IzingaOrderManagementService]
    });
    service = TestBed.inject(IzingaOrderManagementService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});

// ── getTipRecipient: URL contract ─────────────────────────────────────────────
// Verifies that getTipRecipient calls the PUBLIC endpoint, not the token-gated
// /user/{x} path.  Uses HttpTestingController to match the exact URL.

describe('IzingaOrderManagementService — getTipRecipient URL contract', () => {
  let service: IzingaOrderManagementService;
  let httpTesting: HttpTestingController;

  const BASE_URL = 'http://localhost/public/tip-recipient';

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [StorageService, IzingaOrderManagementService]
    });
    service = TestBed.inject(IzingaOrderManagementService);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
  });

  it('calls GET /public/tip-recipient/{id} when given a user id', fakeAsync(() => {
    const recipient = { id: 'user-abc', name: 'Jane', imageUrl: null };
    let result: any;

    service.getTipRecipient('user-abc').subscribe(r => { result = r; });
    flushMicrotasks();

    const req = httpTesting.expectOne(`${BASE_URL}/user-abc`);
    expect(req.request.method).toBe('GET');
    req.flush(recipient);
    flushMicrotasks();

    expect(result).toEqual(recipient);
  }));

  it('calls GET /public/tip-recipient/{phone} when given a mobile number', fakeAsync(() => {
    const recipient = { id: 'user-xyz', name: 'Sipho', imageUrl: null };
    let result: any;

    service.getTipRecipient('0821234567').subscribe(r => { result = r; });
    flushMicrotasks();

    const req = httpTesting.expectOne(`${BASE_URL}/0821234567`);
    expect(req.request.method).toBe('GET');
    req.flush(recipient);
    flushMicrotasks();

    expect(result).toEqual(recipient);
  }));

  it('does NOT call /user/{x} (the token-gated path) for any recipient lookup', fakeAsync(() => {
    service.getTipRecipient('0821234567').subscribe();
    flushMicrotasks();

    // expectOne for the public URL — if the service called /user/0821234567 instead
    // this would throw "unexpected request" after verify().
    const req = httpTesting.expectOne(`${BASE_URL}/0821234567`);
    req.flush({ id: 'u1', name: 'Test', imageUrl: null });
    flushMicrotasks();
  }));

  it('propagates a 404 error observable on not-found', fakeAsync(() => {
    let error: any;

    service.getTipRecipient('unknown').subscribe({ error: e => { error = e; } });
    flushMicrotasks();

    const req = httpTesting.expectOne(`${BASE_URL}/unknown`);
    req.flush(null, { status: 404, statusText: 'Not Found' });
    flushMicrotasks();

    expect(error).toBeTruthy();
    expect(error.status).toBe(404);
  }));
});
