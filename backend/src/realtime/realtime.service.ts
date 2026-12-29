import { Injectable } from '@nestjs/common';
import { EventEmitter } from 'events';
import { Observable } from 'rxjs';
import { MessageEvent } from '@nestjs/common';

export interface RealtimeEvent {
  type: string;
  data: unknown;
  at: string;
}

@Injectable()
export class RealtimeService {
  private readonly emitter = new EventEmitter();
  private readonly channel = (organizationId: string) =>
    `org:${organizationId}`;

  constructor() {
    this.emitter.setMaxListeners(0);
  }

  emitToOrg(organizationId: string, type: string, data: unknown): void {
    const payload: RealtimeEvent = {
      type,
      data,
      at: new Date().toISOString(),
    };
    this.emitter.emit(this.channel(organizationId), payload);
  }

  streamForOrg(organizationId: string): Observable<MessageEvent> {
    return new Observable<MessageEvent>((subscriber) => {
      const listener = (payload: RealtimeEvent) => {
        subscriber.next({ data: payload } as MessageEvent);
      };
      this.emitter.on(this.channel(organizationId), listener);

      const heartbeat = setInterval(() => {
        subscriber.next({
          type: 'heartbeat',
          data: { ts: new Date().toISOString() },
        } as MessageEvent);
      }, 25_000);

      return () => {
        this.emitter.off(this.channel(organizationId), listener);
        clearInterval(heartbeat);
      };
    });
  }
}