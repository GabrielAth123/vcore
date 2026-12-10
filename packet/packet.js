(function () {
  "use strict";

  /* Mobile navigation toggle (same behaviour as the rest of the site) */
  var hamburger = document.getElementById("hamburger-btn");
  var mobileNav = document.getElementById("mobile-nav");

  if (hamburger && mobileNav) {
    hamburger.addEventListener("click", function () {
      var open = hamburger.classList.toggle("active");
      mobileNav.classList.toggle("active", open);
      document.body.classList.toggle("nav-open", open);
      hamburger.setAttribute("aria-expanded", String(open));
    });

    mobileNav.querySelectorAll("a").forEach(function (link) {
      link.addEventListener("click", function () {
        hamburger.classList.remove("active");
        mobileNav.classList.remove("active");
        document.body.classList.remove("nav-open");
        hamburger.setAttribute("aria-expanded", "false");
      });
    });
  }

  /* Scroll reveal engine, built for this page.
     Adds .is-visible once an element crosses the viewport threshold,
     then stops observing it — a one-way reveal, not a replaying effect. */
  var revealTargets = document.querySelectorAll(".pk-reveal");

  if (!("IntersectionObserver" in window) || !revealTargets.length) {
    revealTargets.forEach(function (el) {
      el.classList.add("is-visible");
    });
  } else {
    var observer = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.2, rootMargin: "0px 0px -8% 0px" }
    );

    revealTargets.forEach(function (el) {
      observer.observe(el);
    });
  }

  /* Terms & Liability accordion. */
  var termsToggle = document.getElementById("termsToggle");
  var termsFullWrap = document.getElementById("termsFullWrap");

  if (termsToggle && termsFullWrap) {
    termsToggle.addEventListener("click", function () {
      var isOpen = termsFullWrap.classList.toggle("is-open");
      termsToggle.setAttribute("aria-expanded", isOpen ? "true" : "false");
      termsToggle.querySelector("span").textContent = isOpen
        ? "Hide full terms"
        : "Read full terms";
    });
  }

  /* Questionnaire submit.
     Sends the request to the same Cloudflare Worker as the homepage contact
     form. The Worker takes name, email, message and an optional subject, so
     every parcel field is packed into the message as labelled lines (name and
     email are not repeated there, the Worker already shows them). The form is
     only reset after the Worker confirms, so a failed send never looks like a
     success. */
  var form = document.getElementById("questionnaireForm");
  var toast = document.getElementById("questionnaireToast");
  var toastText = document.getElementById("questionnaireToastText");
  var submitBtn = document.getElementById("submitBtn");
  var toastTimer = null;
  var WORKER_URL = "https://contact-form-worker.simsonakos23.workers.dev/";
  var TEXT = {
    sending: "Sending your request...",
    sent: "Request sent. We will reply by email within 24 hours.",
    failed: "Sending failed. Please try again or email contact@vcore.gr"
  };

  function showToast(message, isError) {
    if (!toast) return;
    if (toastText) toastText.textContent = message;
    toast.classList.toggle("is-error", !!isError);
    toast.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toast.classList.add("hidden");
    }, isError ? 8000 : 6000);
  }

  /* querySelector, not form.elements[name]: form.elements.length is the
     control count, so the "length" field can't be read that way. */
  function field(name) {
    var el = form.querySelector('[name="' + name + '"]');
    if (el && el.type === "radio") el = form.querySelector('[name="' + name + '"]:checked');
    return el && el.value ? el.value.trim() : "";
  }

  /* Forward or pickup: the address is only asked (and required) when the
     parcel is forwarded. "Other" country shows a free text field. */
  var forwardBox = document.getElementById("forwardAddress");
  var countrySel = document.getElementById("country");
  var otherCountry = document.getElementById("otherCountry");
  var ADDRESS_FIELDS = ["streetName", "streetNumber", "country", "city", "postalCode"];

  function isPickup() {
    var r = form.querySelector('input[name="service"]:checked');
    return !!r && r.value === "pickup";
  }

  function syncDelivery() {
    var pickup = isPickup();
    if (forwardBox) forwardBox.hidden = pickup;
    ADDRESS_FIELDS.forEach(function (n) {
      var el = form.querySelector('[name="' + n + '"]');
      if (el) el.required = !pickup;
    });
    var other = !pickup && countrySel && countrySel.value === "Other";
    if (otherCountry) {
      otherCountry.hidden = !other;
      otherCountry.required = other;
    }
  }

  function countryName() {
    /* option values are English names, so a browser translation of the
       page never changes what reaches the email */
    var c = field("country");
    return c === "Other" ? (field("otherCountry") || "Other") : c;
  }

  function buildSubject() {
    var who = field("firstName") + " " + field("lastName");
    return isPickup()
      ? "Parcel request: " + who + " (pickup in Kavala)"
      : "Parcel request: " + who + ", " + countryName() + " (forward)";
  }

  function buildMessage() {
    var lines = [
      "Parcel request (vcore.gr/packet)",
      "",
      "Service: " + (isPickup() ? "Hold for pickup in Kavala" : "Forward to my address"),
      "Phone: " + field("phone")
    ];
    if (!isPickup()) {
      lines.push("Address: " + field("streetName") + " " + field("streetNumber") +
        ", " + field("postalCode") + " " + field("city") + ", " + countryName());
    }
    lines.push(
      "",
      "Contents: " + field("contents"),
      "Size: " + sizeText(),
      "Weight: " + (field("weight") ? field("weight") + " kg" : "-"),
      "Estimate shown: " + estimateText(),
      "",
      "Found us: " + field("heardFrom"),
      "Notes: " + (field("specialInstructions") || "-")
    );
    return lines.join("\n");
  }

  if (form) {
    form.querySelectorAll('input[name="service"]').forEach(function (r) {
      r.addEventListener("change", syncDelivery);
    });
    if (countrySel) countrySel.addEventListener("change", syncDelivery);
    form.addEventListener("reset", function () { setTimeout(syncDelivery, 0); });
    syncDelivery();
  }

  /* Package step: live cost estimate.
     Courier prices per size (Small, Medium, Large) are the ones in the
     parcel NocoDB table "Τιμές BOX NOW" (read 2026-12-02; Bulgaria updated
     2026-12-01). Change them here when that table changes. The size of a
     locker class is decided by the parcel height on a 60 x 45 cm base:
     8, 17 and 36 cm. Only the size sets the price: the weight is asked
     but does not change it (user's rule, 2026-12-02). Every other country
     gets no number: we confirm after measuring. */
  var FEE = 15;
  var EU21 = { small: 9, medium: 20, large: 25 };
  var PRICES = {
    "Austria": EU21, "Belgium": EU21, "Czechia": EU21, "Denmark": EU21,
    "Estonia": EU21, "Finland": EU21, "France": EU21, "Germany": EU21,
    "Hungary": EU21, "Ireland": EU21, "Italy": EU21, "Latvia": EU21,
    "Lithuania": EU21, "Luxembourg": EU21, "Netherlands": EU21, "Poland": EU21,
    "Portugal": EU21, "Romania": EU21, "Slovakia": EU21, "Spain": EU21,
    "Sweden": EU21,
    "Greece": { small: 3, medium: 5, large: 10, locker: true },
    "Cyprus": { small: 7, medium: 10, large: null, locker: true },
    "Bulgaria": { small: 7, medium: 10, large: 17, locker: true }
  };
  var SIZE_NAMES = { small: "Small", medium: "Medium", large: "Large", bigger: "Oversized / Not sure" };
  var dimEls = ["dimL", "dimW", "dimH"].map(function (id) { return document.getElementById(id); });
  var est = {
    ship: document.getElementById("pkShip"),
    shipLabel: document.getElementById("pkShipLabel"),
    total: document.getElementById("pkTotal"),
    note: document.getElementById("pkNote")
  };
  var lastEstimate = "-";

  function euro(n) { return "€" + n.toFixed(2); }

  function exactDims() {
    var v = dimEls.map(function (el) { return el ? parseFloat(el.value) : NaN; });
    return v.every(function (n) { return n > 0; }) ? v : null;
  }

  /* exact size, if given, picks the card: longest side up to 60 cm,
     middle side up to 45 cm, the smallest side is the height class */
  function sizeFromDims(d) {
    var s = d.slice().sort(function (a, b) { return b - a; });
    if (s[0] > 60 || s[1] > 45) return "bigger";
    if (s[2] <= 8) return "small";
    if (s[2] <= 17) return "medium";
    if (s[2] <= 36) return "large";
    return "bigger";
  }

  function sizeText() {
    var s = field("size");
    var d = exactDims();
    var out = s ? SIZE_NAMES[s] : "-";
    if (d) out += " (exact " + d.join(" x ") + " cm)";
    return out;
  }

  function estimateText() { return lastEstimate; }

  function show(label, ship, total, note) {
    if (!est.ship) return;
    est.shipLabel.textContent = label;
    est.ship.textContent = ship;
    est.total.textContent = total;
    est.note.textContent = note;
  }

  var CONFIRM = "We send you the exact shipping cost once your parcel arrives and we measure it.";

  function updateEstimate() {
    if (!est.ship) return;
    if (isPickup()) {
      lastEstimate = euro(FEE) + " (pickup in Kavala)";
      show("Shipping", "Not needed", euro(FEE), "You collect your parcel from our office in Kavala.");
      return;
    }
    var country = field("country");
    if (!country) {
      lastEstimate = "-";
      show("Shipping", "Choose your country", euro(FEE) + " + shipping", "Choose your country above to see an estimate.");
      return;
    }
    var name = countryName();
    var p = PRICES[country];
    if (!p) {
      lastEstimate = euro(FEE) + " + shipping to be confirmed";
      show("Shipping to " + name, "Confirmed on arrival", euro(FEE) + " + shipping", CONFIRM);
      return;
    }
    var size = field("size");
    var label = "Estimated shipping to " + name;
    var lo, hi;
    if (size) {
      lo = hi = size;
    } else {
      /* no size yet: small to medium, as in our replies */
      lo = "small";
      hi = "medium";
    }
    var a = lo === "bigger" ? null : p[lo];
    var b = hi === "bigger" ? null : p[hi];
    if (a == null || b == null) {
      lastEstimate = euro(FEE) + " + shipping to be confirmed";
      show(label, "Confirmed on arrival", euro(FEE) + " + shipping", CONFIRM);
      return;
    }
    if (a === b) {
      lastEstimate = euro(FEE + a) + " (handling " + FEE + " + shipping " + a + ")";
      show(label, euro(a), euro(FEE + a), "Estimate based on the size you chose. We confirm the final cost once your parcel arrives.");
    } else {
      lastEstimate = euro(FEE + a) + " to " + euro(FEE + b) + " (size not chosen)";
      show(label, euro(a) + " to " + euro(b), euro(FEE + a) + " to " + euro(FEE + b), "Choose a size to narrow the estimate. We confirm the final cost once your parcel arrives.");
    }
  }

  function onDims() {
    var d = exactDims();
    if (!d) { updateEstimate(); return; }
    var r = form.querySelector('input[name="size"][value="' + sizeFromDims(d) + '"]');
    if (r && !r.checked) {
      r.checked = true;
      r.dispatchEvent(new Event("change", { bubbles: true })); /* updates the estimate and opens the box */
    } else {
      updateEstimate();
    }
  }

  if (form) {
    form.addEventListener("change", updateEstimate);
    form.addEventListener("input", function (e) {
      if (dimEls.indexOf(e.target) > -1) onDims();
      else if (e.target.name === "weight" || e.target.name === "otherCountry") updateEstimate();
    });
    form.addEventListener("reset", function () { setTimeout(updateEstimate, 0); });
    updateEstimate();
  }

  /* Size cards: the box opens only when its size is selected, and closes
     when another size is chosen (user's rule 2026-12-02: no hover). The
     opening strip loads only when the size cards come near the screen. */
  (function () {
    if (!form) return;
    var reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
    var LAST = 13;
    var items = [].slice.call(form.querySelectorAll(".pk-size")).map(function (card) {
      var art = card.querySelector(".pk-box-real"), input = card.querySelector("input");
      var it = { art: art, input: input, f: 0, ready: false, timer: null };
      var url = art && art.getAttribute("data-sprite");
      it.load = function () {
        if (!url || it.loading) return;
        it.loading = true;
        var im = new Image();
        im.onload = function () {
          art.style.setProperty("--sprite", "url(" + url + ")");
          art.classList.add("is-sprite");
          it.ready = true;
          play(it);
        };
        im.src = url;
      };
      return it;
    });
    function play(it) {
      if (!it.art) return;
      if (!it.ready) { if (it.input.checked) it.load(); return; }
      var target = it.input.checked ? LAST : 0;
      clearInterval(it.timer);
      if (reduce) { it.f = target; it.art.style.setProperty("--f", it.f); return; }
      it.timer = setInterval(function () {
        if (it.f === target) { clearInterval(it.timer); return; }
        it.f += it.f < target ? 1 : -1;
        it.art.style.setProperty("--f", it.f);
      }, 36);
    }
    function all() { items.forEach(play); }
    form.addEventListener("change", function (e) { if (e.target.name === "size") all(); });
    form.addEventListener("reset", function () { setTimeout(all, 0); });
    var sec = form.querySelector(".pk-sizes");
    if (sec && "IntersectionObserver" in window) {
      var io = new IntersectionObserver(function (es) {
        if (es[0].isIntersecting) { items.forEach(function (i) { i.load(); }); io.disconnect(); }
      }, { rootMargin: "300px" });
      io.observe(sec);
    }
  })();

  if (form && toast) {
    form.addEventListener("reset", function () {
      var oldDone = document.getElementById("formSuccess");
      if (oldDone) oldDone.hidden = true;
    });
    form.addEventListener("submit", async function (e) {
      e.preventDefault();

      /* a field filled only with spaces counts as empty */
      form.querySelectorAll("input[required]:not([type=checkbox]):not([type=radio])").forEach(function (el) {
        el.value = el.value.trim();
      });
      var oldDone = document.getElementById("formSuccess");
      if (oldDone) oldDone.hidden = true;

      if (!form.reportValidity()) {
        return;
      }

      if (submitBtn) submitBtn.disabled = true;
      showToast(TEXT.sending, false);

      try {
        var res = await fetch(WORKER_URL, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: field("firstName") + " " + field("lastName"),
            email: field("email"),
            subject: buildSubject(),
            message: buildMessage()
          })
        });
        var result = await res.json();
        if (result && result.success) {
          /* the next steps panel below replaces the toast on success */
          clearTimeout(toastTimer);
          toast.classList.add("hidden");
          if (typeof gtag === "function") gtag("event", "generate_lead", {
            form: "parcel_request",
            service: isPickup() ? "pickup" : "forward",
            heard_from: field("heardFrom")
          });
          form.reset();
          /* next steps panel, so the customer knows what to expect */
          var done = document.getElementById("formSuccess");
          if (done) {
            done.hidden = false;
            done.focus();
          }
        } else {
          showToast(TEXT.failed, true);
        }
      } catch (err) {
        console.error("Parcel form error:", err);
        showToast(TEXT.failed, true);
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  }
})();

/* GSAP-driven motion layer. Everything above already works without JS
   (progressive enhancement) — this only adds motion on top when GSAP
   loaded successfully and the user hasn't asked for reduced motion. */
(function () {
  "use strict";

  if (typeof gsap === "undefined") return;

  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* Hero entrance — plays once on load, never re-triggers on scroll. */
  var heroTitle = document.querySelector(".pk-hero h1");
  var heroSub = document.querySelector(".pk-hero-sub");

  if (heroTitle && heroSub && !reduceMotion) {
    gsap.set([heroTitle, heroSub], { opacity: 0, y: 22 });
    gsap.to([heroTitle, heroSub], {
      opacity: 1,
      y: 0,
      duration: 0.9,
      ease: "power3.out",
      stagger: 0.12,
      delay: 0.1
    });
  } else if (heroTitle && heroSub) {
    /* reduced motion: the same entrance as a fade, nothing moves */
    gsap.fromTo([heroTitle, heroSub], { opacity: 0 }, { opacity: 1, duration: 0.9, ease: "power1.out", stagger: 0.12, delay: 0.1 });
  }

})();

/* Destinations section: the routes from Kavala draw themselves when the map
   scrolls into view and each region card lights up when its route arrives;
   the giant title rises on scroll.
   Needs GSAP with ScrollTrigger and DrawSVGPlugin; without them the section
   is simply shown complete. With reduced motion the routes and the cards
   light up one by one with a fade: nothing is drawn, grows or moves. */
(function () {
  "use strict";
  if (typeof gsap === "undefined" || typeof ScrollTrigger === "undefined" || typeof DrawSVGPlugin === "undefined") return;
  var calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  gsap.registerPlugin(ScrollTrigger, DrawSVGPlugin);

  var cards = document.querySelectorAll(".pk-regions .pk-region");

  document.querySelectorAll(".pk-hub-map").forEach(function (svg) {
    var land = svg.querySelector(".pk-map-land");
    var center = svg.querySelectorAll(".pk-hub-center, .pk-hub-center-ring");
    var centerLabel = svg.querySelector(".pk-hub-center-label");
    var tl = gsap.timeline({ scrollTrigger: { trigger: svg, start: "top 75%", once: true } });

    tl.from(land, { opacity: 0, duration: 0.9, ease: "power2.out" }, 0)
      .from(center, calm ? { opacity: 0, duration: 0.6, ease: "power1.out" } : { scale: 0, transformOrigin: "50% 50%", duration: 0.6, ease: "back.out(2)" }, 0.25)
      .from(centerLabel, calm ? { opacity: 0, duration: 0.5, ease: "power1.out" } : { opacity: 0, y: 10, duration: 0.5, ease: "power2.out" }, 0.4);

    svg.querySelectorAll(".pk-hub-route").forEach(function (route, i) {
      var id = route.getAttribute("data-route");
      var card = cards[parseInt(route.getAttribute("data-card"), 10)];
      var node = svg.querySelector('.pk-hub-node[data-route="' + id + '"]');
      var label = svg.querySelector('.pk-hub-label[data-route="' + id + '"]');
      var start = 0.7 + i * 0.42;
      var arrive = start + 1.15;
      tl.fromTo(route, calm ? { opacity: 0 } : { drawSVG: "0%" }, calm ? { opacity: 1, duration: 1.2, ease: "power1.inOut" } : { drawSVG: "100%", duration: 1.2, ease: "power2.inOut" }, start)
        .from(node, calm ? { opacity: 0, duration: 0.45, ease: "power1.out" } : { scale: 0, transformOrigin: "50% 50%", duration: 0.45, ease: "back.out(3)" }, arrive)
        .from(label, calm ? { opacity: 0, duration: 0.5, ease: "power1.out" } : { opacity: 0, y: 8, duration: 0.5, ease: "power2.out" }, arrive)
        .call(function () {
          // only the map that is actually on screen lights the cards
          if (svg.getBoundingClientRect().width > 0 && card) card.classList.add("is-lit");
        }, null, arrive);
    });
  });

  if (calm) return; /* the giant title stays in place */
  document.querySelectorAll(".pk-xl-split").forEach(function (row) {
    var word = row.querySelector(".pk-xl-word");
    gsap.from(word, { yPercent: 105, opacity: 0, duration: 1.3, ease: "expo.out", scrollTrigger: { trigger: row, start: "top 88%" } });
  });
})();

/* Shop Anywhere in Greece: only the photos move (parallax inside each card, like vo.js data-image-parallax); cards and text are always visible. */
(function(){
  'use strict';
  if (!window.gsap || !window.ScrollTrigger || !window.matchMedia) return;
  gsap.registerPlugin(ScrollTrigger);
  var calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var isTouch = window.matchMedia('(hover: none)').matches;

  /* ---------- B: parallax inside each photo card ---------- */
  if (!calm && !isTouch) document.querySelectorAll('[data-nx-parallax]').forEach(function(card){
    var img = card.querySelector('img');
    gsap.set(img, { height: '125%' });
    gsap.timeline({ scrollTrigger: { trigger: card, start: 'top bottom', end: 'bottom 0', scrub: .3 } })
      .fromTo(img, { yPercent: -20 }, { yPercent: 0, ease: 'none' });
  });

})();

/* FAQ: category cards show one group; closed groups stay findable (hidden="until-found") */
(function(){
  var sec=document.querySelector('.nx-faq'); if(!sec) return;
  var cards=[].slice.call(sec.querySelectorAll('.nx-cat')), groups=[].slice.call(sec.querySelectorAll('.nx-faq__group'));
  sec.classList.add('nx-faq--js');
  function show(id){
    groups.forEach(function(g){ if(g.id===id){g.removeAttribute('hidden');} else {g.setAttribute('hidden','until-found');} });
    cards.forEach(function(c){ c.setAttribute('aria-current', c.dataset.group===id ? 'true':'false'); });
  }
  cards.forEach(function(c){ c.addEventListener('click',function(e){ e.preventDefault(); show(c.dataset.group); }); });
  groups.forEach(function(g){ g.addEventListener('beforematch',function(){ show(g.id); }); });
  var h=location.hash.slice(1); show(groups.some(function(g){return g.id===h;}) ? h : groups[0].id);
})();

/* Live parcel label: mirrors the form and the estimate; steps jump to their section */
(function(){
  var form=document.getElementById('questionnaireForm'), label=document.getElementById('pkLabel'); if(!form||!label) return;
  var mbar=document.getElementById('pkMbar'), mbtn=mbar.querySelector('button');
  var sections=[].slice.call(form.querySelectorAll('.form-section'));
  var steps=[].slice.call(label.querySelectorAll('[data-step]'));
  var SIZE={small:'Small',medium:'Medium',large:'Large',bigger:'Oversized'};
  function q(n){return form.elements[n];}
  function val(n){var e=q(n); if(!e) return ''; if(e.length!==undefined&&!e.tagName){for(var i=0;i<e.length;i++) if(e[i].checked) return e[i].value; return '';} return (e.value||'').trim();}
  function L(k){return label.querySelector('[data-l="'+k+'"]')||mbar.querySelector('[data-l="'+k+'"]');}
  function put(k,text,empty){var el=L(k); if(!el) return; var t=text||empty||''; if(el.textContent!==t){el.textContent=t; if(text){el.classList.remove('is-new'); void el.offsetWidth; el.classList.add('is-new');}} el.classList.toggle('is-empty',!text);}
  function countryName(){var s=q('country'); if(!s||!s.value) return ''; if(s.value==='other') return val('otherCountry'); return s.options[s.selectedIndex].text.trim();}
  function update(){
    var pickup=val('service')==='pickup';
    put('svc',pickup?'Hold in Kavala':'Forward');
    put('tok',pickup?'For':'To');
    var name=(val('firstName')+' '+val('lastName')).trim();
    put('name',name,'Your name');
    if(pickup){put('addr1',''); put('addr2','Collect at VCORE, Kavala'); L('addr2').classList.remove('is-empty'); put('country','Greece');}
    else{
      put('addr1',(val('streetName')+' '+val('streetNumber')).trim());
      put('addr2',(val('postalCode')+' '+val('city')).trim());
      put('country',countryName(),'Country');
    }
    var sz=val('size'), dims=[val('dimL'),val('dimW'),val('dimH')];
    var szt=SIZE[sz]||''; if(dims[0]&&dims[1]&&dims[2]) szt=(szt?szt+', ':'')+dims.join(' × ')+' cm';
    put('size',szt,'Not set');
    put('weight',val('weight')?val('weight')+' kg':'','Not set');
    put('contents',val('contents'),'Not set');
    var tot=document.getElementById('pkTotal'); var t=tot?tot.textContent.trim():'';
    L('total').textContent=t; L('total2').textContent=t;
    var sh=document.getElementById('pkShip'), shl=document.getElementById('pkShipLabel'), nt=document.getElementById('pkNote');
    if(sh) L('ship').textContent=sh.textContent.trim(); if(shl) L('shipk').textContent=shl.textContent.trim(); if(nt) L('note').textContent=nt.textContent.trim();
    var mini=[SIZE[sz],pickup?'Pickup in Kavala':countryName()].filter(Boolean).join(' · ');
    L('mini').textContent=mini||'Your parcel';
    sections.forEach(function(s,i){
      var req=[].slice.call(s.querySelectorAll('[required]')).filter(function(e){return !e.disabled&&e.offsetParent!==null;});
      var done=req.length?req.every(function(e){return e.checkValidity();}):false;
      if(i===3&&!req.length) done=true;
      if(steps[i]) steps[i].classList.toggle('is-done',done);
    });
  }
  form.addEventListener('input',function(){setTimeout(update,0);});
  form.addEventListener('change',function(){setTimeout(update,0);});
  steps.forEach(function(a){a.addEventListener('click',function(e){e.preventDefault(); var s=sections[+a.dataset.step]; if(!s) return; label.classList.remove('is-open'); mbtn.setAttribute('aria-expanded','false'); s.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'start'}); var f=s.querySelector('input:not([type=hidden]),select,textarea'); if(f) setTimeout(function(){f.focus({preventScroll:true});},500);});});
  if('IntersectionObserver' in window){
    var cur=new IntersectionObserver(function(es){es.forEach(function(en){if(en.isIntersecting){var i=sections.indexOf(en.target); steps.forEach(function(a,j){a.classList.toggle('is-current',j===i);});}});},{rootMargin:'-40% 0px -55% 0px'});
    sections.forEach(function(s){cur.observe(s);});
    var vis=new IntersectionObserver(function(es){es.forEach(function(en){mbar.hidden=!en.isIntersecting; if(!en.isIntersecting) label.classList.remove('is-open');});});
    vis.observe(form);
  }
  mbtn.addEventListener('click',function(){var o=label.classList.toggle('is-open'); mbtn.setAttribute('aria-expanded',o?'true':'false');});
  label.querySelector('.pk-label__close').addEventListener('click',function(){label.classList.remove('is-open'); mbtn.setAttribute('aria-expanded','false'); mbtn.focus();});
  update();
})();
