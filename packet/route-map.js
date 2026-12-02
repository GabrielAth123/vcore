/* Real-World Examples: animated route map (2026-12-01).
   Land is a precomputed grid of dots (route-map-data.js, built from Natural Earth with d3 outside the site),
   drawn on a canvas. Black routes are parcels we handled; dotted routes are what people asked us to receive.
   All examples come from our own parcel records. The data file loads only when the map gets close to the
   screen, and the drawing loop runs only while the map is visible. Needs GSAP ScrollTrigger only to start
   the animation; without it the animation starts when the map is first seen. */
(function () {
  "use strict";
  var stage = document.getElementById("rm-stage");
  if (!stage || !window.HTMLCanvasElement) return;

  // one route per country we handled; stops follow the courier tracking scans where we have them
  var J = [
    { to: "cork", c: "Ireland", stops: ["kavala", "cork"] },
    { to: "warsaw", c: "Poland", stops: ["kavala", "warsaw"] },
    { to: "heidelberg", c: "Germany", stops: ["kavala", "heidelberg"] },
    { to: "france", c: "France", stops: ["kavala", "france"] },
    { to: "madrid", c: "Spain", stops: ["kavala", "madrid"] },
    { to: "porto", c: "Portugal", stops: ["kavala", "porto"] },
    { to: "vienna", c: "Austria", stops: ["kavala", "vienna"] },
    { to: "plovdiv", c: "Bulgaria", stops: ["kavala", "plovdiv"] },
    { to: "turkey", c: "Turkey", stops: ["kavala", "turkey"], dash: true },
    { to: "telaviv", c: "Israel", stops: ["kavala", "telaviv"] },
    { to: "cairo", c: "Egypt", stops: ["kavala", "cairo"] },
    { to: "chania", c: "Greece", stops: ["kavala", "chania"] }
  ];
  var ASK = [
    ["NL", "Netherlands"], ["IT", "Italy"], ["HU", "Hungary"], ["HR", "Croatia"], ["BE", "Belgium"], ["CZ", "Czechia"],
    ["SK", "Slovakia"], ["GB", "UK"], ["MT", "Malta"], ["CY", "Cyprus"], ["MK", "N. Macedonia"], ["AL", "Albania"],
    ["BA", "Bosnia"], ["MD", "Moldova"], ["AZ", "Azerbaijan"], ["IQ", "Iraq"], ["KW", "Kuwait"], ["SA", "Saudi Arabia"], ["OM", "Oman"]
  ];
  var HANDLED_CC = { IE: 1, PL: 1, DE: 1, FR: 1, ES: 1, PT: 1, AT: 1, BG: 1, TR: 1, IL: 1, EG: 1, GR: 1 };
  var CC_NAME = { US: "USA", AU: "Australia", NZ: "New Zealand", KZ: "Kazakhstan", OM: "Oman", SA: "Saudi Arabia", SE: "Sweden", KW: "Kuwait", IQ: "Iraq", AZ: "Azerbaijan", IL: "Israel", CY: "Cyprus", TR: "Turkey", EG: "Egypt", MT: "Malta", IE: "Ireland", PT: "Portugal", ES: "Spain", GB: "the UK" };
  var STEPS = [
    { t: 0, k: "Our office", x: "Kavala, Greece. Every parcel starts at our office." },
    { t: 0.5, k: "Requests", x: "Requests have come in from 37 countries." },
    { t: 1.2, k: "Real parcels", x: "Real parcels we have handled, for 12 countries so far." },
    { t: 3.6, k: "Real requests", x: "And what people from over 19 countries have asked us to receive." }
  ];
  var T_END = 6.5;
  // the region cards under the map light up when their route arrives (as the old map did)
  var CARD_OF = { turkey: 0, plovdiv: 1, cairo: 2 };
  var regionCards = document.querySelectorAll(".pk-regions .pk-region");

  var D, L, dots, base, routes, mode, labelNodes = {}, hl = null, lastStep = -1;
  var t0 = null, frozen = null, running = false, visible = false, raf = 0;
  var cv = stage.querySelector("canvas"), ctx = cv.getContext("2d");
  var labelsEl = stage.querySelector(".rm-labels");
  var capT = document.getElementById("rm-capT"), capN = document.getElementById("rm-capN"), capK = document.getElementById("rm-capK");
  var calm = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var dataSrc = stage.getAttribute("data-src");

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function ease(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }

  function decode(b64, n) {
    var s = atob(b64), u = new Uint8Array(s.length), i;
    for (i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
    var dv = new DataView(u.buffer), xs = new Float32Array(n), ys = new Float32Array(n), cs = new Uint8Array(n);
    for (i = 0; i < n; i++) { xs[i] = dv.getUint16(i * 5, true) / 4; ys[i] = dv.getUint16(i * 5 + 2, true) / 4; cs[i] = dv.getUint8(i * 5 + 4); }
    return { xs: xs, ys: ys, cs: cs };
  }
  function dotStyle(key) {
    if (key === "GR") return ["rgba(217,169,44,.95)", 1.2];
    if (HANDLED_CC[key]) return ["rgba(37,35,35,.46)", 1.05];
    if (key !== "_" && D.requests[key]) return ["rgba(78,86,104,.36)", 1.0];
    return ["rgba(169,153,133,.34)", 0.9];
  }
  // a gentle curve between two points
  function legPts(a, b) {
    var dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
    var nx = -dy / len, ny = dx / len; if (ny > 0) { nx = -nx; ny = -ny; }
    var k = Math.min(0.22, 30 / len + 0.08), cx = (a[0] + b[0]) / 2 + nx * len * k, cy = (a[1] + b[1]) / 2 + ny * len * k;
    var n = Math.max(10, Math.round(len / 3)), pts = [];
    for (var i = 0; i <= n; i++) { var t = i / n, u = 1 - t; pts.push([u * u * a[0] + 2 * u * t * cx + t * t * b[0], u * u * a[1] + 2 * u * t * cy + t * t * b[1]]); }
    return pts;
  }
  function measure(pts) { var cum = [0]; for (var q = 1; q < pts.length; q++) cum.push(cum[q - 1] + Math.hypot(pts[q][0] - pts[q - 1][0], pts[q][1] - pts[q - 1][1])); return cum; }
  function inside(p) { return p && p[0] > 0 && p[0] < L.W && p[1] > 0 && p[1] < L.H; }

  function build() {
    mode = window.innerWidth < 700 ? "mobile" : "desktop";
    L = D[mode];
    L.hubs.turkey = L.reqPts.TR; // centre of Turkey
    dots = decode(L.dots, L.n);
    var k0 = L.hubs.kavala, i;
    dots.d = new Float32Array(L.n);
    for (i = 0; i < L.n; i++) dots.d[i] = Math.hypot(dots.xs[i] - k0[0], dots.ys[i] - k0[1]);
    dots.st = L.countries.map(dotStyle);
    routes = J.map(function (j, i) {
      var pts = [];
      for (var s = 0; s < j.stops.length - 1; s++) { var p = legPts(L.hubs[j.stops[s]], L.hubs[j.stops[s + 1]]); if (s) p.shift(); pts = pts.concat(p); }
      var cum = measure(pts), total = cum[cum.length - 1];
      var stopS = j.stops.map(function (h) { var H = L.hubs[h], best = 0, bd = 1e9; pts.forEach(function (p, q) { var d = Math.hypot(p[0] - H[0], p[1] - H[1]); if (d < bd) { bd = d; best = q; } }); return cum[best]; });
      return { j: j, pts: pts, cum: cum, total: total, stopS: stopS, start: 1.2 + i * 0.18, dur: 0.8 + total / 900 };
    });
    L.ask = ASK.map(function (a, i) {
      var p = L.reqPts[a[0]]; if (!inside(p)) return null;
      var pts = legPts(L.hubs.kavala, p), cum = measure(pts);
      return { cc: a[0], name: a[1], p: p, pts: pts, cum: cum, total: cum[cum.length - 1], start: 3.5 + i * 0.07, dur: 0.7 };
    }).filter(Boolean);
    L.reqList = Object.keys(D.requests).filter(function (cc) { return D.requests[cc] > 0 && cc !== "GR"; }).map(function (cc, i) {
      var p = L.reqPts[cc]; return { cc: cc, n: D.requests[cc], p: p, inside: inside(p), start: 0.45 + ((i * 0.61) % 1) * 0.6 };
    });
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = L.W * dpr; cv.height = L.H * dpr; cv.style.aspectRatio = L.W + "/" + L.H;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    base = document.createElement("canvas"); base.width = cv.width; base.height = cv.height;
    var b = base.getContext("2d"); b.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawDots(b, 1e9, true);
    makeLabels();
    var also = document.getElementById("rm-also");
    if (also) {
      var off = L.reqList.filter(function (r) { return !r.inside && !HANDLED_CC[r.cc]; }).sort(function (a, b) { return b.n - a.n; });
      also.textContent = off.length ? "Off the map: requests also from " + off.map(function (r) { return CC_NAME[r.cc] || r.cc; }).join(", ") + "." : "";
    }
  }
  function drawDots(c, front, round) {
    var r0 = L.spacing * 0.27;
    for (var i = 0; i < L.n; i++) {
      var d = dots.d[i]; if (d > front) continue;
      var st = dots.st[dots.cs[i]], f = front - d, r = r0 * st[1];
      if (f < 40) r *= 1 + 1.1 * (1 - f / 40);
      c.fillStyle = st[0]; c.globalAlpha = f < 90 ? Math.min(1, 0.25 + f / 90) : 1;
      if (round) { c.beginPath(); c.arc(dots.xs[i], dots.ys[i], r * 1.12, 0, 6.2832); c.fill(); }
      else c.fillRect(dots.xs[i] - r, dots.ys[i] - r, r * 2, r * 2);
    }
    c.globalAlpha = 1;
  }

  // labels: preferred side first, then the other sides, never on top of one already placed
  function place() {
    var st = stage.getBoundingClientRect(), placed = [];
    function fits(b) { return b.l >= 4 && b.r <= st.width - 4 && b.t >= 4 && b.b <= st.height - 4 && !placed.some(function (q) { return b.l < q.r + 3 && q.l < b.r + 3 && b.t < q.b + 3 && q.t < b.b + 3; }); }
    function rank(k) { return k === "kavala" ? 0 : k.indexOf("d:") === 0 ? 1 : 2; }
    var dirs = [[1, 0], [-1, 0], [0, -1], [0, 1], [1, -1], [-1, -1], [1, 1], [-1, 1]];
    Object.keys(labelNodes).sort(function (a, b) { return rank(a) - rank(b); }).forEach(function (k) {
      var e = labelNodes[k]; e.style.display = "";
      var w = e.offsetWidth, h = e.offsetHeight;
      var ax = parseFloat(e.style.left) / 100 * st.width, ay = parseFloat(e.style.top) / 100 * st.height;
      if (e.hasAttribute("data-fixed")) {
        var fx = +e.getAttribute("data-dx"), fy = +e.getAttribute("data-dy");
        e.style.marginLeft = fx + "px"; e.style.marginTop = fy + "px";
        placed.push({ l: ax + fx - w / 2, r: ax + fx + w / 2, t: ay + fy - h / 2, b: ay + fy + h / 2 }); return;
      }
      var pref = e.getAttribute("data-pref"), g = k.indexOf("d:") === 0 ? 12 : 8;
      var cand = (pref ? [pref.split(",").map(Number)] : []).concat(dirs), gaps = [g, g + 10, g + 22];
      for (var gi = 0; gi < gaps.length; gi++) for (var ci = 0; ci < cand.length; ci++) {
        var o = cand[ci], gg = gaps[gi], dx = o[0] * (w / 2 + gg), dy = o[1] * (h / 2 + gg * 0.6);
        var bx = { l: ax + dx - w / 2, r: ax + dx + w / 2, t: ay + dy - h / 2, b: ay + dy + h / 2 };
        if (fits(bx)) { e.style.marginLeft = dx + "px"; e.style.marginTop = dy + "px"; placed.push(bx); return; }
      }
      e.style.display = "none";
    });
  }
  function makeLabels() {
    labelsEl.textContent = ""; labelNodes = {};
    var h = L.hubs, m = mode === "mobile";
    function add(key, cls, text, p) {
      var e = document.createElement("div"); e.className = "rm-lb " + cls; e.textContent = text;
      e.style.left = (p[0] / L.W * 100) + "%"; e.style.top = (p[1] / L.H * 100) + "%";
      labelsEl.appendChild(e); labelNodes[key] = e; return e;
    }
    function fixed(e, dx, dy) { e.setAttribute("data-fixed", ""); e.setAttribute("data-dx", dx); e.setAttribute("data-dy", dy); }
    fixed(add("kavala", "rm-lb-home", m ? "Kavala" : "Kavala · VCORE", h.kavala), m ? 34 : 70, m ? 30 : 22);
    var pref = { cork: [-1, 0], warsaw: [1, 0], heidelberg: [1, -0.3], france: [-1, 0], madrid: [0, 1], porto: [-1, 0], vienna: [1, -0.4], plovdiv: [0, -1], turkey: [1, 0], telaviv: [1, 0], cairo: [-1, 0], chania: [0, 1] };
    J.forEach(function (j, i) {
      var o = pref[j.to];
      if (m) { var mo = j.to === "porto" ? [0.6, -0.9] : o; fixed(add("d:" + j.to, "rm-lb-num", String(i + 1), h[j.to]), mo[0] * 15, mo[1] * 15); return; }
      add("d:" + j.to, "rm-lb-dest", j.c, h[j.to]).setAttribute("data-pref", o.join(","));
    });
    if (!m) L.ask.forEach(function (r) { add("a:" + r.cc, "rm-lb-dest", r.name, r.p); });
    requestAnimationFrame(place);
  }

  function posAt(r, s) {
    var c = r.cum, lo = 0, hi = c.length - 1;
    while (hi - lo > 1) { var mid = (lo + hi) >> 1; if (c[mid] < s) lo = mid; else hi = mid; }
    var t = (s - c[lo]) / ((c[hi] - c[lo]) || 1), a = r.pts[lo], b = r.pts[hi];
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, Math.atan2(b[1] - a[1], b[0] - a[0])];
  }
  function strokeTo(r, s0, s1) {
    var c = r.cum, started = false; ctx.beginPath();
    for (var q = 0; q < r.pts.length; q++) {
      if (c[q] < s0) continue; if (c[q] > s1) break;
      if (!started) { var a = posAt(r, s0); ctx.moveTo(a[0], a[1]); started = true; }
      ctx.lineTo(r.pts[q][0], r.pts[q][1]);
    }
    if (started) { var e = posAt(r, s1); ctx.lineTo(e[0], e[1]); ctx.stroke(); }
  }
  function parcel(x, y, ang, sz, alpha) {
    ctx.save(); ctx.globalAlpha = alpha; ctx.translate(x, y); ctx.rotate(ang);
    ctx.fillStyle = "rgba(245,203,92,.28)"; ctx.beginPath(); ctx.arc(0, 0, sz * 2.3, 0, 7); ctx.fill();
    ctx.fillStyle = "#f5cb5c"; ctx.strokeStyle = "#252323"; ctx.lineWidth = 1.3;
    ctx.fillRect(-sz, -sz * 0.8, sz * 2, sz * 1.6); ctx.strokeRect(-sz, -sz * 0.8, sz * 2, sz * 1.6);
    ctx.beginPath(); ctx.moveTo(0, -sz * 0.8); ctx.lineTo(0, sz * 0.8); ctx.stroke(); ctx.restore();
  }
  function ring(x, y, r, a, col) { ctx.strokeStyle = col; ctx.globalAlpha = a; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.stroke(); ctx.globalAlpha = 1; }

  function render(t) {
    ctx.clearRect(0, 0, L.W, L.H);
    var diag = Math.hypot(L.W, L.H), front = calm ? 1e9 : ease(clamp(t / 0.8, 0, 1)) * diag * 1.05;
    if (front >= diag) ctx.drawImage(base, 0, 0, L.W, L.H); else drawDots(ctx, front);
    var k = L.hubs.kavala, m = mode === "mobile";

    // requests coming in
    L.reqList.forEach(function (r) {
      if (!r.inside) return;
      var lt = t - r.start; if (lt < 0) return;
      var p = clamp(lt / 0.7, 0, 1), e = ease(p);
      ctx.strokeStyle = "rgba(78,86,104,.16)"; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(r.p[0], r.p[1]); ctx.lineTo(r.p[0] + (k[0] - r.p[0]) * e, r.p[1] + (k[1] - r.p[1]) * e); ctx.stroke();
      if (p < 1) { ctx.fillStyle = "#4E5668"; ctx.beginPath(); ctx.arc(r.p[0] + (k[0] - r.p[0]) * e, r.p[1] + (k[1] - r.p[1]) * e, 2, 0, 7); ctx.fill(); }
      var rad = (m ? 2.2 : 2.6) + Math.sqrt(r.n) * (m ? 1.6 : 2);
      ctx.fillStyle = "rgba(78,86,104,.85)"; ctx.beginPath(); ctx.arc(r.p[0], r.p[1], rad * clamp(lt * 3, 0, 1), 0, 7); ctx.fill();
      if (lt < 1.1) ring(r.p[0], r.p[1], rad + lt * 18, clamp(1 - lt / 1.1, 0, 1) * 0.8, "#4E5668");
    });

    // what people asked us to receive: dotted routes
    L.ask.forEach(function (r) {
      var lt = t - r.start; if (lt < 0) return;
      var dim = hl && hl !== "ask:" + r.cc, p = ease(clamp(lt / r.dur, 0, 1)), s = p * r.total;
      ctx.setLineDash([2, 4]); ctx.strokeStyle = dim ? "rgba(169,153,133,.18)" : "rgba(112,121,140,.62)"; ctx.lineWidth = 1.2; strokeTo(r, 0, s); ctx.setLineDash([]);
      ctx.fillStyle = "#F5F1ED"; ctx.strokeStyle = "#70798C"; ctx.lineWidth = 1.4;
      if (p >= 1) { ctx.beginPath(); ctx.arc(r.p[0], r.p[1], m ? 2.6 : 3.2, 0, 7); ctx.fill(); ctx.stroke(); }
      if (p < 1) { var a = posAt(r, s); parcel(a[0], a[1], a[2], m ? 2.6 : 3, 0.9); }
      else if (!calm && t > r.start + r.dur + 1) {
        var per = r.total / 45 + 4, ph = ((t - r.start - r.dur) / per + (r.start % 1)) % 1, b = posAt(r, ease(ph) * r.total);
        parcel(b[0], b[1], b[2], m ? 2.2 : 2.5, dim ? 0.1 : 0.6 * Math.sin(Math.PI * ph));
      }
    });

    // parcels we handled
    var lit = { kavala: 1 };
    ctx.lineCap = "round";
    routes.forEach(function (r) {
      var lt = t - r.start; if (lt < 0) return;
      var p = ease(clamp(lt / r.dur, 0, 1)), s = p * r.total, dim = hl && hl !== r.j.to;
      ctx.setLineDash(r.j.dash ? [4, 5] : []); ctx.strokeStyle = dim ? "rgba(78,86,104,.12)" : "rgba(78,86,104,.55)"; ctx.lineWidth = dim ? 1 : 1.6; strokeTo(r, 0, s); ctx.setLineDash([]);
      if (p < 1 && !dim) { ctx.strokeStyle = "#252323"; ctx.lineWidth = 2.2; strokeTo(r, Math.max(0, s - 90), s); }
      r.stopS.forEach(function (ss, q) { if (s >= ss - 1) lit[r.j.stops[q]] = 1; });
      if (p < 1) { var a = posAt(r, s); parcel(a[0], a[1], a[2], m ? 3.4 : 4, 1); }
      else {
        var card = regionCards[CARD_OF[r.j.to]];
        if (card && !card.classList.contains("is-lit")) card.classList.add("is-lit");
        var end = L.hubs[r.j.to], since = lt - r.dur;
        if (since < 1.4) ring(end[0], end[1], 5 + since * 22, clamp(1 - since / 1.4, 0, 1), "#d9a92c");
        if (!calm && t > r.start + r.dur + 0.8) {
          var per = r.total / 55 + 3, ph = ((t - r.start - r.dur) / per + (r.start % 1)) % 1, b = posAt(r, ease(ph) * r.total);
          parcel(b[0], b[1], b[2], m ? 2.6 : 3, dim ? 0.15 : 0.85 * Math.sin(Math.PI * ph));
        }
      }
    });
    Object.keys(lit).forEach(function (hk) {
      if (hk === "kavala") return;
      var p = L.hubs[hk], isDest = J.some(function (j) { return j.to === hk; });
      ctx.fillStyle = isDest ? "#252323" : "#F5F1ED"; ctx.strokeStyle = "#252323"; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(p[0], p[1], isDest ? (m ? 3.4 : 4) : (m ? 2.8 : 3.2), 0, 7); ctx.fill(); ctx.stroke();
    });
    var kp = calm ? 0 : (t % 2.4) / 2.4;
    ring(k[0], k[1], 8 + kp * 26, (1 - kp) * 0.9, "#d9a92c");
    ctx.fillStyle = "#f5cb5c"; ctx.strokeStyle = "#252323"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(k[0], k[1], m ? 6 : 7, 0, 7); ctx.fill(); ctx.stroke();

    Object.keys(labelNodes).forEach(function (key) {
      var e = labelNodes[key], on = false, r;
      if (key === "kavala") on = t > 0.15;
      else if (key.indexOf("a:") === 0) { r = L.ask.filter(function (x) { return x.cc === key.slice(2); })[0]; on = t > r.start + r.dur - 0.1; e.classList.toggle("dim", !!hl && hl !== "ask:" + r.cc); }
      else { r = routes.filter(function (x) { return x.j.to === key.slice(2); })[0]; on = t > r.start + r.dur - 0.1; e.classList.toggle("dim", !!hl && hl !== r.j.to); }
      e.classList.toggle("on", on);
    });
    var st = 0; STEPS.forEach(function (s, i) { if (t >= s.t) st = i; });
    if (capT && st !== lastStep) {
      lastStep = st; capN.textContent = st + 1; capK.textContent = STEPS[st].k;
      if (frozen !== null || calm) { capT.textContent = STEPS[st].x; capT.style.opacity = 1; }
      else { capT.style.opacity = 0; setTimeout(function () { capT.textContent = STEPS[lastStep].x; capT.style.opacity = 1; }, 180); }
    }
  }

  function now() { return frozen !== null ? frozen : (t0 === null ? 0 : (performance.now() - t0) / 1000); }
  function loop() { raf = 0; if (!visible) return; render(calm ? T_END : now()); if (!calm) raf = requestAnimationFrame(loop); }
  function kick() { if (D && visible && !raf) raf = requestAnimationFrame(loop); }
  function start() { if (t0 === null) t0 = performance.now(); kick(); }

  function init() {
    D = window.VCORE_ROUTE_MAP; if (!D) return;
    build();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { if (L) requestAnimationFrame(place); });
    var replay = document.getElementById("rm-replay");
    if (replay) { if (calm) replay.hidden = true; else replay.addEventListener("click", function () { t0 = performance.now(); lastStep = -1; kick(); }); }
    document.querySelectorAll(".rm-scope [data-to]").forEach(function (c) {
      c.addEventListener("mouseenter", function () { hl = c.getAttribute("data-to"); kick(); });
      c.addEventListener("mouseleave", function () { hl = null; kick(); });
    });
    var w = window.innerWidth;
    window.addEventListener("resize", function () {
      if (window.innerWidth === w) return; w = window.innerWidth;
      var m = w < 700 ? "mobile" : "desktop";
      if (m !== mode) build(); else requestAnimationFrame(place);
      if (calm || frozen !== null) render(calm ? T_END : frozen);
    });
    if (window.gsap && window.ScrollTrigger) {
      gsap.registerPlugin(ScrollTrigger);
      ScrollTrigger.create({ trigger: stage, start: "top 70%", once: true, onEnter: start });
    } else start();
    // the data may arrive after the map is already on screen
    if (stage.getBoundingClientRect().top < window.innerHeight * 0.7) start();
    if (calm) { t0 = 0; render(T_END); }
    kick();
    window.__rmSetP = function (p) { frozen = p * T_END * 1.6; visible = true; render(frozen); };
    window.__rmReady = true;
  }

  // run the drawing loop only while the map is on screen
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(function (es) { visible = es[0].isIntersecting; if (visible) kick(); }, { rootMargin: "100px 0px" }).observe(stage);
  } else visible = true;

  // load the map data only when the section gets close
  var loaded = false;
  function load() {
    if (loaded) return; loaded = true;
    var s = document.createElement("script"); s.src = dataSrc; s.async = true; s.onload = init; document.head.appendChild(s);
  }
  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (es) { if (es[0].isIntersecting) { io.disconnect(); load(); } }, { rootMargin: "1200px 0px" });
    io.observe(stage);
  } else load();
})();
