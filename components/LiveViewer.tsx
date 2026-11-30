"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { acquireLive, iceServers, type Sig } from "@/lib/live";
import { useMe } from "@/lib/session";

type Status = "connecting" | "waiting" | "live" | "ended" | "failed";

/** Ma'am's / parent's side: watch Kashika's camera live while she takes the test. */
export default function LiveViewer({ testId, title, onClose }: { testId: string; title: string; onClose: () => void }) {
  const me = useMe();
  const video = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState<Status>("connecting");
  const [mounted, setMounted] = useState(false);
  const [tries, setTries] = useState(0);
  useEffect(() => setMounted(true), []);

  useEffect(() => {
    let closed = false;
    let pc: RTCPeerConnection | null = null;
    let relayHint: ReturnType<typeof setTimeout> | null = null;

    const onSig = async (s: Sig) => {
      if (closed) return;
      if (s.t === "student-ready") { void live.send({ t: "viewer-ready", viewer: me.id }); setStatus("waiting"); }
      else if (s.t === "offer" && s.to === me.id) {
        pc?.close();
        const conn = new RTCPeerConnection({ iceServers: await iceServers() });
        pc = conn;
        conn.ontrack = (e) => { if (video.current) { video.current.srcObject = e.streams[0]; void video.current.play().catch(() => {}); } };
        conn.onicecandidate = (e) => { if (e.candidate) void live.send({ t: "ice", to: "student", from: me.id, cand: e.candidate.toJSON() }); };
        conn.onconnectionstatechange = () => {
          if (conn.connectionState === "connected") { setStatus("live"); if (relayHint) clearTimeout(relayHint); }
          else if (conn.connectionState === "failed") setStatus("failed");
        };
        await conn.setRemoteDescription(s.sdp);
        const answer = await conn.createAnswer();
        await conn.setLocalDescription(answer);
        void live.send({ t: "answer", to: "student", from: me.id, sdp: conn.localDescription! });
        relayHint = setTimeout(() => { if (conn.connectionState !== "connected") setStatus("failed"); }, 20000);
      } else if (s.t === "ice" && s.to === me.id) { await pc?.addIceCandidate(s.cand).catch(() => {}); }
      else if (s.t === "ended") { setStatus("ended"); pc?.close(); }
    };

    setStatus("connecting");
    const live = acquireLive(testId, (s) => { void onSig(s); });
    live.ready.then(() => {
      if (closed) return;
      setStatus("waiting");
      void live.send({ t: "viewer-ready", viewer: me.id });     // if Kashika is already live she answers with an offer
    }).catch(() => setStatus("failed"));

    return () => { closed = true; if (relayHint) clearTimeout(relayHint); pc?.close(); live.release(); };
  }, [testId, me.id, tries]);

  if (!mounted) return null;
  const msg: Record<Status, string> = {
    connecting: "Connecting…", waiting: "Waiting for Kashika to start the test…", live: "", ended: "Kashika finished the test (camera stopped).",
    failed: "Could not connect the live video. This can happen on some home networks (a relay server is needed) or if Kashika's camera is off.",
  };
  return createPortal(
    <div className="fixed inset-0 z-[75] bg-black/90 flex flex-col">
      <div className="flex items-center gap-2 p-3 text-white">
        <div className="flex-1 min-w-0"><div className="text-xs font-extrabold text-rose-300">🔴 LIVE · Kashika</div><div className="font-display font-extrabold truncate">{title}</div></div>
        <button onClick={() => setTries((x) => x + 1)} className="rounded-xl bg-white/15 px-3 py-2 text-sm font-bold">↻ Reconnect</button>
        <button onClick={onClose} className="rounded-xl bg-white/15 px-3 py-2 text-sm font-bold">✕ Close</button>
      </div>
      <div className="relative flex-1 min-h-0 grid place-items-center p-2">
        <video ref={video} autoPlay playsInline muted className={`max-h-full max-w-full rounded-2xl bg-black [transform:scaleX(-1)] ${status === "live" ? "" : "hidden"}`} />
        {status !== "live" && (
          <div className="text-center text-white max-w-xs space-y-2">
            <div className={`text-6xl ${status === "failed" || status === "ended" ? "" : "float"}`}>{status === "failed" ? "⚠️" : status === "ended" ? "✅" : "📹"}</div>
            <p className="font-bold">{msg[status]}</p>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
