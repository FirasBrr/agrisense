import { TestBed } from '@angular/core/testing';
import { RealtimeService } from '../realtime.service';
import { AuthService } from '../auth.service';
import { environment } from '../../../environments/environment';

class FakeEventSource {
  static instances: FakeEventSource[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((ev: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  closed = false;

  constructor(public url: string) {
    FakeEventSource.instances.push(this);
  }

  close(): void {
    this.closed = true;
  }

  emit(type: string, data: unknown): void {
    this.onmessage?.({ data: JSON.stringify({ type, data, at: new Date().toISOString() }) });
  }
}

describe('RealtimeService', () => {
  let service: RealtimeService;
  let originalES: unknown;

  beforeEach(() => {
    originalES = (globalThis as any).EventSource;
    FakeEventSource.instances = [];
    (globalThis as any).EventSource = FakeEventSource;
    TestBed.configureTestingModule({
      providers: [{ provide: AuthService, useValue: { accessToken: 'tok-1' } }],
    });
    service = TestBed.inject(RealtimeService);
  });

  afterEach(() => {
    service.disconnect();
    (globalThis as any).EventSource = originalES;
  });

  it('connect opens an EventSource with the access token', () => {
    service.connect();
    expect(FakeEventSource.instances.length).toBe(1);
    const url = FakeEventSource.instances[0].url;
    expect(url).toContain(`${environment.apiUrl}/events`);
    expect(url).toContain('token=tok-1');
  });

  it('dispatches handlers by event type', () => {
    const received: unknown[] = [];
    service.on('alert.created', (d) => received.push(d));
    service.connect();
    FakeEventSource.instances[0].emit('alert.created', { alertId: 'a1' });
    expect(received).toEqual([{ alertId: 'a1' }]);
  });

  it('ignores events without a registered handler', () => {
    service.connect();
    FakeEventSource.instances[0].emit('some.other.event', {});
    expect(true).toBe(true);
  });

  it('disconnect closes the EventSource', () => {
    service.connect();
    const es = FakeEventSource.instances[0];
    service.disconnect();
    expect(es.closed).toBe(true);
    expect(service.connected()).toBe(false);
  });
});