// Envoi des notifications push (paquet du lundi, cadeaux, échanges).
import { createClient } from "jsr:@supabase/supabase-js@2";
import * as webpush from "jsr:@negrel/webpush@0.5.0";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;

function serviceKey(): string {
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  const raw = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      const first = Array.isArray(parsed) ? parsed[0] : Object.values(parsed)[0];
      if (typeof first === "string") return first;
    } catch { /* ignore */ }
  }
  throw new Error("clé serveur introuvable");
}

const db = createClient(SUPABASE_URL, serviceKey(), { auth: { persistSession: false } });

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-push-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { ...cors, "Content-Type": "application/json" } });
}

async function getSecret(key: string): Promise<string | null> {
  const { data } = await db.from("server_secrets").select("value").eq("key", key).maybeSingle();
  return data?.value ?? null;
}

let keys: CryptoKeyPair | null = null;
let appServer: webpush.ApplicationServer | null = null;

async function vapidKeys(): Promise<CryptoKeyPair> {
  if (keys) return keys;
  let raw = await getSecret("vapid_keys");
  if (!raw) {
    const fresh = await webpush.generateVapidKeys({ extractable: true });
    const exported = await webpush.exportVapidKeys(fresh);
    const { error } = await db.from("server_secrets").insert({ key: "vapid_keys", value: JSON.stringify(exported) });
    if (!error) {
      keys = fresh;
      return keys;
    }
    raw = await getSecret("vapid_keys");
  }
  keys = await webpush.importVapidKeys(JSON.parse(raw!), { extractable: false });
  return keys;
}

async function server(): Promise<webpush.ApplicationServer> {
  if (appServer) return appServer;
  appServer = await webpush.ApplicationServer.new({
    contactInformation: "mailto:solal.marzouk@gmail.com",
    vapidKeys: await vapidKeys(),
  });
  return appServer;
}

async function sendTo(player: string, payload: Record<string, unknown>) {
  const { data: subs } = await db.from("push_subscriptions").select("*").eq("player", player);
  const app = await server();
  let sent = 0;
  for (const s of subs ?? []) {
    try {
      await app.subscribe({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } })
        .pushTextMessage(JSON.stringify(payload), { urgency: webpush.Urgency.High, ttl: 86400 });
      sent++;
    } catch (e) {
      const status = (e as { response?: Response }).response?.status;
      if (status === 404 || status === 410) {
        await db.from("push_subscriptions").delete().eq("endpoint", s.endpoint);
      } else {
        console.error("push", status, String(e));
      }
    }
  }
  return sent;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const body = await req.json().catch(() => ({}));

    // 1) Appel depuis la base de données : un nouvel événement à notifier.
    const secret = req.headers.get("x-push-secret");
    if (secret) {
      if (secret !== (await getSecret("push_secret"))) return json({ error: "refusé" }, 401);
      const { data: ev } = await db.from("events").select("*").eq("id", body.event_id).maybeSingle();
      if (!ev) return json({ sent: 0 });
      const sent = await sendTo(ev.player, { title: ev.title, body: ev.body ?? "", kind: ev.kind, tag: ev.kind + "-" + ev.id });
      return json({ sent });
    }

    // 2) Clé publique pour abonner un téléphone.
    if (body.action === "vapid") {
      return json({ key: await webpush.exportApplicationServerKey(await vapidKeys()) });
    }

    // 3) Notification de test envoyée à soi-même.
    if (body.action === "test") {
      const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
      const { data } = await db.auth.getUser(token);
      if (!data?.user) return json({ error: "non connecté" }, 401);
      const sent = await sendTo(data.user.id, { title: "Ça marche !", body: "Les notifications sont activées.", kind: "test", tag: "test" });
      return json({ sent });
    }

    return json({ error: "action inconnue" }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: String(e) }, 500);
  }
});
