import { NextResponse } from "next/server";
import { serverClient } from "@/lib/supabase-server";

/**
 * ICE servers for live video. STUN is free and enough for many networks. For the rest, add a TURN relay in Vercel:
 * TURN_URLS (comma separated, e.g. turn:global.relay.metered.ca:80,turns:global.relay.metered.ca:443?transport=tcp), TURN_USERNAME, TURN_CREDENTIAL.
 */
export async function GET() {
  const supabase = await serverClient();
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) return NextResponse.json({ error: "Please log in." }, { status: 401 });
  const iceServers: { urls: string | string[]; username?: string; credential?: string }[] = [
    { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] },
  ];
  if (process.env.TURN_URLS && process.env.TURN_USERNAME && process.env.TURN_CREDENTIAL) {
    iceServers.push({ urls: process.env.TURN_URLS.split(",").map((s) => s.trim()).filter(Boolean), username: process.env.TURN_USERNAME, credential: process.env.TURN_CREDENTIAL });
  }
  return NextResponse.json({ iceServers, relay: iceServers.length > 1 });
}
