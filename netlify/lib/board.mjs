// Staff event board rules. Runs on the private helper server (Netlify Function), never in the browser.
// The two passcodes live only in Netlify's environment settings: STAFF_CODE and BOSS_CODE.
import { createHash, timingSafeEqual, randomUUID } from "node:crypto";

export const DEFAULT_CHECKLIST = [
  "Menu and headcount confirmed with customer",
  "Ingredients ready",
  "Food cooked",
  "Taste and quality check",
  "Packed and labelled",
  "Equipment and serving items loaded",
  "Delivered or collected",
  "Set-up done at venue",
  "Payment received",
];

const MAX_BOSS_TRIES = 5, LOCK_MINUTES = 15;

const same = (a, b) => {
  const h = (s) => createHash("sha256").update(String(s ?? "")).digest();
  return timingSafeEqual(h(a), h(b));
};
const clean = (s, n = 200) => String(s ?? "").trim().slice(0, n);
const now = () => new Date().toISOString();

class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }

// store: { get(key) -> object|null, set(key, object), del(key), list(prefix) -> [keys] }
export async function handle(body, store, env) {
  if (!env.STAFF_CODE || !env.BOSS_CODE) throw new HttpError(500, "The board is not set up yet: add STAFF_CODE and BOSS_CODE in Netlify.");
  if (!same(body.staffCode, env.STAFF_CODE) && !same(body.staffCode, env.BOSS_CODE)) throw new HttpError(401, "Wrong staff code.");
  const who = clean(body.name, 40) || "Staff";

  const load = async (id) => {
    const ev = await store.get("ev/" + clean(id, 60));
    if (!ev) throw new HttpError(404, "Event not found.");
    return ev;
  };
  const save = async (ev) => { ev.updatedAt = now(); await store.set("ev/" + ev.id, ev); return ev; };
  const missingOf = (ev) => ev.checklist.filter((c) => !c.done).map((c) => c.label);

  const checkBoss = async () => {
    const lock = (await store.get("boss-lock")) || { fails: 0, until: 0 };
    if (lock.until > Date.now()) throw new HttpError(429, `Too many wrong boss codes. Try again in ${Math.ceil((lock.until - Date.now()) / 60000)} min.`);
    if (!/^\d{6}$/.test(String(body.bossCode ?? "")) || !same(body.bossCode, env.BOSS_CODE)) {
      lock.fails += 1;
      if (lock.fails >= MAX_BOSS_TRIES) { lock.fails = 0; lock.until = Date.now() + LOCK_MINUTES * 60000; }
      await store.set("boss-lock", lock);
      throw new HttpError(403, "Wrong boss code.");
    }
    if (lock.fails) await store.set("boss-lock", { fails: 0, until: 0 });
  };

  switch (body.action) {
    case "list": {
      const keys = await store.list("ev/");
      const evs = (await Promise.all(keys.map((k) => store.get(k)))).filter(Boolean);
      evs.sort((a, b) => (a.date || "").localeCompare(b.date || ""));
      return { events: evs };
    }
    case "create": {
      const e = body.event || {};
      const name = clean(e.name, 120);
      if (!name) throw new HttpError(400, "Give the event a name.");
      const labels = (Array.isArray(e.checklist) && e.checklist.length ? e.checklist : DEFAULT_CHECKLIST).map((l) => clean(l, 120)).filter(Boolean).slice(0, 40);
      const ev = { id: randomUUID(), name, date: clean(e.date, 10), venue: clean(e.venue, 160), pax: clean(e.pax, 10), notes: clean(e.notes, 1000),
        checklist: labels.map((label) => ({ label, done: false })), status: "open", createdBy: who, createdAt: now(), log: [{ at: now(), by: who, what: "Created" }] };
      return { event: await save(ev) };
    }
    case "tick": {
      const ev = await load(body.id);
      if (ev.status !== "open") throw new HttpError(409, "This event is already completed.");
      const item = ev.checklist[Number(body.index)];
      if (!item) throw new HttpError(400, "No such checklist item.");
      item.done = !!body.done; item.by = who; item.at = now();
      ev.log.push({ at: now(), by: who, what: `${item.done ? "Ticked" : "Unticked"}: ${item.label}` });
      return { event: await save(ev) };
    }
    case "addItem": {
      const ev = await load(body.id);
      if (ev.status !== "open") throw new HttpError(409, "This event is already completed.");
      const label = clean(body.label, 120);
      if (!label || ev.checklist.length >= 40) throw new HttpError(400, "Can't add that item.");
      ev.checklist.push({ label, done: false });
      ev.log.push({ at: now(), by: who, what: `Added item: ${label}` });
      return { event: await save(ev) };
    }
    case "complete": { // normal staff: only when everything is ticked
      const ev = await load(body.id);
      if (ev.status !== "open") throw new HttpError(409, "This event is already completed.");
      const missing = missingOf(ev);
      if (missing.length) throw new HttpError(409, "Not everything is ticked yet: " + missing.join(", "));
      Object.assign(ev, { status: "completed", completedBy: who, completedAt: now() });
      ev.log.push({ at: now(), by: who, what: "Completed" });
      return { event: await save(ev) };
    }
    case "override": { // boss only: complete even with missing items, and keep a record of what was missing
      await checkBoss();
      const ev = await load(body.id);
      if (ev.status !== "open") throw new HttpError(409, "This event is already completed.");
      const missing = missingOf(ev), reason = clean(body.reason, 300);
      Object.assign(ev, { status: "overridden", completedBy: who, completedAt: now(), override: { by: who, at: now(), missing, reason } });
      ev.log.push({ at: now(), by: who, what: `Boss override. Missing: ${missing.join(", ") || "nothing"}${reason ? ". Reason: " + reason : ""}` });
      return { event: await save(ev) };
    }
    case "reopen": { // boss only
      await checkBoss();
      const ev = await load(body.id);
      Object.assign(ev, { status: "open", completedBy: null, completedAt: null });
      ev.log.push({ at: now(), by: who, what: "Reopened by boss" });
      return { event: await save(ev) };
    }
    case "delete": { // boss only
      await checkBoss();
      const ev = await load(body.id);
      await store.del("ev/" + ev.id);
      return { deleted: ev.id };
    }
    default:
      throw new HttpError(400, "Unknown action.");
  }
}

export { HttpError };
