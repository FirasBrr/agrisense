import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { adminGuard, authGuard } from '../auth.guard';
import { AuthService } from '../auth.service';
import { AuthUser } from '../models';

const adminUser: AuthUser = {
  id: 'u1', organizationId: 'o1', email: 'admin@alpha.test', fullName: 'Alpha Admin', role: 'PLATFORM_ADMIN',
};

describe('auth guards', () => {
  let navigated: string | null;
  let auth: {
    accessToken: string | null;
    user: () => AuthUser | null;
    loadMe: () => Observable<AuthUser>;
    isAuthenticated: () => boolean;
    isAdmin: () => boolean;
  };

  beforeEach(() => {
    navigated = null;
    auth = {
      accessToken: null,
      user: () => null,
      loadMe: () => of(adminUser),
      isAuthenticated: () => false,
      isAdmin: () => false,
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: auth },
        { provide: Router, useValue: { navigateByUrl: (u: string) => { navigated = u; return true; } } },
      ],
    });
  });

  const runGuard = (guard: any) =>
    TestBed.runInInjectionContext(() => guard({} as any, {} as any));

  it('authGuard allows access when a token and user are present', () => {
    auth.accessToken = 't';
    auth.user = () => adminUser;
    expect(runGuard(authGuard)).toBe(true);
  });

  it('authGuard redirects to /login when there is no token', () => {
    expect(runGuard(authGuard)).toBe(false);
    expect(navigated).toBe('/login');
  });

  it('authGuard loads the user when a token exists but user is null', () => {
    auth.accessToken = 't';
    auth.user = () => null;
    auth.loadMe = () => of(adminUser);
    let emitted: boolean | undefined;
    (runGuard(authGuard) as Observable<boolean>).subscribe((v) => (emitted = v));
    expect(emitted).toBe(true);
  });

  it('authGuard redirects if loadMe fails', () => {
    auth.accessToken = 't';
    auth.user = () => null;
    auth.loadMe = () => throwError(() => new Error('401'));
    let emitted: boolean | undefined;
    (runGuard(authGuard) as Observable<boolean>).subscribe((v) => (emitted = v));
    expect(emitted).toBe(false);
    expect(navigated).toBe('/login');
  });

  it('adminGuard allows platform admins', () => {
    auth.isAuthenticated = () => true;
    auth.isAdmin = () => true;
    expect(runGuard(adminGuard)).toBe(true);
  });

  it('adminGuard redirects non-admins to /dashboard', () => {
    auth.isAuthenticated = () => true;
    auth.isAdmin = () => false;
    expect(runGuard(adminGuard)).toBe(false);
    expect(navigated).toBe('/dashboard');
  });

  it('adminGuard redirects unauthenticated users to /login', () => {
    auth.isAuthenticated = () => false;
    expect(runGuard(adminGuard)).toBe(false);
    expect(navigated).toBe('/login');
  });
});