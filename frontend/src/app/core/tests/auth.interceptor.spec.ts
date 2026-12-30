import { TestBed } from '@angular/core/testing';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router } from '@angular/router';
import { authInterceptor } from '../auth.interceptor';
import { environment } from '../../../environments/environment';

describe('authInterceptor', () => {
  let http: HttpClient;
  let mock: HttpTestingController;
  let navigated: string | null;

  beforeEach(() => {
    localStorage.clear();
    navigated = null;
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: Router, useValue: { navigateByUrl: (u: string) => { navigated = u; return true; } } },
      ],
    });
    http = TestBed.inject(HttpClient);
    mock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    mock.verify();
    localStorage.clear();
  });

  it('attaches a Bearer token to API requests', () => {
    localStorage.setItem('agrisense_access', 'token-1');
    http.get(`${environment.apiUrl}/farms`).subscribe();
    const req = mock.expectOne(`${environment.apiUrl}/farms`);
    expect(req.request.headers.get('Authorization')).toBe('Bearer token-1');
    req.flush({});
  });

  it('does not attach a token to login or refresh calls', () => {
    localStorage.setItem('agrisense_access', 'token-1');
    http.post(`${environment.apiUrl}/auth/login`, {}).subscribe();
    http.post(`${environment.apiUrl}/auth/refresh`, {}).subscribe();
    for (const url of ['/auth/login', '/auth/refresh']) {
      const req = mock.expectOne(`${environment.apiUrl}${url}`);
      expect(req.request.headers.has('Authorization')).toBe(false);
      req.flush({});
    }
  });

  it('on 401 refreshes the token and retries the original request', () => {
    localStorage.setItem('agrisense_access', 'old');
    localStorage.setItem('agrisense_refresh', 'r1');

    let result: unknown;
    http.get(`${environment.apiUrl}/farms`).subscribe((r) => (result = r));

    mock.expectOne(`${environment.apiUrl}/farms`).flush(null, { status: 401, statusText: 'Unauthorized' });

    const refresh = mock.expectOne(`${environment.apiUrl}/auth/refresh`);
    expect(refresh.request.body).toEqual({ refreshToken: 'r1' });
    refresh.flush({ accessToken: 'new', refreshToken: 'r2', expiresIn: '15m' });

    const retried = mock.expectOne(`${environment.apiUrl}/farms`);
    expect(retried.request.headers.get('Authorization')).toBe('Bearer new');
    retried.flush({ ok: true });

    expect(result).toEqual({ ok: true });
  });

  it('logs the user out when the refresh request fails', () => {
    localStorage.setItem('agrisense_access', 'old');
    localStorage.setItem('agrisense_refresh', 'r1');

    http.get(`${environment.apiUrl}/farms`).subscribe({ error: () => {} });

    mock.expectOne(`${environment.apiUrl}/farms`).flush(null, { status: 401, statusText: 'Unauthorized' });
    mock.expectOne(`${environment.apiUrl}/auth/refresh`).flush(null, { status: 401, statusText: 'Unauthorized' });

    mock.expectOne(`${environment.apiUrl}/auth/logout`).flush({ success: true });

    expect(localStorage.getItem('agrisense_access')).toBeNull();
    expect(localStorage.getItem('agrisense_refresh')).toBeNull();
    expect(navigated).toBe('/login');
  });
});