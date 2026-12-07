"use client";
import { useCallback, useEffect, useState } from "react";
import { supabase, today, fmtTime, minutesUntil, fmtCountdown } from "@/lib/supabase";
import { useMe } from "@/lib/session";
import { SUBJECTS, subjectMeta } from "@/lib/constants";

export type Extra = { id: string; day: string; class_time: string; subject: string; note: string; status: "present" | "absent" | null };

const QUICK = ["16:00", "17:00", "18:00", "19:00"];
const dayLabel = (d: string) => (d === today() ? "Today" : new Date(d + "T00:00").toLocaleDateString("en", { weekday: "short", day: "numeric", month: "short" }));

function AddForm({ day: fixedDay, onDone }: { day?: string; onDone: () => void }) {
  const [day, setDay] = useState(fixedDay ?? today());
  const [time, setTime] = useState("17:00");
  const [subject, setSubject] = useState("English");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function save() {
    setBusy(true); setErr("");
    const { error } = await supabase.from("extra_classes").insert({ day, class_time: time, subject, note: note.trim() });
    setBusy(false);
    if (error) { setErr(error.message); return; }
    onDone();
  }
  return (
    <div className="space-y-2.5">
      {!fixedDay && <input type="date" value={day} onChange={(e) => setDay(e.target.value)} className="field" />}
      <div className="flex flex-wrap gap-1.5">
        {QUICK.map((q) => (
          <button key={q} type="button" onClick={() => setTime(q)} className={`chip ${time === q ? "bg-violet-600 text-white" : "bg-violet-50 text-violet-700"}`}>{fmtTime(q)}</button>
        ))}
      </div>
      <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="field" />
      <select value={subject} onChange={(e) => setSubject(e.target.value)} className="field">
        {SUBJECTS.map((s) => <option key={s}>{s}</option>)}
      </select>
      <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional) — e.g. English speaking practice" className="field" />
      {err && <p className="text-sm text-rose-600 font-bold">{err}</p>}
      <button onClick={save} disabled={busy || !time} className="btn btn-primary btn-big">{busy ? "Saving…" : "Add class"}</button>
    </div>
  );
}

function Row({ x, teacher, onChange }: { x: Extra; teacher: boolean; onChange: () => void }) {
  const m = subjectMeta(x.subject);
  async function mark(status: Extra["status"]) { await supabase.from("extra_classes").update({ status }).eq("id", x.id); onChange(); }
  async function remove() { if (confirm("Delete this class?")) { await supabase.from("extra_classes").delete().eq("id", x.id); onChange(); } }
  return (
    <div className={`rounded-2xl p-3 ${m.soft} flex items-center gap-3 flex-wrap`}>
      <span className="text-2xl">{m.icon}</span>
      <div className="flex-1 min-w-[8rem]">
        <div className="font-extrabold">{x.subject} · {fmtTime(x.class_time)}</div>
        <div className="text-xs text-slate-500">{dayLabel(x.day)}{x.note ? ` · ${x.note}` : ""}</div>
      </div>
      {teacher ? (
        <div className="flex gap-1.5 items-center">
          <button onClick={() => mark(x.status === "present" ? null : "present")} className={`chip ${x.status === "present" ? "bg-emerald-500 text-white" : "bg-white text-emerald-700"}`}>✅ Present</button>
          <button onClick={() => mark(x.status === "absent" ? null : "absent")} className={`chip ${x.status === "absent" ? "bg-rose-500 text-white" : "bg-white text-rose-700"}`}>❌ Absent</button>
          <button onClick={remove} className="chip bg-white text-slate-500" aria-label="Delete class">🗑</button>
        </div>
      ) : x.status && <span className={`chip ${x.status === "present" ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"}`}>{x.status === "present" ? "✅ Present" : "❌ Absent"}</span>}
    </div>
  );
}

/** Home screen: today's (and tomorrow's) extra classes, with a reminder + Join button; ma'am gets a one-tap "add evening class" prompt. */
export function ExtraClassHome({ zoom }: { zoom: string }) {
  const me = useMe();
  const [items, setItems] = useState<Extra[]>([]);
  const [adding, setAdding] = useState(false);
  const [skipped, setSkipped] = useState(false);
  const [, tick] = useState(0);
  const teacher = me.role === "teacher";

  const load = useCallback(async () => {
    const t = today();
    const next = new Date(new Date(t + "T00:00").getTime() + 86400000).toLocaleDateString("en-CA");
    const { data } = await supabase.from("extra_classes").select("*").gte("day", t).lte("day", next).order("day").order("class_time");
    setItems((data ?? []) as Extra[]);
  }, []);
  useEffect(() => {
    load();
    try { setSkipped(localStorage.getItem("noExtra:" + today()) === "1"); } catch { /* private mode */ }
    const id = setInterval(() => tick((n) => n + 1), 30000);
    return () => clearInterval(id);
  }, [load]);

  const todays = items.filter((x) => x.day === today());

  if (teacher) {
    return (
      <section className="space-y-2 fade-up">
        {items.length > 0 && (
          <div className="card p-4 space-y-2">
            <h2 className="font-display font-extrabold text-lg">🌙 Extra classes</h2>
            {items.map((x) => <Row key={x.id} x={x} teacher onChange={load} />)}
          </div>
        )}
        {todays.length === 0 && !skipped && !adding && (
          <div className="card p-4">
            <div className="font-extrabold">🌙 Is there an extra class today (evening)?</div>
            <div className="flex gap-2 mt-2">
              <button onClick={() => setAdding(true)} className="btn btn-primary flex-1">Yes — add time</button>
              <button onClick={() => { try { localStorage.setItem("noExtra:" + today(), "1"); } catch { /* ignore */ } setSkipped(true); }} className="btn btn-ghost flex-1">No class today</button>
            </div>
          </div>
        )}
        {adding && (
          <div className="card p-4"><AddForm day={today()} onDone={() => { setAdding(false); load(); }} /></div>
        )}
        {todays.length > 0 && !adding && (
          <button onClick={() => setAdding(true)} className="text-sm font-bold text-violet-600 underline">+ Add another class</button>
        )}
      </section>
    );
  }

  const upcoming = items.filter((x) => minutesUntil(x.day, x.class_time) > -90);
  if (upcoming.length === 0) return null;
  return (
    <section className="space-y-2 fade-up">
      {upcoming.map((x) => {
        const mins = minutesUntil(x.day, x.class_time);
        const soon = mins <= 30 && mins > -90;
        return (
          <div key={x.id} className={`rounded-[1.75rem] p-4 text-white shadow-xl bg-gradient-to-r ${subjectMeta(x.subject).grad} ${soon ? "pulse-ring" : ""}`}>
            <div className="flex items-center gap-3">
              <div className="size-12 rounded-2xl bg-white/25 grid place-items-center text-2xl">🌙</div>
              <div className="flex-1 min-w-0">
                <div className="font-display font-extrabold text-xl leading-tight">{x.day === today() ? "Today" : "Tomorrow"} · {x.subject} class</div>
                <div className="text-white/90 text-sm font-semibold">⏰ {fmtTime(x.class_time)}{mins > 0 ? ` · starts in ${fmtCountdown(mins)}` : mins > -90 ? " · class is on now" : ""}{x.note ? ` · ${x.note}` : ""}</div>
              </div>
            </div>
            {zoom && x.day === today() && <a href={zoom} target="_blank" rel="noreferrer" className="mt-3 block text-center rounded-2xl bg-white py-2.5 font-extrabold text-violet-700 shadow active:scale-95 transition">🎥 Join Zoom</a>}
          </div>
        );
      })}
    </section>
  );
}

/** Attendance page: this month's extra classes (+ add for any date, ma'am only). */
export function ExtraClassMonth({ from, to, onChange }: { from: string; to: string; onChange: (items: Extra[]) => void }) {
  const me = useMe();
  const teacher = me.role === "teacher";
  const [items, setItems] = useState<Extra[]>([]);
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    const { data } = await supabase.from("extra_classes").select("*").gte("day", from).lte("day", to).order("day").order("class_time");
    const list = (data ?? []) as Extra[];
    setItems(list); onChange(list);
  }, [from, to, onChange]);
  useEffect(() => { load(); }, [load]);

  if (!teacher && items.length === 0) return null;
  return (
    <div className="card p-4 space-y-2 fade-up">
      <div className="flex items-center justify-between">
        <h2 className="font-display font-extrabold text-lg">🌙 Extra classes this month</h2>
        {teacher && !adding && <button onClick={() => setAdding(true)} className="chip bg-violet-100 text-violet-700">+ Add</button>}
      </div>
      {adding && <AddForm onDone={() => { setAdding(false); load(); }} />}
      {items.length === 0 && !adding && <p className="text-sm text-slate-500">No extra classes this month.</p>}
      {items.map((x) => <Row key={x.id} x={x} teacher={teacher} onChange={load} />)}
    </div>
  );
}
