/* ============================================================
   MAAGAU — site motion + interactions
   No dependencies. Load with `defer`.
   Everything checks prefers-reduced-motion and degrades safely:
   if this file never runs, the page is still readable and usable.
   ============================================================ */
(function () {
  'use strict';

  var REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var $  = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  /* ---------- reveal on scroll ---------------------------- */
  function initReveal() {
    var els = $$('[data-reveal]');
    if (!els.length) return;

    // stagger children get their index as a custom property
    $$('[data-stagger]').forEach(function (g) {
      Array.prototype.forEach.call(g.children, function (c, i) {
        c.style.setProperty('--i', i);
      });
    });

    if (REDUCED || !('IntersectionObserver' in window)) {
      els.forEach(function (e) { e.classList.add('is-in'); });
      return;
    }

    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        en.target.classList.add('is-in');
        io.unobserve(en.target);
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });

    els.forEach(function (e) { io.observe(e); });
  }

  /* ---------- number counters ----------------------------- */
  function initCounters() {
    var els = $$('.mg-count[data-to]');
    if (!els.length) return;

    function run(el) {
      var to = parseFloat(el.dataset.to);
      var dec = (el.dataset.decimals | 0);
      var prefix = el.dataset.prefix || '';
      var suffix = el.dataset.suffix || '';
      var fmt = function (n) {
        return prefix + n.toLocaleString('en-IN', {
          minimumFractionDigits: dec, maximumFractionDigits: dec
        }) + suffix;
      };
      if (REDUCED) { el.textContent = fmt(to); return; }

      var dur = 1400, t0 = null;
      function step(t) {
        if (t0 === null) t0 = t;
        var p = Math.min((t - t0) / dur, 1);
        var e = 1 - Math.pow(1 - p, 3);          // easeOutCubic
        el.textContent = fmt(to * e);
        if (p < 1) requestAnimationFrame(step);
        else el.textContent = fmt(to);
      }
      requestAnimationFrame(step);
    }

    if (!('IntersectionObserver' in window)) { els.forEach(run); return; }
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (en) {
        if (!en.isIntersecting) return;
        run(en.target);
        io.unobserve(en.target);
      });
    }, { threshold: 0.5 });
    els.forEach(function (e) { io.observe(e); });
  }

  /* ---------- sticky header ------------------------------- */
  function initHeader() {
    var h = $('.mg-header');
    if (!h) return;
    var tick = false;
    function onScroll() {
      if (tick) return;
      tick = true;
      requestAnimationFrame(function () {
        h.classList.toggle('is-stuck', window.scrollY > 10);
        tick = false;
      });
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  /* ---------- mobile drawer ------------------------------- */
  function initDrawer() {
    var drawer = $('[data-mg-drawer]');
    var scrim = $('[data-mg-scrim]');
    if (!drawer || !scrim) return;
    var last = null;

    function open() {
      last = document.activeElement;
      drawer.classList.add('is-open');
      scrim.classList.add('is-open');
      drawer.removeAttribute('inert');
      document.body.style.overflow = 'hidden';
      var f = drawer.querySelector('a,button');
      if (f) f.focus();
    }
    function close() {
      drawer.classList.remove('is-open');
      scrim.classList.remove('is-open');
      drawer.setAttribute('inert', '');
      document.body.style.overflow = '';
      if (last) last.focus();
    }

    drawer.setAttribute('inert', '');
    $$('[data-mg-drawer-open]').forEach(function (b) { b.addEventListener('click', open); });
    $$('[data-mg-drawer-close]').forEach(function (b) { b.addEventListener('click', close); });
    scrim.addEventListener('click', close);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && drawer.classList.contains('is-open')) close();
    });
    $$('a', drawer).forEach(function (a) { a.addEventListener('click', close); });
  }

  /* ---------- hero slider --------------------------------- */
  function initHero(hero) {
    var slides = $$('.mg-slide', hero);
    if (slides.length < 1) return;
    var dotWrap = $('.mg-hero-dots', hero);
    var i = 0, timer = null;
    var DELAY = parseInt(hero.dataset.interval || '6000', 10);

    var dots = slides.map(function (_, n) {
      if (!dotWrap) return null;
      var b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('aria-label', 'Go to slide ' + (n + 1));
      b.addEventListener('click', function () { go(n); rest(); });
      dotWrap.appendChild(b);
      return b;
    });

    function go(n) {
      i = (n + slides.length) % slides.length;
      slides.forEach(function (s, k) {
        s.classList.toggle('is-active', k === i);
        s.setAttribute('aria-hidden', k === i ? 'false' : 'true');
      });
      dots.forEach(function (d, k) {
        if (d) d.setAttribute('aria-current', k === i ? 'true' : 'false');
      });
    }
    function next() { go(i + 1); }
    function rest() { stop(); start(); }
    function start() {
      if (REDUCED || slides.length < 2) return;
      timer = setInterval(next, DELAY);
    }
    function stop() { if (timer) clearInterval(timer); timer = null; }

    var p = $('.mg-hero-arrow.prev', hero), n = $('.mg-hero-arrow.next', hero);
    if (p) p.addEventListener('click', function () { go(i - 1); rest(); });
    if (n) n.addEventListener('click', function () { go(i + 1); rest(); });

    hero.addEventListener('mouseenter', stop);
    hero.addEventListener('mouseleave', start);
    hero.addEventListener('focusin', stop);
    document.addEventListener('visibilitychange', function () {
      document.hidden ? stop() : start();
    });

    // swipe
    var x0 = null;
    hero.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; stop(); }, { passive: true });
    hero.addEventListener('touchend', function (e) {
      if (x0 === null) return;
      var dx = e.changedTouches[0].clientX - x0;
      if (Math.abs(dx) > 45) go(i + (dx < 0 ? 1 : -1));
      x0 = null; start();
    });

    go(0);
    start();
  }

  /* ---------- tabs ---------------------------------------- */
  function initTabs(wrap) {
    var tabs = $$('[role="tab"]', wrap);
    var panels = $$('[role="tabpanel"]', wrap);
    if (!tabs.length) return;

    function select(n) {
      tabs.forEach(function (t, k) {
        t.setAttribute('aria-selected', k === n ? 'true' : 'false');
        t.tabIndex = k === n ? 0 : -1;
      });
      panels.forEach(function (p, k) { p.hidden = k !== n; });
    }
    tabs.forEach(function (t, n) {
      t.addEventListener('click', function () { select(n); });
      t.addEventListener('keydown', function (e) {
        var d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (!d) return;
        e.preventDefault();
        var k = (n + d + tabs.length) % tabs.length;
        tabs[k].focus(); select(k);
      });
    });
    select(0);
  }

  /* ---------- horizontal carousels ------------------------ */
  function initCarousel(wrap) {
    var rail = $('[data-mg-rail]', wrap);
    if (!rail) return;
    function by(dir) {
      var card = rail.firstElementChild;
      var w = card ? card.getBoundingClientRect().width + 18 : rail.clientWidth * 0.8;
      rail.scrollBy({ left: dir * w, behavior: REDUCED ? 'auto' : 'smooth' });
    }
    var p = $('[data-mg-rail-prev]', wrap), n = $('[data-mg-rail-next]', wrap);
    if (p) p.addEventListener('click', function () { by(-1); });
    if (n) n.addEventListener('click', function () { by(1); });
    rail.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowRight') { e.preventDefault(); by(1); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); by(-1); }
    });
  }

  /* ---------- toast --------------------------------------- */
  /* Add-to-cart lives in mg-cart.js; this is just the message strip. */
  var toastTimer = null;
  function toast(msg) {
    var t = $('[data-mg-toast]');
    if (!t) return;
    $('[data-mg-toast-text]', t).textContent = msg;
    t.classList.add('is-open');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('is-open'); }, 2600);
  }
  window.mgToast = toast;

  /* ---------- back to top --------------------------------- */
  function initTop() {
    var b = $('[data-mg-top]');
    if (!b) return;
    var tick = false;
    window.addEventListener('scroll', function () {
      if (tick) return;
      tick = true;
      requestAnimationFrame(function () {
        b.classList.toggle('is-on', window.scrollY > 700);
        tick = false;
      });
    }, { passive: true });
    b.addEventListener('click', function () {
      window.scrollTo({ top: 0, behavior: REDUCED ? 'auto' : 'smooth' });
    });
  }

  /* ---------- images fade in once decoded ----------------- */
  function initImages() {
    $$('img[loading="lazy"]').forEach(function (im) {
      if (im.complete) { im.classList.add('is-loaded'); return; }
      im.addEventListener('load', function () { im.classList.add('is-loaded'); }, { once: true });
    });
  }

  /* ---------- newsletter (static preview) ----------------- */
  function initForms() {
    $$('[data-mg-subscribe]').forEach(function (f) {
      f.addEventListener('submit', function (e) {
        e.preventDefault();
        var email = $('input[type="email"]', f);
        if (!email || !email.value) return;
        f.reset();
        toast('Thanks — we will be in touch.');
      });
    });
  }

  /* ---------- boot ---------------------------------------- */
  function boot() {
    initReveal();
    initCounters();
    initHeader();
    initDrawer();
    initTop();
    initImages();
    initForms();
    $$('[data-mg-hero]').forEach(initHero);
    $$('[data-mg-tabs]').forEach(initTabs);
    $$('[data-mg-carousel]').forEach(initCarousel);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
  document.addEventListener('shopify:section:load', boot);
})();
