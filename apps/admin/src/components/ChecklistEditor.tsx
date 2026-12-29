import { useState } from "react";
import { Checkbox, TextInput } from "./Field";
import { Icon } from "./Icon";
import { useT } from "../strings";

export interface ChecklistRoom {
  room: string;
  tasks: string[];
  /** Tasks that are switched off. */
  off?: string[];
}

/** A service's line items by room. Switched-on tasks are shown to customers and given to cleaners. */
export function ChecklistEditor({ value, onChange, canEdit }: { value: ChecklistRoom[]; onChange: (v: ChecklistRoom[]) => void; canEdit: boolean }) {
  const tr = useT();
  const [room, setRoom] = useState("");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const update = (i: number, next: Partial<ChecklistRoom>) => onChange(value.map((r, n) => (n === i ? { ...r, ...next } : r)));

  const addRoom = () => {
    const name = room.trim();
    if (!name || value.some((r) => r.room === name)) return;
    onChange([...value, { room: name, tasks: [] }]);
    setRoom("");
  };
  const addTask = (i: number, r: ChecklistRoom) => {
    const task = (drafts[r.room] ?? "").trim();
    if (!task || r.tasks.includes(task)) return;
    update(i, { tasks: [...r.tasks, task] });
    setDrafts((d) => ({ ...d, [r.room]: "" }));
  };
  // Enter adds the line instead of saving the whole service.
  const onEnter = (add: () => void) => (e: React.KeyboardEvent) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    add();
  };

  return (
    <div className="stack gap12">
      <div>
        <p className="section-title">{tr("pr.checklist")}</p>
        <p className="muted small">{tr("pr.checklistHint")}</p>
      </div>
      <div className="checklist-rooms">
        {value.map((r, i) => (
          <div key={r.room} className="checklist-room">
            <div className="row gap8">
              <strong className="grow">{r.room}</strong>
              {canEdit && (
                <button type="button" className="icon-btn" aria-label={tr("pr.removeRoom", { name: r.room })} onClick={() => onChange(value.filter((_, n) => n !== i))}>
                  <Icon name="x" size={16} />
                </button>
              )}
            </div>
            {r.tasks.map((task) => (
              <div key={task} className="row gap8">
                <span className="grow">
                  <Checkbox
                    checked={!r.off?.includes(task)}
                    disabled={!canEdit}
                    label={task}
                    onChange={(on) => update(i, { off: on ? (r.off ?? []).filter((t) => t !== task) : [...(r.off ?? []), task] })}
                  />
                </span>
                {canEdit && (
                  <button type="button" className="icon-btn" aria-label={tr("pr.removeTask", { name: task })} onClick={() => update(i, { tasks: r.tasks.filter((t) => t !== task), off: r.off?.filter((t) => t !== task) })}>
                    <Icon name="x" size={14} />
                  </button>
                )}
              </div>
            ))}
            {canEdit && (
              <div className="row gap8">
                <TextInput value={drafts[r.room] ?? ""} maxLength={120} placeholder={tr("pr.newTask")} aria-label={`${tr("pr.newTask")} · ${r.room}`} onChange={(e) => setDrafts((d) => ({ ...d, [r.room]: e.target.value }))} onKeyDown={onEnter(() => addTask(i, r))} />
                <button type="button" className="btn secondary small" onClick={() => addTask(i, r)}>
                  <Icon name="plus" size={14} />
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
      {canEdit && (
        <div className="row gap8">
          <TextInput value={room} maxLength={60} placeholder={tr("pr.newRoom")} aria-label={tr("pr.newRoom")} onChange={(e) => setRoom(e.target.value)} onKeyDown={onEnter(addRoom)} />
          <button type="button" className="btn secondary small" onClick={addRoom}>
            <Icon name="plus" size={14} />
            {tr("pr.addRoom")}
          </button>
        </div>
      )}
    </div>
  );
}
