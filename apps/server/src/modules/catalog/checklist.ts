/** A room of a service's checklist. Tasks listed in `off` are switched off: not promised to customers, not given to cleaners. */
export interface ChecklistRoom {
  room: string;
  tasks: string[];
  off?: string[];
}

/** Only what is switched on, without empty rooms. */
export function includedChecklist(checklist: unknown): { room: string; tasks: string[] }[] {
  return ((checklist ?? []) as ChecklistRoom[])
    .map((r) => ({ room: r.room, tasks: r.tasks.filter((t) => !r.off?.includes(t)) }))
    .filter((r) => r.tasks.length);
}
