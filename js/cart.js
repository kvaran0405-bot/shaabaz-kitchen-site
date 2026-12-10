/* Shaabaz Kitchen: simple order cart + search.
   No server, no payments: the cart lives in the customer's browser (localStorage)
   and the finished order is sent to us on WhatsApp (or by email). */
(function () {
  "use strict";
  var WA = "6581832445", EMAIL = "catering@shaabaz.com", DELIVERY = 50, BENTO_MIN = 30, GST = 0.09, LEAD_DAYS = 2;
  // Paste the Google Sheet web-app link here to keep a copy of every order and enquiry (see tools/customer-sheet.gs)
  var SHEET_URL = "https://script.google.com/macros/s/AKfycbyyPkk5q2oJczxES5fohMC0evUjxeL0EbokhXKmAmQEHA0tC5BfD1lCcvTdDq9qHuFA/exec";
  var KEY = "sk-cart-v1";
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var slug = function (s) { return String(s).toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""); };
  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var money = function (n) { return "$" + (Math.round(n * 100) / 100).toFixed(2).replace(/\.00$/, ""); };
  var onMenus = !!$(".menu-panel");
  var iso = function (d) { var x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 10); };
  var earliest = function () { var d = new Date(); d.setDate(d.getDate() + LEAD_DAYS); return iso(d); };
  var niceDate = function (v) {
    if (!v) return "";
    var d = new Date(v + "T00:00:00");
    return isNaN(d) ? v : d.toLocaleDateString("en-SG", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  };
  var tooSoon = function (v) { return v && v < earliest(); };
  // Every date box on the site: no dates earlier than 2 days from today
  $$('input[type="date"]').forEach(function (el) { el.min = earliest(); });
  var sendSheet = function (data) {
    if (!SHEET_URL) return;
    try { fetch(SHEET_URL, { method: "POST", mode: "no-cors", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(data) }); } catch (e) {}
  };

  /* ---------- Saved cart ---------- */
  var state;
  try { state = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { state = {}; }
  state.items = state.items || [];
  state.form = state.form || { get: "delivery" };
  var save = function () { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} };
  var find = function (id) { for (var i = 0; i < state.items.length; i++) if (state.items[i].id === id) return state.items[i]; return null; };

  var CAT_LABEL = { buffet: "Buffet", bento: "Bento", festive: "Festive", "live-station": "Live Station", dish: "Buffet dish" };
  var isBento = function (it) { return it.cat === "bento" && !/charity/.test(it.id); };
  var bentoCount = function () { return state.items.reduce(function (n, it) { return n + (isBento(it) ? it.qty : 0); }, 0); };
  var needsGuests = function () { return state.items.some(function (it) { return it.price == null; }); };
  var count = function () { return state.items.length; };

  /* ---------- Read the menu items from a menus page (live page or fetched copy) ---------- */
  var readMenu = function (doc) {
    var out = [];
    $$(".menu-panel .pkg", doc).forEach(function (card) {
      var h = $("h3", card), pr = $(".price", card), panel = card.closest(".menu-panel");
      if (!h || !panel) return;
      var name = h.textContent.trim(), cat = panel.id, ptxt = pr ? pr.firstChild && pr.firstChild.textContent || pr.textContent : "";
      var num = parseFloat(String(ptxt).replace(/[^0-9.]/g, ""));
      var unit = pr && $("small", pr) ? $("small", pr).textContent.replace("/", "").trim() : "";
      var desc = $$("li", card).map(function (li) { return li.textContent.trim(); }).join(", ");
      out.push({ id: cat + "-" + slug(name), name: name, cat: cat, price: isNaN(num) ? null : num, unit: unit || "set", kind: "pkg", desc: desc, el: card });
    });
    $$(".dish", doc).forEach(function (d) {
      var cap = $("figcaption", d); if (!cap) return;
      var name = cap.textContent.trim();
      out.push({ id: "dish-" + slug(name), name: name, cat: "dish", group: d.getAttribute("data-cat") || "", price: null, kind: "dish", el: d });
    });
    return out;
  };

  /* ---------- Build the nav buttons, drawer, search box and toast ---------- */
  var ICON_CART = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 18a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm10 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM5.2 4l.4 2H21l-2.2 8.2a2 2 0 0 1-1.9 1.5H8.4a2 2 0 0 1-2-1.6L4.1 2.9H1.5V1h4.1l.6 3h-1z"/></svg>';
  var ICON_SEARCH = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 2a8 8 0 0 1 6.3 12.9l5.4 5.4-1.4 1.4-5.4-5.4A8 8 0 1 1 10 2zm0 2a6 6 0 1 0 0 12 6 6 0 0 0 0-12z"/></svg>';
  var navEnd = $(".nav-end");
  var searchBtn = document.createElement("button");
  searchBtn.className = "round-btn sk-search-btn"; searchBtn.type = "button"; searchBtn.setAttribute("aria-label", "Search the menu");
  searchBtn.innerHTML = ICON_SEARCH;
  var cartBtn = document.createElement("button");
  cartBtn.className = "round-btn sk-cart-btn"; cartBtn.type = "button"; cartBtn.setAttribute("aria-label", "Open my order");
  cartBtn.innerHTML = ICON_CART + '<b class="sk-badge" hidden>0</b>';
  if (navEnd) { navEnd.insertBefore(cartBtn, navEnd.firstChild); navEnd.insertBefore(searchBtn, cartBtn); }

  // Big "My order" bar at the bottom of the screen, shown once something is in the cart
  var bar = document.createElement("button");
  bar.type = "button"; bar.className = "sk-bar"; bar.hidden = true;
  document.body.appendChild(bar);

  var drawer = document.createElement("aside");
  drawer.className = "sk-drawer"; drawer.setAttribute("aria-label", "My order"); drawer.setAttribute("aria-hidden", "true");
  drawer.innerHTML =
    '<div class="sk-shade" data-close></div>' +
    '<div class="sk-panel" role="dialog" aria-modal="true" aria-labelledby="sk-title">' +
    '<div class="sk-head"><h2 id="sk-title">My <em>order</em></h2><button class="sk-x" type="button" data-close aria-label="Close">×</button></div>' +
    '<div class="sk-scroll">' +
    '<ol class="sk-steps"><li class="on">1. Pick food</li><li>2. Your details</li><li>3. Send</li></ol>' +
    '<div class="sk-empty"><p>Your order is empty.</p><p class="sk-small">Tap <b>Add</b> on any bento, buffet, festive set or dish.</p><a class="btn btn-gold" href="menus.html#menu-list">See the menus</a></div>' +
    '<ul class="sk-items"></ul>' +
    '<div class="sk-warn" hidden></div>' +
    '<form class="sk-form" novalidate>' +
    '<h3>Your details</h3>' +
    '<label>Your name<input name="name" autocomplete="name" required></label>' +
    '<label>Phone / WhatsApp<input name="phone" type="tel" autocomplete="tel" inputmode="tel" required placeholder="e.g. 9123 4567"></label>' +
    '<label>Email <small>(optional)</small><input name="email" type="email" autocomplete="email" inputmode="email" placeholder="for your invoice"></label>' +
    '<div class="sk-two"><label>Date<input name="date" type="date" required></label><label>Time<input name="time" type="time"></label></div>' +
    '<p class="sk-small sk-lead">Please order at least <b>2 days</b> before your event.</p>' +
    '<label class="sk-guests" hidden>How many guests?<input name="guests" type="number" min="1" inputmode="numeric" placeholder="e.g. 100"></label>' +
    '<fieldset class="sk-get"><legend>How do you get the food?</legend>' +
    '<label class="sk-opt"><input type="radio" name="get" value="delivery"><span><b>Delivery</b><small>$50 per trip</small></span></label>' +
    '<label class="sk-opt"><input type="radio" name="get" value="collect"><span><b>Self collection</b><small>Free, Bedok Food City</small></span></label>' +
    '</fieldset>' +
    '<label class="sk-addr">Delivery address<textarea name="address" rows="2" autocomplete="street-address" placeholder="Block, street, unit, postal code"></textarea></label>' +
    '<label>Anything else? <small>(optional)</small><textarea name="notes" rows="2" placeholder="e.g. less spicy, event type"></textarea></label>' +
    '<div class="sk-total"></div>' +
    '<p class="sk-error" role="alert" hidden></p>' +
    '<button class="btn btn-gold sk-send" type="submit"><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 3C9 3 3.3 8.6 3.3 15.6c0 2.3.6 4.5 1.8 6.4L3 29l7.2-1.9c1.8 1 3.8 1.5 5.8 1.5 7 0 12.7-5.6 12.7-12.6S23 3 16 3z"/></svg>Send my order on WhatsApp</button>' +
    '<button class="sk-email" type="button">or send it by email</button>' +
    '<p class="sk-small sk-how">We will reply to confirm your order and how to pay. Nothing is charged on this website. We keep your details only to handle your orders.</p>' +
    '</form>' +
    '<div class="sk-done" hidden><h3>Almost done!</h3><p>WhatsApp has opened with your order. <b>Press send there</b> and we will reply to confirm.</p><p class="sk-small">WhatsApp did not open? <a class="sk-wa-again" href="#" target="_blank" rel="noopener">Tap here</a> or <a class="sk-mail-again" href="#">email us</a>.</p><div class="sk-done-btns"><button class="btn btn-dark no-arrow" type="button" data-close>Back to the website</button><button class="sk-clear" type="button">Start a new order</button></div></div>' +
    '</div></div>';
  document.body.appendChild(drawer);

  var toast = document.createElement("div");
  toast.className = "sk-toast"; toast.setAttribute("role", "status"); toast.setAttribute("aria-live", "polite");
  document.body.appendChild(toast);
  var toastT;
  var showToast = function (html) {
    toast.innerHTML = "<span>" + html + "</span><button type='button' data-open-cart>View order</button>"; toast.classList.add("on");
    clearTimeout(toastT); toastT = setTimeout(function () { toast.classList.remove("on"); }, 3200);
  };
  toast.addEventListener("click", function (e) { if (e.target.closest("[data-open-cart]")) { toast.classList.remove("on"); openCart(); } });

  var form = $(".sk-form", drawer), list = $(".sk-items", drawer);

  /* ---------- Cart actions ---------- */
  var add = function (item) {
    var have = find(item.id);
    if (have) {
      if (item.kind === "dish" || item.price == null) { showToast("<b>" + esc(item.name) + "</b> is already in your order."); return; }
      have.qty += 1;
    } else {
      var qty = 1;
      if (isBento(item)) qty = bentoCount() >= BENTO_MIN ? 1 : BENTO_MIN - bentoCount();
      state.items.push({ id: item.id, name: item.name, cat: item.cat, price: item.price, unit: item.unit || "", kind: item.kind, qty: qty });
    }
    save(); render();
    var it = find(item.id);
    var what = it.kind === "dish" || it.price == null ? esc(it.name) : it.qty + " × " + esc(it.name);
    showToast("✓ Added <b>" + what + "</b>");
    cartBtn.classList.remove("bump"); void cartBtn.offsetWidth; cartBtn.classList.add("bump");
  };
  var remove = function (id) { state.items = state.items.filter(function (it) { return it.id !== id; }); save(); render(); };
  var setQty = function (id, q) {
    var it = find(id); if (!it) return;
    q = Math.max(0, Math.round(q || 0));
    if (q === 0) return remove(id);
    it.qty = Math.min(q, 9999); save(); render();
  };

  var subtotal = function () { return state.items.reduce(function (n, it) { return n + (it.price != null ? it.price * it.qty : 0); }, 0); };
  var round2 = function (n) { return Math.round(n * 100) / 100; };
  var totals = function () {
    var food = subtotal(), del = (state.form.get || "delivery") === "delivery" ? DELIVERY : 0, gst = round2((food + del) * GST);
    return { food: food, del: del, gst: gst, total: round2(food + del + gst) };
  };

  var render = function () {
    var n = count(), items = state.items;
    var badge = $(".sk-badge", cartBtn); badge.textContent = n; badge.hidden = !n;
    cartBtn.setAttribute("aria-label", n ? "Open my order, " + n + " item" + (n > 1 ? "s" : "") : "Open my order");
    bar.hidden = !n || drawer.classList.contains("open");
    var st = subtotal();
    bar.innerHTML = ICON_CART + "<span>My order <b>(" + n + ")</b></span><span class='sk-bar-go'>" + (st ? money(st) + " →" : "Send →") + "</span>";

    $(".sk-empty", drawer).hidden = !!items.length;
    form.hidden = !items.length;
    $$(".sk-steps li", drawer).forEach(function (li, i) { li.classList.toggle("on", items.length ? i <= 1 : i === 0); });

    var dishes = items.filter(function (it) { return it.kind === "dish"; });
    var others = items.filter(function (it) { return it.kind !== "dish"; });
    var html = others.map(function (it) {
      var priced = it.price != null;
      return '<li class="sk-item" data-id="' + esc(it.id) + '"><div class="sk-item-main"><span class="sk-cat">' + esc(CAT_LABEL[it.cat] || "") + '</span><b>' + esc(it.name) + '</b>' +
        '<span class="sk-price">' + (priced ? money(it.price) + " / " + esc(it.unit || "set") : "Price: we send you a quote") + '</span></div>' +
        (priced ? '<div class="sk-qty"><button type="button" data-step="-1" aria-label="One less">−</button><input type="number" min="0" inputmode="numeric" value="' + it.qty + '" aria-label="How many ' + esc(it.name) + '"><button type="button" data-step="1" aria-label="One more">+</button></div><span class="sk-line">' + money(it.price * it.qty) + '</span>' : '') +
        '<button type="button" class="sk-rm" aria-label="Remove ' + esc(it.name) + '">Remove</button></li>';
    }).join("");
    if (dishes.length) {
      html += '<li class="sk-item sk-dishes"><div class="sk-item-main"><span class="sk-cat">Dishes I want in my buffet</span><b>' + dishes.length + ' dish' + (dishes.length > 1 ? "es" : "") + '</b><span class="sk-price">We include these in your buffet quote</span></div>' +
        '<ul class="sk-dish-list">' + dishes.map(function (d) { return '<li data-id="' + esc(d.id) + '">' + esc(d.name) + ' <button type="button" class="sk-rm" aria-label="Remove ' + esc(d.name) + '">×</button></li>'; }).join("") + '</ul></li>';
    }
    list.innerHTML = html;

    // Bento minimum + festive note
    var warn = $(".sk-warn", drawer), msgs = [], bc = bentoCount();
    if (bc > 0 && bc < BENTO_MIN) msgs.push("Bento orders need at least <b>" + BENTO_MIN + " sets</b> in total. You have " + bc + ". Please add " + (BENTO_MIN - bc) + " more.");
    if (items.some(function (it) { return it.cat === "festive"; })) msgs.push("Season's Promo sets are collected on <b>25 Dec, 10 AM to 12 PM</b> (self collection or your own Grab / Lalamove).");
    warn.innerHTML = msgs.map(function (m) { return "<p>" + m + "</p>"; }).join(""); warn.hidden = !msgs.length;

    // Form
    var g = needsGuests();
    $(".sk-guests", drawer).hidden = !g;
    form.guests.required = g;
    var get = state.form.get || "delivery";
    $$('input[name="get"]', form).forEach(function (r) { r.checked = r.value === get; });
    $(".sk-addr", drawer).hidden = get !== "delivery";
    form.address.required = get === "delivery";
    var t = totals(), del = t.del, quote = items.some(function (it) { return it.price == null; });
    $(".sk-total", drawer).innerHTML =
      (st ? '<div><span>Food</span><span>' + money(st) + '</span></div>' : "") +
      '<div><span>' + (get === "delivery" ? "Delivery" : "Self collection") + '</span><span>' + (del ? money(del) : "Free") + '</span></div>' +
      (st ? '<div><span>GST 9%</span><span>' + money(t.gst) + '</span></div>' +
            '<div class="sk-grand"><span>Total' + (quote ? " so far" : "") + ' <small>(incl. GST)</small></span><span>' + money(t.total) + '</span></div>' : "") +
      (quote ? '<p class="sk-small">Buffet and live station prices depend on your menu and guest count. We will send you the price.</p>' : "");

    // keep Add buttons in step with the cart
    $$("[data-sk-add]").forEach(function (b) {
      var inCart = !!find(b.getAttribute("data-sk-add"));
      b.classList.toggle("in", inCart);
      if (b.classList.contains("sk-dish-add")) { b.textContent = inCart ? "✓" : "+"; b.setAttribute("aria-label", (inCart ? "Added: " : "Add to my buffet: ") + b.getAttribute("data-name")); }
      else b.innerHTML = inCart ? "✓ Added · add more" : "+ Add to order";
    });
  };

  list.addEventListener("click", function (e) {
    var li = e.target.closest("[data-id]"); if (!li) return;
    var id = li.getAttribute("data-id");
    if (e.target.closest(".sk-rm")) return remove(id);
    var st = e.target.closest("[data-step]");
    if (st) {
      var it = find(id), dir = +st.getAttribute("data-step");
      if (dir < 0 && isBento(it) && bentoCount() - 1 < BENTO_MIN) { var w = $(".sk-warn", drawer); w.innerHTML = "<p>Bento needs at least <b>" + BENTO_MIN + " sets</b> in total. To take it out, tap <b>Remove</b>.</p>"; w.hidden = false; return; }
      setQty(id, it.qty + dir);
    }
  });
  list.addEventListener("change", function (e) {
    if (e.target.matches(".sk-qty input")) setQty(e.target.closest("[data-id]").getAttribute("data-id"), parseInt(e.target.value, 10));
  });

  // Remember what they typed
  ["name", "phone", "email", "date", "time", "guests", "address", "notes"].forEach(function (k) { if (state.form[k] && form[k]) form[k].value = state.form[k]; });
  form.addEventListener("input", function (e) { if (e.target.name && e.target.name !== "get") { state.form[e.target.name] = e.target.value; save(); } });
  form.addEventListener("change", function (e) { if (e.target.name === "get") { state.form.get = e.target.value; save(); render(); } });
  form.date.min = earliest();

  /* ---------- Open / close ---------- */
  var lastFocus = null;
  var openCart = function () {
    closeSearch();
    lastFocus = document.activeElement;
    $(".sk-done", drawer).hidden = true;
    drawer.classList.add("open"); drawer.setAttribute("aria-hidden", "false");
    document.documentElement.classList.add("sk-lock");
    render();
    setTimeout(function () { $(".sk-x", drawer).focus(); }, 60);
  };
  var closeCart = function () {
    if (!drawer.classList.contains("open")) return;
    drawer.classList.remove("open"); drawer.setAttribute("aria-hidden", "true");
    document.documentElement.classList.remove("sk-lock");
    render();
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  };
  cartBtn.addEventListener("click", openCart);
  bar.addEventListener("click", openCart);
  drawer.addEventListener("click", function (e) { if (e.target.closest("[data-close]")) closeCart(); });
  $(".sk-clear", drawer).addEventListener("click", function () { state.items = []; save(); render(); $(".sk-done", drawer).hidden = true; });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") { closeCart(); closeSearch(); } });

  /* ---------- Build and send the order ---------- */
  var ref = function () {
    var d = new Date(), p = function (n) { return (n < 10 ? "0" : "") + n; };
    return "SK-" + p(d.getDate()) + p(d.getMonth() + 1) + "-" + (1000 + Math.floor(Math.random() * 9000));
  };
  var orderText = function (r) {
    var f = state.form, L = [], st = subtotal(), get = f.get || "delivery";
    L.push("Hi Shaabaz Kitchen! I'd like to order. (Order " + r + ")", "");
    var others = state.items.filter(function (it) { return it.kind !== "dish"; });
    var dishes = state.items.filter(function (it) { return it.kind === "dish"; });
    if (others.length) {
      L.push("*My order*");
      others.forEach(function (it) {
        L.push(it.price != null ? "- " + it.qty + " x " + it.name + " (" + (CAT_LABEL[it.cat] || "") + ") @ " + money(it.price) + " = " + money(it.price * it.qty)
                                : "- " + it.name + " (" + (CAT_LABEL[it.cat] || "") + "), please send a quote");
      });
    }
    if (dishes.length) { L.push("", "*Dishes I want in my buffet*"); dishes.forEach(function (d) { L.push("- " + d.name); }); }
    L.push("", "*Details*", "Name: " + (f.name || ""), "Phone: " + (f.phone || ""));
    if (f.email) L.push("Email: " + f.email);
    L.push("Date: " + niceDate(f.date) + (f.time ? ", " + f.time : ""));
    if (needsGuests()) L.push("Guests: " + (f.guests || ""));
    L.push(get === "delivery" ? "Delivery ($50 per trip) to: " + (f.address || "").replace(/\s*\n\s*/g, ", ") : "Self collection (free) at Bedok Food City");
    if (f.notes) L.push("Notes: " + f.notes);
    var t = totals();
    if (st) L.push("", "Food: " + money(t.food), "Delivery: " + (t.del ? money(t.del) : "Free"), "GST 9%: " + money(t.gst), "*Total" + (needsGuests() ? " so far" : "") + " (incl. GST): " + money(t.total) + "*");
    L.push("", "Please confirm my order. Thank you!");
    return L.join("\n");
  };
  var check = function () {
    var err = $(".sk-error", drawer), bad = null, msg = "";
    var bc = bentoCount();
    if (bc > 0 && bc < BENTO_MIN) { msg = "Bento orders need at least " + BENTO_MIN + " sets. Please add " + (BENTO_MIN - bc) + " more."; bad = $(".sk-qty input", list); }
    else {
      var need = [["name", "your name"], ["phone", "your phone number"], ["date", "the date"]];
      if (needsGuests()) need.push(["guests", "how many guests"]);
      if ((state.form.get || "delivery") === "delivery") need.push(["address", "the delivery address"]);
      for (var i = 0; i < need.length; i++) if (!String(form[need[i][0]].value).trim()) { bad = form[need[i][0]]; msg = "Please fill in " + need[i][1] + "."; break; }
      if (!bad && tooSoon(form.date.value)) { bad = form.date; msg = "Please order at least 2 days ahead. The earliest date is " + niceDate(earliest()) + "."; }
    }
    $$(".sk-bad", form).forEach(function (x) { x.classList.remove("sk-bad"); });
    err.hidden = !msg; err.textContent = msg;
    if (bad) { bad.classList.add("sk-bad"); bad.focus(); bad.scrollIntoView({ block: "center", behavior: "smooth" }); return false; }
    return true;
  };
  var links = function () {
    var r = ref(), text = orderText(r), f = state.form, t = totals();
    sendSheet({ type: "Order", ref: r, name: f.name || "", phone: f.phone || "", email: f.email || "", date: f.date || "", time: f.time || "",
      guests: needsGuests() ? f.guests || "" : "", get: f.get === "collect" ? "Self collection" : "Delivery", address: f.get === "collect" ? "" : f.address || "",
      items: state.items.map(function (it) { return it.price != null ? it.qty + " x " + it.name : it.name; }).join("; "),
      total: t.food ? t.total : "", notes: f.notes || "", page: location.pathname.split("/").pop() || "index.html" });
    return {
      wa: "https://wa.me/" + WA + "?text=" + encodeURIComponent(text),
      mail: "mailto:" + EMAIL + "?subject=" + encodeURIComponent("Catering order " + r + " - " + (state.form.name || "")) + "&body=" + encodeURIComponent(text)
    };
  };
  var done = function (l) {
    $(".sk-wa-again", drawer).href = l.wa; $(".sk-mail-again", drawer).href = l.mail;
    $(".sk-done", drawer).hidden = false;
    $$(".sk-steps li", drawer).forEach(function (li) { li.classList.add("on"); });
    $(".sk-done", drawer).scrollIntoView({ block: "start", behavior: "smooth" });
  };
  form.addEventListener("submit", function (e) {
    e.preventDefault(); if (!check()) return;
    var l = links(); window.open(l.wa, "_blank", "noopener"); done(l);
  });
  $(".sk-email", drawer).addEventListener("click", function () {
    if (!check()) return;
    var l = links(); location.href = l.mail; done(l);
  });


  /* ---------- Wedding enquiry form (Catering page) -> catering manager's WhatsApp ---------- */
  var wf = document.getElementById("wedding-form");
  if (wf) wf.addEventListener("submit", function (e) {
    e.preventDefault();
    var err = $(".sk-error", wf), bad = null, msg = "";
    var need = [["name", "your name"], ["phone", "your phone number"], ["date", "the wedding date"], ["guests", "how many guests"]];
    for (var i = 0; i < need.length; i++) if (!String(wf[need[i][0]].value).trim()) { bad = wf[need[i][0]]; msg = "Please fill in " + need[i][1] + "."; break; }
    if (!bad && tooSoon(wf.date.value)) { bad = wf.date; msg = "Please book at least 2 days ahead. The earliest date is " + niceDate(earliest()) + "."; }
    $$(".sk-bad", wf).forEach(function (x) { x.classList.remove("sk-bad"); });
    err.hidden = !msg; err.textContent = msg;
    if (bad) { bad.classList.add("sk-bad"); bad.focus(); return; }
    var v = function (k) { return String(wf[k].value).trim(); };
    var L = ["Hi Shaabaz Kitchen! I'd like to plan my wedding catering.", "",
      "Name: " + v("name"), "Phone: " + v("phone"), "Wedding date: " + niceDate(v("date")), "Guests: " + v("guests")];
    if (v("venue")) L.push("Venue: " + v("venue"));
    if (v("message")) L.push("Notes: " + v("message"));
    sendSheet({ type: "Wedding enquiry", name: v("name"), phone: v("phone"), date: v("date"), guests: v("guests"), address: v("venue"), notes: v("message"), page: "events.html" });
    window.open("https://wa.me/" + WA + "?text=" + encodeURIComponent(L.join("\n")), "_blank", "noopener");
    $(".wed-done", wf).hidden = false;
  });

  /* ---------- Contact page form: 2-day rule + keep a copy ---------- */
  var cf = document.getElementById("enquiry");
  if (cf) document.addEventListener("submit", function (e) {
    if (e.target !== cf) return;
    if (tooSoon(cf.date && cf.date.value)) {
      e.preventDefault(); e.stopImmediatePropagation();
      cf.date.setCustomValidity("Please choose a date at least 2 days from today (" + niceDate(earliest()) + " or later).");
      cf.date.reportValidity();
      cf.date.addEventListener("input", function () { cf.date.setCustomValidity(""); }, { once: true });
      return;
    }
    var g = function (k) { return cf[k] ? String(cf[k].value).trim() : ""; };
    sendSheet({ type: "Enquiry: " + g("event"), name: g("name"), phone: g("phone"), date: g("date"), guests: g("guests"), get: g("get"), notes: g("message"), page: "contact.html" });
  }, true);

  /* ---------- "Add" buttons on the menus page ---------- */
  var menuItems = onMenus ? readMenu(document) : null;
  if (menuItems) menuItems.forEach(function (item) {
    var el = item.el; el.setAttribute("data-sk-id", item.id);
    var b = document.createElement("button");
    b.type = "button"; b.setAttribute("data-sk-add", item.id); b.setAttribute("data-name", item.name);
    b.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); add(item); });
    if (item.kind === "dish") {
      b.className = "sk-dish-add"; el.appendChild(b);
    } else {
      b.className = "btn btn-gold no-arrow sk-add";
      var enq = $(".pkg-body > .btn", el), row = document.createElement("div");
      row.className = "sk-row";
      if (enq) { enq.parentNode.insertBefore(row, enq); enq.className = "sk-ask"; enq.textContent = "Ask a question"; }
      row.appendChild(b); if (enq) row.appendChild(enq);
    }
  });

  /* ---------- Dish search box on the menus page ---------- */
  var dishSec = $("#dishes");
  if (dishSec) {
    var filters = $(".dish-filters", dishSec);
    var box = document.createElement("div");
    box.className = "sk-dish-search";
    box.innerHTML = '<input type="search" placeholder="Search 108 dishes, e.g. biryani, prawn" aria-label="Search dishes"><p class="sk-small sk-none" hidden>No dish found. Try another word, or tell us in your order notes.</p>';
    if (filters) filters.parentNode.insertBefore(box, filters.nextSibling);
    var dq = $("input", box);
    var applyDish = function () {
      var on = $('[data-dish-filter][aria-pressed="true"]', dishSec), f = on ? on.getAttribute("data-dish-filter") : "all";
      var q = dq.value.trim().toLowerCase(), shown = 0;
      $$(".dish", dishSec).forEach(function (d) {
        var ok = (f === "all" || d.getAttribute("data-cat") === f) && (!q || d.textContent.toLowerCase().indexOf(q) > -1);
        d.hidden = !ok; if (ok) { shown++; d.classList.add("in"); }
      });
      $(".sk-none", box).hidden = !!shown;
    };
    dq.addEventListener("input", applyDish);
    $$("[data-dish-filter]", dishSec).forEach(function (b) { b.addEventListener("click", function () { setTimeout(applyDish, 0); }); });
  }

  /* ---------- Site search (top bar) ---------- */
  var PAGES = [
    { name: "Menus", sub: "Buffet, bento, festive and live stations", url: "menus.html", words: "menu price prices order food" },
    { name: "Buffet dishes (108)", sub: "Pick dishes for your buffet", url: "menus.html#dishes", words: "dish dishes buffet list" },
    { name: "Weddings", sub: "Wedding catering", url: "events.html#weddings", words: "wedding nikah majlis kenduri" },
    { name: "Catering", sub: "Events, corporate and parties", url: "events.html", words: "event corporate office school party birthday" },
    { name: "Gallery", sub: "Photos and videos", url: "gallery.html", words: "photo photos pictures video" },
    { name: "About us", sub: "Home of Chulia biryani", url: "about.html", words: "about story chulia" },
    { name: "Contact", sub: "WhatsApp +65 8183 2445, catering@shaabaz.com", url: "contact.html", words: "contact phone whatsapp email address location bedok call" },
    { name: "Delivery", sub: "$50 per trip, self collection free", url: "menus.html#menu-list", words: "delivery collection pickup self collect" }
  ];
  var srch = document.createElement("div");
  srch.className = "sk-search"; srch.hidden = true;
  srch.innerHTML = '<div class="sk-shade" data-sclose></div><div class="sk-sbox" role="dialog" aria-modal="true" aria-label="Search">' +
    '<div class="sk-sfield">' + ICON_SEARCH + '<input type="search" placeholder="What are you looking for? e.g. biryani" aria-label="Search the menu" autocomplete="off"><button type="button" class="sk-x" data-sclose aria-label="Close search">×</button></div>' +
    '<div class="sk-hints"><span>Try:</span><button type="button">Biryani</button><button type="button">Bento</button><button type="button">Prawn</button><button type="button">Mutton</button><button type="button">Dessert</button></div>' +
    '<ul class="sk-results" role="list"></ul></div>';
  document.body.appendChild(srch);
  var sInput = $("input", srch), sRes = $(".sk-results", srch), index = null, loading = null;
  var getIndex = function () {
    if (index) return Promise.resolve(index);
    if (menuItems) { index = menuItems; return Promise.resolve(index); }
    if (!loading) loading = fetch("menus.html").then(function (r) { return r.text(); }).then(function (t) {
      index = readMenu(new DOMParser().parseFromString(t, "text/html")); return index;
    }).catch(function () { index = []; return index; });
    return loading;
  };
  var GROUP = { mains: "Mains", chicken: "Chicken", seafood: "Seafood", lamb: "Lamb", others: "Others", beef: "Beef", veges: "Veges", vegetables: "Veges", sides: "Sides", desserts: "Desserts" };
  var runSearch = function () {
    var q = sInput.value.trim().toLowerCase();
    $(".sk-hints", srch).hidden = !!q;
    if (!q) { sRes.innerHTML = ""; return; }
    var words = q.split(/\s+/);
    var hit = function (txt) { txt = txt.toLowerCase(); return words.every(function (w) { return txt.indexOf(w) > -1; }); };
    getIndex().then(function (idx) {
      if (sInput.value.trim().toLowerCase() !== q) return;
      var res = [];
      idx.forEach(function (it) {
        var txt = it.name + " " + (CAT_LABEL[it.cat] || "") + " " + (GROUP[it.group] || it.group || "") + " " + (it.desc || "");
        if (hit(txt)) res.push({ it: it, score: hit(it.name) ? 0 : 1 });
      });
      PAGES.forEach(function (p) { if (hit(p.name + " " + p.sub + " " + p.words)) res.push({ page: p, score: 2 }); });
      res.sort(function (a, b) { return a.score - b.score; });
      if (!res.length) { sRes.innerHTML = '<li class="sk-noresult">Nothing found for "' + esc(q) + '". Try another word, or <a href="https://wa.me/' + WA + '" target="_blank" rel="noopener">ask us on WhatsApp</a>.</li>'; return; }
      sRes.innerHTML = res.slice(0, 30).map(function (r) {
        if (r.page) return '<li><a class="sk-r" href="' + r.page.url + '"><b>' + esc(r.page.name) + '</b><span>' + esc(r.page.sub) + '</span></a></li>';
        var it = r.it, sub = it.kind === "dish" ? "Buffet dish · " + (GROUP[it.group] || "") : (CAT_LABEL[it.cat] || "") + " · " + (it.price != null ? money(it.price) + " / " + it.unit : "Price on quote");
        var inCart = !!find(it.id);
        return '<li><a class="sk-r" href="menus.html?find=' + encodeURIComponent(it.id) + '#' + (it.kind === "dish" ? "dishes" : it.cat) + '" data-find="' + esc(it.id) + '"><b>' + esc(it.name) + '</b><span>' + esc(sub) + '</span></a>' +
          '<button type="button" class="sk-radd' + (inCart ? " in" : "") + '" data-radd="' + esc(it.id) + '">' + (inCart ? "✓ Added" : "+ Add") + '</button></li>';
      }).join("");
    });
  };
  var openSearch = function () {
    srch.hidden = false; document.documentElement.classList.add("sk-lock");
    requestAnimationFrame(function () { srch.classList.add("open"); sInput.focus(); });
    getIndex();
  };
  var closeSearch = function () {
    if (srch.hidden) return;
    srch.classList.remove("open"); srch.hidden = true;
    if (!drawer.classList.contains("open")) document.documentElement.classList.remove("sk-lock");
  };
  searchBtn.addEventListener("click", openSearch);
  sInput.addEventListener("input", runSearch);
  sInput.addEventListener("keydown", function (e) { if (e.key === "Enter") { var a = $(".sk-r", sRes); if (a) a.click(); } });
  srch.addEventListener("click", function (e) {
    if (e.target.closest("[data-sclose]")) return closeSearch();
    var h = e.target.closest(".sk-hints button"); if (h) { sInput.value = h.textContent; runSearch(); sInput.focus(); return; }
    var ab = e.target.closest("[data-radd]");
    if (ab) { var id = ab.getAttribute("data-radd"); index.forEach(function (it) { if (it.id === id) add(it); }); ab.textContent = "✓ Added"; ab.classList.add("in"); return; }
    var a = e.target.closest("[data-find]");
    if (a && onMenus) { e.preventDefault(); closeSearch(); goTo(a.getAttribute("data-find")); }
    else if (a || e.target.closest(".sk-r")) closeSearch();
  });

  // Jump to one item on the menus page and make it glow
  var goTo = function (id) {
    var el = $('[data-sk-id="' + id + '"]'); if (!el) return;
    var panel = el.closest(".menu-panel");
    if (panel && panel.hidden) { var t = $('.tab[aria-controls="' + panel.id + '"]'); if (t) t.click(); }
    if (el.classList.contains("dish") && el.hidden) { var all = $('[data-dish-filter="all"]'); if (all) all.click(); var dqi = $(".sk-dish-search input"); if (dqi) { dqi.value = ""; dqi.dispatchEvent(new Event("input")); } }
    el.classList.add("in"); $$(".reveal", el).forEach(function (r) { r.classList.add("in"); });
    setTimeout(function () {
      el.scrollIntoView({ block: "center", behavior: "smooth" });
      el.classList.remove("sk-glow"); void el.offsetWidth; el.classList.add("sk-glow");
    }, 80);
  };
  if (onMenus) {
    var want = new URLSearchParams(location.search).get("find");
    if (want) addEventListener("load", function () { setTimeout(function () { goTo(want); }, 250); });
  }

  // Keep tabs in sync if the cart changes in another tab
  addEventListener("storage", function (e) {
    if (e.key !== KEY) return;
    try { state = JSON.parse(e.newValue) || { items: [], form: {} }; } catch (er) { return; }
    state.items = state.items || []; state.form = state.form || { get: "delivery" };
    render();
  });

  render();
})();
