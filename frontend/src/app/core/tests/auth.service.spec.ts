import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router } from '@angular/router';
import { AuthService } from '../auth.service';
import { AuthTokens, AuthUser } from '../models';
import { environment } from '../../../environments/environment';

const tokens: AuthTokens = { accessToken: 'a1', refreshToken: 'r1', expiresIn: '15m' };
const adminUser: AuthUser = {
  id: 'u1', organizationId: 'o1', email: 'admin@alpha.test', fullName: 'Alpha Admin', role: 'PLATFORM_ADMIN',
};

describe('AuthService', () => {
  let service: AuthService;
  let http: HttpTestingController;
  let navigated: string | null;

  beforeEach(() => {
    localStorage.clear();
    navigated = null;
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Router, useValue: { navigateByUrl: (u: string) => { navigated = u; return true; } } },
      ],
    });
    service = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  it('login stores tokens and loads the current user', () => {
    service.login('admin@alpha.test', 'Password123!').subscribe();
    const login = http.expectOne(`${environment.apiUrl}/auth/login`);
    expect(login.request.method).toBe('POST');
    expect(login.request.body).toEqual({ email: 'admin@alpha.test', password: 'Password123!' });
    login.flush(tokens);

    expect(service.accessToken).toBe('a1');
    expect(service.refreshToken).toBe('r1');

    http.expectOne(`${environment.apiUrl}/auth/me`).flush(adminUser);

    expect(service.user()).toEqual(adminUser);
    expect(service.isAuthenticated()).toBe(true);
    expect(service.isAdmin()).toBe(true);
    expect(service.canManage()).toBe(true);
  });

  it('farm manager canManage but is not admin', () => {
    service.loadMe().subscribe();
    http.expectOne(`${environment.apiUrl}/auth/me`).flush({ ...adminUser, role: 'FARM_MANAGER' });
    expect(service.isAdmin()).toBe(false);
    expect(service.canManage()).toBe(true);
  });

  it('operator is neither admin nor manager', () => {
    service.loadMe().subscribe();
    http.expectOne(`${environment.apiUrl}/auth/me`).flush({ ...adminUser, role: 'OPERATOR' });
    expect(service.isAdmin()).toBe(false);
    expect(service.canManage()).toBe(false);
  });

  it('refresh posts the stored refresh token and stores the new pair', () => {
    localStorage.setItem('agrisense_refresh', 'r-old');
    service.refresh().subscribe();
    const req = http.expectOne(`${environment.apiUrl}/auth/refresh`);
    expect(req.request.body).toEqual({ refreshToken: 'r-old' });
    req.flush({ accessToken: 'a2', refreshToken: 'r2', expiresIn: '15m' });
    expect(service.accessToken).toBe('a2');
    expect(service.refreshToken).toBe('r2');
  });

  it('logout revokes the refresh token and clears storage', () => {
    localStorage.setItem('agrisense_access', 'a1');
    localStorage.setItem('agrisense_refresh', 'r1');
    service.logout();
    const req = http.expectOne(`${environment.apiUrl}/auth/logout`);
    expect(req.request.body).toEqual({ refreshToken: 'r1' });
    req.flush({ success: true });
    expect(localStorage.getItem('agrisense_access')).toBeNull();
    expect(localStorage.getItem('agrisense_refresh')).toBeNull();
    expect(service.user()).toBeNull();
    expect(navigated).toBe('/login');
  });
});