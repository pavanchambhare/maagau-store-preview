/* ============================================================
   MAAGAU PDP — interactions
   Works both in the local preview and inside Shopify.
   No dependencies. Safe to load with `defer`.
   ============================================================ */
(function () {
  'use strict';

  // Shopify gives prices in paise, the local preview in rupees.
  // The buy box sets data-divisor="100" on Shopify, nothing in the preview.
  function inr(p, divisor) {
    var n = Number(p) / (divisor || 1);
    return '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: 0 });
  }

  /* ---------- gallery ------------------------------------- */
  function initGallery(root) {
    var stage = root.querySelector('[data-mg-stage-img]');
    var thumbs = Array.prototype.slice.call(root.querySelectorAll('[data-mg-thumb]'));
    if (!stage || !thumbs.length) return;
    var i = 0;

    function show(n) {
      i = (n + thumbs.length) % thumbs.length;
      var t = thumbs[i];
      stage.src = t.dataset.full || t.querySelector('img').src;
      stage.alt = t.querySelector('img').alt || '';
      thumbs.forEach(function (x) { x.setAttribute('aria-current', 'false'); });
      t.setAttribute('aria-current', 'true');
    }

    thumbs.forEach(function (t, n) {
      t.addEventListener('click', function () { show(n); });
    });
    var prev = root.querySelector('[data-mg-prev]');
    var next = root.querySelector('[data-mg-next]');
    if (prev) prev.addEventListener('click', function () { show(i - 1); });
    if (next) next.addEventListener('click', function () { show(i + 1); });
    show(0);
  }

  /* ---------- single-select button groups ------------------ */
  function initGroup(group) {
    var btns = Array.prototype.slice.call(group.querySelectorAll('[aria-pressed]'));
    btns.forEach(function (b) {
      b.addEventListener('click', function () {
        btns.forEach(function (x) { x.setAttribute('aria-pressed', 'false'); });
        b.setAttribute('aria-pressed', 'true');
        var detail = {};
        Object.keys(b.dataset).forEach(function (k) { detail[k] = b.dataset[k]; });
        var nameEl = b.querySelector('.name');
        if (nameEl) detail.variantName = nameEl.textContent.trim();
        var imgEl = b.querySelector('img');
        if (imgEl) detail.image = imgEl.getAttribute('src');
        group.dispatchEvent(new CustomEvent('mg:change', { bubbles: true, detail: detail }));
      });
    });
  }

  /* ---------- price + variant + tier wiring ---------------- */
  function initBuyBox(box) {
    var priceNow = box.querySelector('[data-mg-price]');
    var priceMrp = box.querySelector('[data-mg-mrp]');
    var priceOff = box.querySelector('[data-mg-off]');
    var idInput  = box.querySelector('[data-mg-variant-id]');
    var qtyInput = box.querySelector('[data-mg-qty]');
    var stickyP  = document.querySelector('[data-mg-sticky-price]');
    var stickyM  = document.querySelector('[data-mg-sticky-mrp]');

    var div = +(box.dataset.divisor || 1);
    var tiers = Array.prototype.slice.call(box.querySelectorAll('[data-mg-tiers] [data-qty]'));

    // disc is the selected tier's percentage off the variant price, so a tier
    // keeps working when the shopper switches to a differently priced variant.
    var state = { price: 0, mrp: 0, qty: 1, disc: 0,
                  variantId: '', variantName: '', image: '' };

    // remember which variant is selected, so the cart adds the right one
    function useVariant(el) {
      if (!el) return;
      state.price = +el.dataset.price;
      state.mrp = +(el.dataset.mrp || el.dataset.price);
      state.variantId = el.dataset.variantId || '';
      var nm = el.querySelector('.name');
      state.variantName = nm ? nm.textContent.trim() : '';
      var im = el.querySelector('img');
      state.image = im ? im.getAttribute('src') : '';
    }

    function unitFor(discount) {
      return Math.round(state.price * (1 - (discount || 0) / 100));
    }

    // keep each tier card's own numbers in step with the selected variant
    function renderTiers() {
      tiers.forEach(function (t) {
        var q = +t.dataset.qty;
        var unit = unitFor(+t.dataset.discount);
        var lineTotal = unit * q;
        var lineMrp = state.mrp * q;
        var saves = lineMrp > lineTotal;

        var per = t.querySelector('.per');
        if (per) per.textContent = inr(unit, div) + ' / item';

        var s = t.querySelector('.right s');
        if (s) { s.textContent = inr(lineMrp, div); s.hidden = !saves; }

        var b = t.querySelector('.right b');
        if (b) b.textContent = inr(lineTotal, div);

        var sv = t.querySelector('.right .save');
        if (sv) {
          sv.hidden = !saves;
          if (saves) sv.textContent = 'Save ' + Math.round((1 - lineTotal / lineMrp) * 100) + '%';
        }
      });
    }

    function render() {
      var total = unitFor(state.disc) * state.qty;
      var mrpTotal = state.mrp * state.qty;
      if (priceNow) priceNow.textContent = inr(total, div);
      if (priceMrp) priceMrp.textContent = inr(mrpTotal, div);
      if (priceOff) {
        priceOff.hidden = !(mrpTotal > total);
        if (mrpTotal > total) {
          priceOff.textContent = Math.round((1 - total / mrpTotal) * 100) + '% OFF';
        }
      }
      if (stickyP) stickyP.textContent = inr(total, div);
      if (stickyM) stickyM.textContent = inr(mrpTotal, div);
      if (qtyInput) qtyInput.value = state.qty;

      // publish the live selection so mg-cart.js adds exactly what is shown
      var title = box.querySelector('.mg-title');
      box.dataset.liveTitle   = title ? title.textContent.trim() : 'EMS Body Toning Belt';
      box.dataset.liveId      = state.variantId || ('belt-' + (state.variantName || 'default'));
      box.dataset.liveVariant = state.variantName || 'Belt only';
      box.dataset.livePrice   = unitFor(state.disc) / div;
      box.dataset.liveMrp     = state.mrp / div;
      box.dataset.liveQty     = state.qty;
      box.dataset.liveImage   = state.image || '';
    }

    // variant buttons carry data-price / data-mrp / data-variant-id,
    // tier buttons carry data-qty / data-discount
    box.addEventListener('mg:change', function (e) {
      var d = e.detail || {};
      if (d.price) {
        state.price = +d.price;
        state.mrp = +(d.mrp || d.price);
        state.variantId = d.variantId || state.variantId;
        state.variantName = d.variantName || state.variantName;
        state.image = d.image || state.image;
      }
      if (d.variantId && idInput) idInput.value = d.variantId;
      if (d.qty) {
        state.qty = +d.qty;
        state.disc = +(d.discount || 0);
      }
      renderTiers();
      render();
    });

    // seed from the currently selected controls
    useVariant(box.querySelector('[data-mg-variants] [aria-pressed="true"]'));
    var t = box.querySelector('[data-mg-tiers] [aria-pressed="true"]');
    if (t) { state.qty = +t.dataset.qty; state.disc = +(t.dataset.discount || 0); }
    renderTiers();
    render();
  }

  /* ---------- marquee: duplicate the track for a seamless loop */
  function initMarquee(m) {
    var track = m.querySelector('.track');
    if (!track || track.dataset.cloned) return;
    track.innerHTML += track.innerHTML;
    track.dataset.cloned = '1';
  }

  /* ---------- boot ----------------------------------------- */
  function boot() {
    document.querySelectorAll('[data-mg-gallery]').forEach(initGallery);
    document.querySelectorAll('[data-mg-group]').forEach(initGroup);
    document.querySelectorAll('[data-mg-buybox]').forEach(initBuyBox);
    document.querySelectorAll('.mg-marquee').forEach(initMarquee);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  // Shopify theme editor re-renders sections; re-boot when it does.
  document.addEventListener('shopify:section:load', boot);
})();
