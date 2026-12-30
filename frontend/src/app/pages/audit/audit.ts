import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/api.service';
import { AuditLog, UserSummary } from '../../core/models';
import { timeAgo } from '../../core/format';

@Component({
  selector: 'app-audit',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './audit.html',
  styleUrl: './audit.css',
})
export class Audit implements OnInit {
  private api = inject(ApiService);

  logs = signal<AuditLog[]>([]);
  total = signal(0);
  page = signal(1);
  limit = signal(20);
  users = signal<UserSummary[]>([]);

  filters = {
    action: '',
    resourceType: '',
    resourceId: '',
    userId: '',
    from: '',
    to: '',
  };

  loading = signal(true);
  error = signal<string | null>(null);

  totalPages = computed(() =>
    Math.max(1, Math.ceil(this.total() / this.limit())),
  );

  ngOnInit(): void {
    this.loadUsers();
    this.load();
  }

  loadUsers(): void {
    this.api.getUsers({ limit: 100 }).subscribe({
      next: (res) => this.users.set(res.data),
      error: () => {
        // Non-blocking — audit log still renders; user column falls back to ids
      },
    });
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);

    const params: Record<string, string | number | undefined> = {
      page: this.page(),
      limit: this.limit(),
      action: this.filters.action.trim() || undefined,
      resourceType: this.filters.resourceType.trim() || undefined,
      resourceId: this.filters.resourceId.trim() || undefined,
      userId: this.filters.userId || undefined,
      from: this.filters.from ? this.dayStartIso(this.filters.from) : undefined,
      to: this.filters.to ? this.dayEndIso(this.filters.to) : undefined,
    };

    this.api.getAuditLogs(params).subscribe({
      next: (res) => {
        this.logs.set(res.data);
        this.total.set(res.total);
        this.loading.set(false);
      },
      error: (e) => {
        this.loading.set(false);
        this.error.set(this.errorMessage(e, 'Failed to load audit log'));
      },
    });
  }

  applyFilters(): void {
    this.page.set(1);
    this.load();
  }

  resetFilters(): void {
    this.filters = {
      action: '',
      resourceType: '',
      resourceId: '',
      userId: '',
      from: '',
      to: '',
    };
    this.page.set(1);
    this.load();
  }

  previousPage(): void {
    if (this.page() <= 1) return;
    this.page.update((p) => p - 1);
    this.load();
  }

  nextPage(): void {
    if (this.page() >= this.totalPages()) return;
    this.page.update((p) => p + 1);
    this.load();
  }

  private dayStartIso(d: string): string {
    return new Date(`${d}T00:00:00.000Z`).toISOString();
  }
  private dayEndIso(d: string): string {
    return new Date(`${d}T23:59:59.999Z`).toISOString();
  }

  private errorMessage(e: any, fallback: string): string {
    const m = e?.error?.message;
    if (Array.isArray(m)) return m.join(', ');
    return typeof m === 'string' && m.length > 0 ? m : fallback;
  }

  // ── Template helpers ─────────────────────────────────────
  userName(userId: string | null): string {
    if (!userId) return 'System';
    const u = this.users().find((x) => x.id === userId);
    return u ? u.fullName : `User ${userId.slice(0, 8)}…`;
  }

  roleOf(userId: string | null): string | null {
    if (!userId) return null;
    return this.users().find((x) => x.id === userId)?.role ?? null;
  }

  formatDate(iso: string): string {
    return new Date(iso).toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  }

  ago(iso: string): string {
    return timeAgo(iso);
  }

  shortId(id: string): string {
    return id.length > 12 ? `${id.slice(0, 8)}…` : id;
  }

  pretty(metadata: Record<string, unknown> | null): string {
    return JSON.stringify(metadata, null, 2);
  }

  actionClass(action: string): string {
    if (action.includes('deleted') || action.includes('delete')) return 'critical';
    if (action.includes('resolved') || action.includes('archived')) return 'warning';
    if (action.startsWith('auth.')) return 'info';
    return 'primary';
  }

  trackLog(_: number, l: AuditLog): string {
    return l.id;
  }

  trackById(_: number, o: { id: string }): string {
    return o.id;
  }
}