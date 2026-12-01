/**
 * Real-time events to connected apps. Rooms:
 *   user:<id>     one person (all their devices)
 *   booking:<id>  customer + assigned partners of a booking (+ admins watching)
 *   admin         all signed-in admins (live ops board, alerts)
 * The Socket.IO server subscribes; tests use a recorder.
 */
export interface EventBus {
  emit(room: string, event: string, payload: unknown): void;
}

export class RecordingBus implements EventBus {
  readonly events: { room: string; event: string; payload: unknown }[] = [];
  emit(room: string, event: string, payload: unknown) {
    this.events.push({ room, event, payload });
  }
  of(event: string) {
    return this.events.filter((e) => e.event === event);
  }
}

export class FanoutBus implements EventBus {
  private listeners: ((room: string, event: string, payload: unknown) => void)[] = [];
  subscribe(fn: (room: string, event: string, payload: unknown) => void) {
    this.listeners.push(fn);
  }
  emit(room: string, event: string, payload: unknown) {
    for (const l of this.listeners) {
      try {
        l(room, event, payload);
      } catch {
        /* a broken listener must not break the request */
      }
    }
  }
}
