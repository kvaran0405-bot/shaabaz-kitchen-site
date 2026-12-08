/* Shaabaz Kitchen: premium motion layer. Runs before main.js. No libraries. */
(function () {
  "use strict";
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  /* Phones get the lighter photo for big backgrounds */
  if (innerWidth < 900) $$(".scene-bg[data-photo]").forEach(function (el) {
    el.setAttribute("data-photo", el.getAttribute("data-photo").replace(/\.jpg$/, "-m.jpg"));
  });

  if (reduce) return;

  /* Big headings: split into words that rise one after another */
  $$(".title, .panel-intro h2").forEach(function (h) {
    var i = 0;
    var walk = function (node) {
      Array.prototype.slice.call(node.childNodes).forEach(function (n) {
        if (n.nodeType === 3) {
          var parts = n.textContent.split(/(\s+)/), frag = document.createDocumentFragment();
          parts.forEach(function (p) {
            if (!p) return;
            if (/^\s+$/.test(p)) { frag.appendChild(document.createTextNode(" ")); return; }
            var w = document.createElement("span"); w.className = "w";
            var s = document.createElement("span"); s.style.setProperty("--i", i++); s.textContent = p;
            w.appendChild(s); frag.appendChild(w);
          });
          n.parentNode.replaceChild(frag, n);
        } else if (n.nodeType === 1) walk(n);
      });
    };
    walk(h);
    h.classList.add("split-ready");
    if (!h.classList.contains("reveal")) h.classList.add("reveal");
  });

  /* Dish cards and menu tiles appear in a gentle wave */
  var wave = $$(".dish, .cat-tile");
  wave.forEach(function (d, k) { d.style.setProperty("--i", k % 5); });
  if ("IntersectionObserver" in window) {
    var wo = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("in"); wo.unobserve(e.target); } });
    }, { threshold: .08, rootMargin: "0px 0px -30px 0px" });
    wave.forEach(function (d) { wo.observe(d); });
  } else wave.forEach(function (d) { d.classList.add("in"); });
  // Filter buttons: show newly visible dishes straight away
  $$("[data-dish-filter]").forEach(function (b) { b.addEventListener("click", function () { $$(".dish").forEach(function (d) { d.classList.add("in"); }); }); });

  /* Hero: a scroll cue */
  var hero = document.querySelector(".scene.hero");
  if (hero) { var cue = document.createElement("span"); cue.className = "scroll-cue"; cue.setAttribute("aria-hidden", "true"); hero.appendChild(cue); }

  /* Nav: hides while scrolling down, comes back when scrolling up */
  var wrap = document.querySelector(".nav-wrap"), lastY = scrollY, tk = false;
  if (wrap) addEventListener("scroll", function () {
    if (tk) return; tk = true;
    requestAnimationFrame(function () {
      var y = scrollY, open = document.querySelector(".nav-links.open");
      wrap.classList.toggle("scrolled", y > 40);
      wrap.classList.toggle("nav-hide", !open && y > 300 && y > lastY + 4);
      if (y < lastY - 4 || y < 300) wrap.classList.remove("nav-hide");
      lastY = y; tk = false;
    });
  }, { passive: true });

  /* Page change: gold wipe for browsers without smooth page transitions */
  if (!document.startViewTransition) {
    var wipe = document.createElement("div"); wipe.className = "page-wipe"; wipe.setAttribute("aria-hidden", "true"); document.body.appendChild(wipe);
    document.addEventListener("click", function (e) {
      var a = e.target.closest && e.target.closest("a[href]");
      if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || a.target === "_blank") return;
      var url = new URL(a.href, location.href);
      if (url.origin !== location.origin || url.pathname === location.pathname || !/\.html$|\/$/.test(url.pathname)) return;
      e.preventDefault(); wipe.classList.add("on");
      setTimeout(function () { location.href = a.href; }, 500);
    });
    addEventListener("pageshow", function () { wipe.classList.remove("on"); });
  }
})();
