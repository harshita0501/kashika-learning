"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { acquireLive, iceServers, type Sig } from "@/lib/live";
import { supabase } from "@/lib/supabase";

/**
 * Kashika's side: shows a small "camera on" picture-in-picture and sends the camera live to whoever is watching
 * (ma'am / parent) over WebRTC. Video only, no sound.
 */
export default function LiveCameraSender({ testId, stream }: { testId: string; stream: MediaStream }) {
  const preview = useRef<HTMLVideoElement>(null);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  useEffect(() => { if (preview.current) preview.current.srcObject = stream; }, [stream, mounted]);

  useEffect(() => {
    let closed = false;
    const peers = new Map<string, RTCPeerConnection>();
    const track = stream.getVideoTracks()[0];
    const onEnded = () => { supabase.from("exam_events").insert({ ref_kind: "test", ref_id: testId, event: "camera_stopped" }).then(() => {}, () => {}); };
    track?.addEventListener("ended", onEnded);

    const onSig = async (s: Sig) => {
      if (closed) return;
      if (s.t === "viewer-ready") await connect(s.viewer);
      else if (s.t === "answer") { const pc = peers.get(s.from); if (pc && !pc.currentRemoteDescription) await pc.setRemoteDescription(s.sdp); }
      else if (s.t === "ice" && s.to === "student") { const pc = peers.get(s.from); if (pc) await pc.addIceCandidate(s.cand).catch(() => {}); }
    };
    const live = acquireLive(testId, (s) => { void onSig(s); });

    async function connect(viewer: string) {
      peers.get(viewer)?.close();
      const pc = new RTCPeerConnection({ iceServers: await iceServers() });
      peers.set(viewer, pc);
      stream.getVideoTracks().forEach((t) => pc.addTrack(t, stream));
      pc.onicecandidate = (e) => { if (e.candidate) void live.send({ t: "ice", to: viewer, from: "student", cand: e.candidate.toJSON() }); };
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      void live.send({ t: "offer", to: viewer, sdp: pc.localDescription! });
    }

    // live video is best-effort; the test itself carries on even if this fails
    live.ready.then(() => { if (!closed) void live.send({ t: "student-ready" }); }).catch(() => {});   // viewers already waiting answer with "viewer-ready"

    return () => {
      closed = true;
      track?.removeEventListener("ended", onEnded);
      void live.send({ t: "ended" }).catch(() => {});
      peers.forEach((p) => p.close());
      live.release();
    };
  }, [testId, stream]);

  if (!mounted) return null;
  return createPortal(
    <div className="fixed right-3 top-16 z-[96] w-24 sm:w-32 rounded-2xl overflow-hidden border-2 border-rose-400 shadow-xl bg-black">
      <video ref={preview} autoPlay playsInline muted className="w-full aspect-[3/4] object-cover [transform:scaleX(-1)]" />
      <div className="absolute bottom-0 inset-x-0 bg-rose-600/90 text-white text-[10px] font-extrabold text-center py-0.5">🔴 Camera on</div>
    </div>,
    document.body,
  );
}
