import { Injectable, NgZone, inject, signal } from '@angular/core';
import { environment } from '../../environments/environment';
import { AuthService } from './auth.service';

type Handler = (data: any) => void;

@Injectable({ providedIn: 'root' })
export class RealtimeService {
  private readonly auth = inject(AuthService);
  private readonly zone = inject(NgZone);

  private es: EventSource | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private handlers = new Map<string, Set<Handler>>();

  readonly connected = signal(false);

  connect(): void {
    if (this.es) return;
    const token = this.auth.accessToken;
    if (!token) return;

    const url = `${environment.apiUrl}/events?token=${encodeURIComponent(token)}`;
    const es = new EventSource(url);
    this.es = es;

    es.onopen = () => {
      this.zone.run(() => this.connected.set(true));
    };

    es.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data) as { type: string; data: any; at: string };
        const set = this.handlers.get(msg.type);
        if (set) {
          this.zone.run(() => {
            set.forEach((h) => h(msg.data));
          });
        }
      } catch {
        // ignore heartbeat / malformed frames
      }
    };

    es.onerror = () => {
      this.zone.run(() => this.connected.set(false));
      this.close();
      if (this.auth.accessToken) {
        this.retryTimer = setTimeout(() => this.connect(), 5000);
      }
    };
  }

  disconnect(): void {
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    this.close();
    this.connected.set(false);
  }

  on(eventType: string, handler: Handler): () => void {
    let set = this.handlers.get(eventType);
    if (!set) {
      set = new Set();
      this.handlers.set(eventType, set);
    }
    set.add(handler);
    return () => set?.delete(handler);
  }

  private close(): void {
    if (this.es) {
      this.es.close();
      this.es = null;
    }
  }
}