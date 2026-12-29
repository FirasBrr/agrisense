import { Injectable, inject, signal, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { tap, catchError, throwError, switchMap } from 'rxjs';
import { environment } from '../../environments/environment';
import { AuthTokens, AuthUser } from './models';
const ACCESS_KEY = 'agrisense_access';
const REFRESH_KEY = 'agrisense_refresh';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private http = inject(HttpClient);
  private router = inject(Router);

  readonly user = signal<AuthUser | null>(null);
  readonly isAuthenticated = computed(() => !!this.user());
  readonly isAdmin = computed(() => this.user()?.role === 'PLATFORM_ADMIN');
  readonly canManage = computed(() => {
    const r = this.user()?.role;
    return r === 'PLATFORM_ADMIN' || r === 'FARM_MANAGER';
  });

  private api = environment.apiUrl;

  get accessToken(): string | null {
    return localStorage.getItem(ACCESS_KEY);
  }

  get refreshToken(): string | null {
    return localStorage.getItem(REFRESH_KEY);
  }

    login(email: string, password: string) {
    return this.http
      .post<AuthTokens>(`${this.api}/auth/login`, { email, password })
      .pipe(
        tap((tokens) => this.storeTokens(tokens)),
        switchMap(() => this.loadMe()),
      );
  }

  loadMe() {
    return this.http.get<AuthUser>(`${this.api}/auth/me`).pipe(
      tap((u) => this.user.set(u)),
      catchError((err) => {
        this.clear();
        return throwError(() => err);
      }),
    );
  }

  refresh() {
    const rt = this.refreshToken;
    if (!rt) return throwError(() => new Error('No refresh token'));
    return this.http
      .post<AuthTokens>(`${this.api}/auth/refresh`, { refreshToken: rt })
      .pipe(tap((tokens) => this.storeTokens(tokens)));
  }

  logout() {
    const rt = this.refreshToken;
    if (rt) {
      this.http.post(`${this.api}/auth/logout`, { refreshToken: rt }).subscribe({
        complete: () => this.finishLogout(),
        error: () => this.finishLogout(),
      });
    } else {
      this.finishLogout();
    }
  }

  private finishLogout() {
    this.clear();
    this.router.navigateByUrl('/login');
  }

  private storeTokens(tokens: AuthTokens) {
    localStorage.setItem(ACCESS_KEY, tokens.accessToken);
    localStorage.setItem(REFRESH_KEY, tokens.refreshToken);
  }

  private clear() {
    localStorage.removeItem(ACCESS_KEY);
    localStorage.removeItem(REFRESH_KEY);
    this.user.set(null);
  }
}