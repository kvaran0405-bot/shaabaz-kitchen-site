// Private helper server for the staff event board: https://<site>/api/events
import { getStore } from "@netlify/blobs";
import { handle } from "../lib/board.mjs";

export default async (req) => {
  const json = (data, status = 200) => new Response(JSON.stringify(data), {
    status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);
  let body;
  try { body = await req.json(); } catch { return json({ error: "Bad request." }, 400); }
  const blobs = getStore({ name: "event-board", consistency: "strong" });
  const store = {
    get: (k) => blobs.get(k, { type: "json" }),
    set: (k, v) => blobs.setJSON(k, v),
    del: (k) => blobs.delete(k),
    list: async (prefix) => (await blobs.list({ prefix })).blobs.map((b) => b.key),
  };
  try {
    return json(await handle(body, store, { STAFF_CODE: process.env.STAFF_CODE, BOSS_CODE: process.env.BOSS_CODE }));
  } catch (e) {
    return json({ error: e.status ? e.message : "Something went wrong." }, e.status || 500);
  }
};

export const config = { path: "/api/events" };
