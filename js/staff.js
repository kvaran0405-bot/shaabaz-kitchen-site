/* Shaabaz Kitchen staff event board.
   The real rules and both passcodes live on the private helper server (netlify/functions/events.mjs).
   If that server isn't reachable (e.g. on GitHub Pages), the page runs a practice copy saved on this device only. */
(function () {
  "use strict";
  var $ = function (s) { return document.querySelector(s); };
  var ss = { get: function (k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { sessionStorage.setItem(k, v); } catch (e) {} },
    del: function (k) { try { sessionStorage.removeItem(k); } catch (e) {} } };
  var me = { name: ss.get("sk-staff-name") || "", code: ss.get("sk-staff-code") || "" };
  var practice = false, events = [], filter = "open";

  /* ---------- practice copy of the server rules (device only, practice codes) ---------- */
  var DEFAULT = ["Menu and headcount confirmed with customer", "Ingredients ready", "Food cooked", "Taste and quality check", "Packed and labelled",
    "Equipment and serving items loaded", "Delivered or collected", "Set-up done at venue", "Payment received"];
  var local = function (b) {
    var load = function () { try { return JSON.parse(localStorage.getItem("sk-practice-events") || "[]"); } catch (e) { return []; } };
    var all = load(), save = function () { try { localStorage.setItem("sk-practice-events", JSON.stringify(all)); } catch (e) {} };
    var fail = function (m) { throw new Error(m); }, t = new Date().toISOString(), who = b.name || "Staff";
    if (b.staffCode !== "111111" && b.staffCode !== "000000") fail("Wrong staff code.");
    var ev = b.id && all.filter(function (e) { return e.id === b.id; })[0];
    var missing = function () { return ev.checklist.filter(function (c) { return !c.done; }).map(function (c) { return c.label; }); };
    var boss = function () { if (b.bossCode !== "000000") fail("Wrong boss code."); };
    var openOnly = function () { if (ev.status !== "open") fail("This event is already completed."); };
    switch (b.action) {
      case "list": return { events: all.sort(function (a, c) { return (a.date || "").localeCompare(c.date || ""); }) };
      case "create":
        ev = { id: String(Date.now()), name: b.event.name, date: b.event.date, venue: b.event.venue, pax: b.event.pax, notes: b.event.notes,
          checklist: DEFAULT.map(function (l) { return { label: l, done: false }; }), status: "open", log: [{ at: t, by: who, what: "Created" }] };
        all.push(ev); break;
      case "tick": openOnly(); var it = ev.checklist[b.index]; it.done = b.done; it.by = who; it.at = t;
        ev.log.push({ at: t, by: who, what: (b.done ? "Ticked: " : "Unticked: ") + it.label }); break;
      case "addItem": openOnly(); ev.checklist.push({ label: b.label, done: false }); ev.log.push({ at: t, by: who, what: "Added item: " + b.label }); break;
      case "complete": openOnly(); if (missing().length) fail("Not everything is ticked yet: " + missing().join(", "));
        ev.status = "completed"; ev.completedBy = who; ev.completedAt = t; ev.log.push({ at: t, by: who, what: "Completed" }); break;
      case "override": boss(); openOnly(); var m = missing();
        ev.status = "overridden"; ev.completedBy = who; ev.completedAt = t; ev.override = { by: who, at: t, missing: m, reason: b.reason || "" };
        ev.log.push({ at: t, by: who, what: "Boss override. Missing: " + (m.join(", ") || "nothing") + (b.reason ? ". Reason: " + b.reason : "") }); break;
      case "reopen": boss(); ev.status = "open"; ev.log.push({ at: t, by: who, what: "Reopened by boss" }); break;
      case "delete": boss(); all = all.filter(function (e) { return e.id !== b.id; }); save(); return { deleted: b.id };
    }
    save(); return { event: ev };
  };

  /* ---------- talk to the helper server ---------- */
  var call = function (body) {
    body.staffCode = me.code; body.name = me.name;
    if (practice) return new Promise(function (ok) { ok(local(body)); });
    return fetch("/api/events", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })
      .then(function (r) {
        var json = (r.headers.get("content-type") || "").indexOf("application/json") > -1;
        if (!json) { practice = true; $("#practice").hidden = false; return local(body); } // no helper server here
        return r.json().then(function (d) { if (!r.ok) throw new Error(d.error || "Something went wrong."); return d; });
      }, function () { practice = true; $("#practice").hidden = false; return local(body); });
  };

  /* ---------- drawing ---------- */
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var when = function (iso) { if (!iso) return ""; var d = new Date(iso); return d.toLocaleDateString("en-SG", { day: "numeric", month: "short" }) + " " + d.toLocaleTimeString("en-SG", { hour: "numeric", minute: "2-digit" }); };
  var day = function (s) { if (!s) return "No date"; var d = new Date(s + "T00:00"); return isNaN(d) ? s : d.toLocaleDateString("en-SG", { weekday: "short", day: "numeric", month: "short", year: "numeric" }); };

  var draw = function () {
    var list = events.filter(function (e) { return filter === "open" ? e.status === "open" : e.status !== "open"; });
    if (filter === "done") list.reverse();
    $("#events").innerHTML = list.length ? list.map(function (e) {
      var done = e.checklist.filter(function (c) { return c.done; }).length, total = e.checklist.length, open = e.status === "open";
      var missing = total - done;
      var badge = open ? '<span class="badge open">' + done + " of " + total + "</span>"
        : e.status === "overridden" ? '<span class="badge overridden">Boss override</span>' : '<span class="badge completed">Completed</span>';
      var items = e.checklist.map(function (c, i) {
        return '<li class="' + (!c.done && !open ? "miss" : "") + '"><label><input type="checkbox" data-tick="' + i + '"' + (c.done ? " checked" : "") + (open ? "" : " disabled") + ">"
          + "<span>" + esc(c.label) + "</span>" + (c.done && c.by ? '<span class="by">' + esc(c.by) + " · " + when(c.at) + "</span>" : "") + "</label></li>";
      }).join("");
      var actions = open
        ? '<div class="add"><input data-new-item placeholder="Add a checklist item" maxlength="120" aria-label="New checklist item"><button class="btn ghost" type="button" data-act="addItem">Add</button></div>'
          + '<div class="actions"><button class="btn" type="button" data-act="complete"' + (missing ? " disabled" : "") + ">Complete event</button>"
          + (missing ? '<span class="hint">' + missing + " item" + (missing > 1 ? "s" : "") + ' not ticked yet</span><button class="btn boss" type="button" data-act="override">Boss override</button>' : "")
          + "</div>"
        : '<div class="actions"><span class="meta">' + (e.status === "overridden" ? "Overridden" : "Completed") + " by " + esc(e.completedBy) + " · " + when(e.completedAt) + "</span>"
          + '<button class="btn ghost" type="button" data-act="reopen">Reopen (boss)</button><button class="btn ghost" type="button" data-act="delete">Delete (boss)</button></div>';
      var over = e.override ? '<div class="over"><b>Completed by boss override.</b> Missing at the time: ' + (e.override.missing.length ? esc(e.override.missing.join(", ")) : "nothing")
        + (e.override.reason ? "<br>Reason: " + esc(e.override.reason) : "") + "</div>" : "";
      var log = '<details><summary>History (' + e.log.length + ")</summary><ul>" + e.log.slice().reverse().map(function (l) {
        return "<li>" + when(l.at) + " · " + esc(l.by) + ": " + esc(l.what) + "</li>"; }).join("") + "</ul></details>";
      return '<article class="ev" data-id="' + esc(e.id) + '"><div class="ev-top"><h3>' + esc(e.name) + "</h3>" + badge + "</div>"
        + '<p class="meta">' + day(e.date) + (e.venue ? " · " + esc(e.venue) : "") + (e.pax ? " · " + esc(e.pax) + " guests" : "") + "</p>"
        + (e.notes ? '<p class="meta">' + esc(e.notes) + "</p>" : "")
        + '<div class="bar"><i style="width:' + (total ? Math.round(done / total * 100) : 0) + '%"></i></div>'
        + '<ul class="list">' + items + "</ul>" + over + actions + log + "</article>";
    }).join("") : '<p class="empty">' + (filter === "open" ? "No events to do. Tap “+ New event” to add one." : "No completed events yet.") + "</p>";
  };

  var put = function (ev) { var i = events.findIndex(function (e) { return e.id === ev.id; }); if (i > -1) events[i] = ev; else events.push(ev); draw(); };
  var oops = function (e) { $("#b-err").textContent = e.message; setTimeout(function () { $("#b-err").textContent = ""; }, 6000); };
  var refresh = function () { return call({ action: "list" }).then(function (d) { events = d.events; draw(); }); };

  /* ---------- open the board ---------- */
  var enter = function () {
    $("#gate").hidden = true; $("#board").hidden = false; $("#who").hidden = false; $("#who-name").textContent = me.name;
  };
  $("#g-name").value = me.name;
  $("#gate").addEventListener("submit", function (e) {
    e.preventDefault();
    me = { name: $("#g-name").value.trim(), code: $("#g-code").value.trim() };
    $("#g-err").textContent = "";
    refresh().then(function () { ss.set("sk-staff-name", me.name); ss.set("sk-staff-code", me.code); enter(); }, function (er) { $("#g-err").textContent = er.message; });
  });
  if (me.code) refresh().then(enter, function () { ss.del("sk-staff-code"); });
  $("#logout").addEventListener("click", function () { ss.del("sk-staff-code"); location.reload(); });

  var $$tabs = document.querySelectorAll(".tabs button");
  Array.prototype.forEach.call($$tabs, function (b) {
    b.addEventListener("click", function () {
      filter = b.dataset.f; Array.prototype.forEach.call($$tabs, function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); }); draw();
    });
  });
  $("#new-btn").addEventListener("click", function () { $("#new").hidden = false; $("#new").elements.name.focus(); });
  $("#new-cancel").addEventListener("click", function () { $("#new").hidden = true; $("#new").reset(); });
  $("#new").addEventListener("submit", function (e) {
    e.preventDefault(); var f = e.target, el = f.elements;
    call({ action: "create", event: { name: el.name.value, date: el.date.value, venue: el.venue.value, pax: el.pax.value, notes: el.notes.value } })
      .then(function (d) { f.reset(); f.hidden = true; filter = "open"; put(d.event); }, oops);
  });

  /* ---------- ticking and buttons ---------- */
  $("#events").addEventListener("change", function (e) {
    var t = e.target; if (!t.dataset.tick) return;
    var id = t.closest(".ev").dataset.id;
    call({ action: "tick", id: id, index: +t.dataset.tick, done: t.checked }).then(function (d) { put(d.event); }, function (er) { t.checked = !t.checked; oops(er); });
  });
  var dlg = $("#boss"), pending = null;
  var askBoss = function (act, ev) {
    pending = { act: act, id: ev.id };
    var missing = ev.checklist.filter(function (c) { return !c.done; }).map(function (c) { return c.label; });
    $("#boss-title").textContent = { override: "Boss override", reopen: "Reopen event", "delete": "Delete event" }[act];
    $("#boss-text").textContent = act === "override" ? "Complete “" + ev.name + "” even though these are not ticked: " + missing.join(", ") + ". This will be recorded."
      : act === "reopen" ? "Move “" + ev.name + "” back to To do." : "Delete “" + ev.name + "” for good. This can't be undone.";
    $("#boss-reason-wrap").hidden = act !== "override";
    $("#boss-code").value = ""; $("#boss-reason").value = ""; $("#boss-err").textContent = "";
    dlg.showModal(); $("#boss-code").focus();
  };
  $("#boss-cancel").addEventListener("click", function () { dlg.close(); });
  $("#boss-form").addEventListener("submit", function (e) {
    e.preventDefault(); if (!pending) return;
    $("#boss-go").disabled = true;
    call({ action: pending.act, id: pending.id, bossCode: $("#boss-code").value, reason: $("#boss-reason").value })
      .then(function (d) {
        dlg.close();
        if (d.deleted) { events = events.filter(function (x) { return x.id !== d.deleted; }); draw(); } else put(d.event);
      }, function (er) { $("#boss-err").textContent = er.message; $("#boss-code").value = ""; })
      .then(function () { $("#boss-go").disabled = false; });
  });
  $("#events").addEventListener("click", function (e) {
    var b = e.target.closest("[data-act]"); if (!b) return;
    var card = b.closest(".ev"), ev = events.filter(function (x) { return x.id === card.dataset.id; })[0], act = b.dataset.act;
    if (act === "addItem") {
      var inp = card.querySelector("[data-new-item]"), label = inp.value.trim(); if (!label) return;
      call({ action: "addItem", id: ev.id, label: label }).then(function (d) { put(d.event); }, oops);
    } else if (act === "complete") call({ action: "complete", id: ev.id }).then(function (d) { put(d.event); }, oops);
    else askBoss(act, ev);
  });
})();
