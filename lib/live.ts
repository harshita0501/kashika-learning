import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "./supabase";

export type Sig =
  | { t: "student-ready" }
  | { t: "viewer-ready"; viewer: string }
  | { t: "offer"; to: string; sdp: RTCSessionDescriptionInit }
  | { t: "answer"; to: "student"; from: string; sdp: RTCSessionDescriptionInit }
  | { t: "ice"; to: string; from: string; cand: RTCIceCandidateInit }
  | { t: "ended" };

export async function iceServers(): Promise<RTCIceServer[]> {
  try { const r = await fetch("/api/ice"); if (r.ok) return (await r.json()).iceServers as RTCIceServer[]; } catch { /* fall back */ }
  return [{ urls: "stun:stun.l.google.com:19302" }];
}

type Entry = { ch: RealtimeChannel; ready: Promise<RealtimeChannel>; handlers: Set<(s: Sig) => void>; refs: number; timer?: ReturnType<typeof setTimeout> };
const entries = new Map<string, Entry>();

/**
 * One shared private Realtime channel per test, with a use-count. React may mount / unmount a component twice quickly
 * (and viewers re-open), so the channel is only closed shortly after the last user lets go.
 */
export function acquireLive(testId: string, onSig: (s: Sig) => void) {
  let e = entries.get(testId);
  if (!e) {
    const handlers = new Set<(s: Sig) => void>();
    const ch = supabase.channel(`live:test:${testId}`, { config: { private: true, broadcast: { self: false } } });
    ch.on("broadcast", { event: "sig" }, ({ payload }) => handlers.forEach((h) => h(payload as Sig)));
    const ready = (async () => {
      const { data } = await supabase.auth.getSession();
      if (data.session) await supabase.realtime.setAuth(data.session.access_token);
      await new Promise<void>((resolve, reject) => {
        const t = setTimeout(() => reject(new Error("live channel timed out")), 12000);
        ch.subscribe((status, err) => {
          if (status === "SUBSCRIBED") { clearTimeout(t); resolve(); }
          else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") { console.warn("[live] channel", status, err?.message ?? ""); clearTimeout(t); reject(err ?? new Error(status)); }
        });
      });
      return ch;
    })();
    const entry: Entry = { ch, ready, handlers, refs: 0 };
    ready.catch(() => { if (entries.get(testId) === entry) { entries.delete(testId); void supabase.removeChannel(ch); } });
    entries.set(testId, entry);
    e = entry;
  }
  const entry = e;
  if (entry.timer) { clearTimeout(entry.timer); entry.timer = undefined; }
  entry.refs++; entry.handlers.add(onSig);
  let released = false;
  return {
    ready: entry.ready,
    send: async (s: Sig) => { const ch = await entry.ready; return ch.send({ type: "broadcast", event: "sig", payload: s }); },
    release() {
      if (released) return; released = true;
      entry.handlers.delete(onSig); entry.refs--;
      if (entry.refs <= 0) entry.timer = setTimeout(() => { if (entries.get(testId) === entry && entry.refs <= 0) { entries.delete(testId); void supabase.removeChannel(entry.ch); } }, 800);
    },
  };
}
