import { Routes } from '@angular/router';
import { authGuard, adminGuard } from './core/auth.guard';

export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () =>
      import('./pages/login/login').then((m) => m.Login),
  },
  {
    path: '',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./layout/shell.component').then((m) => m.ShellComponent),
    children: [
      { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
      {
        path: 'dashboard',
        loadComponent: () =>
          import('./pages/dashboard/dashboard').then((m) => m.Dashboard),
      },
      {
        path: 'farms',
        loadComponent: () =>
          import('./pages/farms/farms').then((m) => m.Farms),
      },
      {
        path: 'devices',
        loadComponent: () =>
          import('./pages/devices/devices').then((m) => m.Devices),
      },
      {
        path: 'rules',
        loadComponent: () =>
          import('./pages/rules/rules').then((m) => m.Rules),
      },
      {
        path: 'alerts',
        loadComponent: () =>
          import('./pages/alerts/alerts').then((m) => m.Alerts),
      },
      {
        path: 'incidents',
        loadComponent: () =>
          import('./pages/incidents/incidents').then((m) => m.Incidents),
      },
      {
        path: 'recommendations',
        loadComponent: () =>
          import('./pages/recommendations/recommendations').then(
            (m) => m.Recommendations,
          ),
      },
      {
        path: 'analytics',
        loadComponent: () =>
          import('./pages/analytics/analytics').then((m) => m.Analytics),
      },
      {
        path: 'audit',
        canActivate: [adminGuard],
        loadComponent: () =>
          import('./pages/audit/audit').then((m) => m.Audit),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];