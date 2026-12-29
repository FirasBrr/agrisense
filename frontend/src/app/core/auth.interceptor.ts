import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, switchMap, throwError } from 'rxjs';
import { AuthService } from './auth.service';

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);

  // Don't attach token to auth endpoints
  const isAuthCall = req.url.includes('/auth/login') || req.url.includes('/auth/refresh');

  const authReq = !isAuthCall && auth.accessToken
    ? req.clone({ setHeaders: { Authorization: `Bearer ${auth.accessToken}` } })
    : req;

  return next(authReq).pipe(
    catchError((err: HttpErrorResponse) => {
      if (
        err.status === 401 &&
        !isAuthCall &&
        !req.url.includes('/auth/me') &&
        auth.refreshToken
      ) {
        return auth.refresh().pipe(
          switchMap(() =>
            next(
              req.clone({
                setHeaders: { Authorization: `Bearer ${auth.accessToken}` },
              }),
            ),
          ),
          catchError((refreshErr) => {
            auth.logout();
            return throwError(() => refreshErr);
          }),
        );
      }

      if (err.status === 401 && req.url.includes('/auth/me')) {
        auth.logout();
      }

      return throwError(() => err);
    }),
  );
};