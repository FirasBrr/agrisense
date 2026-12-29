import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';
import { catchError, map, of } from 'rxjs';

export const authGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);

  if (auth.accessToken && auth.user()) return true;

  if (auth.accessToken && !auth.user()) {
    return auth.loadMe().pipe(
      map(() => true),
      catchError(() => {
        router.navigateByUrl('/login');
        return of(false);
      }),
    );
  }

  router.navigateByUrl('/login');
  return false;
};

export const adminGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);

  if (!auth.isAuthenticated()) {
    router.navigateByUrl('/login');
    return false;
  }
  if (!auth.isAdmin()) {
    router.navigateByUrl('/dashboard');
    return false;
  }
  return true;
};