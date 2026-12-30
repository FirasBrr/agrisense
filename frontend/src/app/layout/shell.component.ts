import { Component, inject, signal } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { CommonModule } from '@angular/common';
import { AuthService } from '../core/auth.service';

@Component({
  selector: 'app-shell',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, CommonModule],
  template: `
    <div class="shell">
      <aside class="sidebar" [class.open]="menuOpen()">
        <div class="brand">AgriSense</div>
        <nav>
          <a routerLink="/dashboard" routerLinkActive="active" (click)="close()">Dashboard</a>
          <a routerLink="/farms" routerLinkActive="active" (click)="close()">Farms &amp; Zones</a>
          <a routerLink="/devices" routerLinkActive="active" (click)="close()">Devices</a>
          <a routerLink="/rules" routerLinkActive="active" (click)="close()">Rules</a>
          <a routerLink="/alerts" routerLinkActive="active" (click)="close()">Alerts</a>
          <a routerLink="/incidents" routerLinkActive="active" (click)="close()">Incidents</a>
          <a routerLink="/recommendations" routerLinkActive="active" (click)="close()">Recommendations</a>
          <a routerLink="/analytics" routerLinkActive="active" (click)="close()">Analytics</a>
          <a *ngIf="auth.isAdmin()" routerLink="/audit" routerLinkActive="active" (click)="close()">Audit</a>
        </nav>
        <div class="user-box">
          <div>{{ auth.user()?.fullName }}</div>
          <small>{{ auth.user()?.role }}</small>
          <button class="btn secondary sm" (click)="auth.logout()">Logout</button>
        </div>
      </aside>

      <div class="main">
        <header class="topbar">
          <button class="menu-btn" (click)="menuOpen.set(!menuOpen())" aria-label="Toggle menu">☰</button>
          <span>{{ auth.user()?.email }}</span>
        </header>
        <main class="content">
          <router-outlet />
        </main>
      </div>
    </div>
  `,
  styles: [`
    .shell {
      display: flex;
      min-height: 100vh;
      align-items: flex-start;   /* don't stretch sidebar to content height */
    }

    .sidebar {
      width: 230px;
      background: var(--dark-green);
      color: #fff;
      display: flex;
      flex-direction: column;
      padding: 1rem;
      flex-shrink: 0;

      /* pin to viewport; scroll internally if nav is taller than the screen */
      position: sticky;
      top: 0;
      align-self: flex-start;
      height: 100vh;
      max-height: 100vh;
      overflow-y: auto;
      overscroll-behavior: contain;
    }

    .brand {
      font-weight: 700;
      font-size: 1.25rem;
      margin-bottom: 1.25rem;
      color: var(--secondary);
    }

    nav {
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
      flex: 1;
    }

    nav a {
      color: #d1fae5;
      text-decoration: none;
      padding: 0.5rem 0.6rem;
      border-radius: 8px;
      font-weight: 500;
    }
    nav a:hover { background: rgba(255, 255, 255, 0.08); }
    nav a.active { background: var(--primary); color: #fff; }

    .user-box {
      border-top: 1px solid rgba(255, 255, 255, 0.15);
      padding-top: 0.75rem;
      font-size: 13px;
      margin-top: auto;          /* stays at bottom of the 100vh sidebar */
    }
    .user-box small { display: block; opacity: 0.75; margin-bottom: 0.5rem; }
    .btn.sm { padding: 0.35rem 0.6rem; font-size: 12px; }

    .main {
      flex: 1;
      display: flex;
      flex-direction: column;
      min-width: 0;
    }

    .topbar {
      background: var(--surface);
      border-bottom: 1px solid var(--border);
      padding: 0.6rem 1rem;
      display: flex;
      align-items: center;
      gap: 0.75rem;
      position: sticky;          /* keep topbar visible while content scrolls */
      top: 0;
      z-index: 20;
    }

    .menu-btn {
      display: none;
      background: none;
      border: none;
      font-size: 20px;
    }

    .content { padding: 1rem; }

    @media (max-width: 767px) {
      .sidebar {
        position: fixed;
        inset: 0 auto 0 0;
        height: 100vh;
        z-index: 50;
        transform: translateX(-100%);
        transition: transform .2s;
      }
      .sidebar.open { transform: translateX(0); }
      .menu-btn { display: inline; }
    }
  `],
})
export class ShellComponent {
  auth = inject(AuthService);
  menuOpen = signal(false);
  close() { this.menuOpen.set(false); }
}