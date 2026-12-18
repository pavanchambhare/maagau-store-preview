/* ============================================================
   MAAGAU — cart engine
   ------------------------------------------------------------
   Runs in two modes, decided at load time:

   SHOPIFY MODE  — when window.Shopify exists (i.e. the real store).
                   Talks to Shopify's own AJAX Cart API:
                   /cart/add.js, /cart/change.js, /cart.js
                   Checkout hands off to Shopify's hosted checkout,
                   which is what actually takes the payment.

   DEMO MODE     — the static preview. Keeps the cart in
                   localStorage so a client can click through the
                   whole flow. No money moves; the checkout page
                   says so plainly.

   The markup and the drawer are identical in both modes, so the
   preview you approve is the one that ships.
   ============================================================ */
(function () {
  'use strict';

  var SHOPIFY = typeof window.Shopify !== 'undefined' && !!window.Shopify.routes;
  var KEY = 'mg_cart_v1';
  var FREE_SHIP = 499;          // free shipping threshold, in rupees

  var $  = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  function inr(n) {
    return '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 });
  }

  /* ---------- storage (demo mode) ------------------------- */
  function readLocal() {
    try { return JSON.parse(localStorage.getItem(KEY)) || { items: [] }; }
    catch (e) { return { items: [] }; }
  }
  function writeLocal(cart) {
    try { localStorage.setItem(KEY, JSON.stringify(cart)); } catch (e) {}
  }

  /* ---------- normalised cart shape ----------------------- */
  // { items:[{key,id,title,variant,price,mrp,qty,image,url}], subtotal, mrpTotal, count }
  function totals(cart) {
    var sub = 0, mrp = 0, n = 0;
    cart.items.forEach(function (i) {
      sub += i.price * i.qty;
      mrp += (i.mrp || i.price) * i.qty;
      n += i.qty;
    });
    cart.subtotal = sub; cart.mrpTotal = mrp; cart.count = n;
    return cart;
  }

  function fromShopify(sc) {
    return totals({
      items: (sc.items || []).map(function (i) {
        return {
          key: i.key, id: i.variant_id, title: i.product_title,
          variant: i.variant_title && i.variant_title !== 'Default Title' ? i.variant_title : '',
          price: i.price / 100,
          mrp: i.original_price ? i.original_price / 100 : i.price / 100,
          qty: i.quantity,
          image: i.image || '',
          url: i.url || ''
        };
      })
    });
  }

  /* ---------- the store ----------------------------------- */
  var cart = totals(SHOPIFY ? { items: [] } : readLocal());
  var listeners = [];
  function emit() { listeners.forEach(function (f) { f(cart); }); }

  function sync() {
    if (!SHOPIFY) { writeLocal({ items: cart.items }); totals(cart); emit(); return Promise.resolve(cart); }
    return fetch(window.Shopify.routes.root + 'cart.js', { headers: { 'Accept': 'application/json' } })
      .then(function (r) { return r.json(); })
      .then(function (sc) { cart = fromShopify(sc); emit(); return cart; });
  }

  function add(item) {
    if (SHOPIFY) {
      return fetch(window.Shopify.routes.root + 'cart/add.js', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify({ items: [{ id: item.id, quantity: item.qty || 1 }] })
      }).then(function (r) {
        if (!r.ok) return r.json().then(function (e) { throw new Error(e.description || 'Could not add to cart'); });
        return sync();
      });
    }
    var key = String(item.id) + '::' + (item.variant || '');
    var line = cart.items.filter(function (i) { return i.key === key; })[0];
    if (line) line.qty += (item.qty || 1);
    else cart.items.push({
      key: key, id: item.id, title: item.title, variant: item.variant || '',
      price: Number(item.price) || 0, mrp: Number(item.mrp) || Number(item.price) || 0,
      qty: item.qty || 1, image: item.image || '', url: item.url || 'product.html'
    });
    return sync();
  }

  function change(key, qty) {
    qty = Math.max(0, qty | 0);
    if (SHOPIFY) {
      return fetch(window.Shopify.routes.root + 'cart/change.js', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify({ id: key, quantity: qty })
      }).then(sync);
    }
    cart.items = cart.items.reduce(function (acc, i) {
      if (i.key !== key) acc.push(i);
      else if (qty > 0) { i.qty = qty; acc.push(i); }
      return acc;
    }, []);
    return sync();
  }

  function clear() {
    if (SHOPIFY) {
      return fetch(window.Shopify.routes.root + 'cart/clear.js', { method: 'POST' }).then(sync);
    }
    cart.items = [];
    return sync();
  }

  function checkoutUrl() {
    return SHOPIFY ? (window.Shopify.routes.root + 'checkout') : 'checkout.html';
  }

  /* ---------- drawer rendering ---------------------------- */
  function lineHTML(i) {
    var img = i.image ? '<img src="' + i.image + '" alt="">' : '<span class="noimg"></span>';
    return '' +
      '<li class="mg-line" data-key="' + i.key + '">' +
        '<a class="thumb" href="' + (i.url || '#') + '">' + img + '</a>' +
        '<div class="info">' +
          '<a class="name" href="' + (i.url || '#') + '">' + i.title + '</a>' +
          (i.variant ? '<span class="var">' + i.variant + '</span>' : '') +
          '<div class="row">' +
            '<span class="stepper">' +
              '<button type="button" data-mg-dec aria-label="Decrease quantity">&minus;</button>' +
              '<span class="n">' + i.qty + '</span>' +
              '<button type="button" data-mg-inc aria-label="Increase quantity">+</button>' +
            '</span>' +
            '<span class="money"><b>' + inr(i.price * i.qty) + '</b>' +
              (i.mrp > i.price ? '<s>' + inr(i.mrp * i.qty) + '</s>' : '') + '</span>' +
          '</div>' +
        '</div>' +
        '<button class="kill" type="button" data-mg-remove aria-label="Remove ' + i.title + '">&times;</button>' +
      '</li>';
  }

  function renderDrawer() {
    var body = $('[data-mg-cart-body]');
    var foot = $('[data-mg-cart-foot]');
    if (!body) return;

    if (!cart.items.length) {
      body.innerHTML =
        '<div class="mg-cart-empty">' +
          '<svg viewBox="0 0 24 24"><path d="M5 7h14l-1.2 13H6.2L5 7z"/><path d="M9 7a3 3 0 0 1 6 0"/></svg>' +
          '<p>Your cart is empty.</p>' +
          '<a class="mg-btn sm" href="collection.html">Shop the belt</a>' +
        '</div>';
      if (foot) foot.hidden = true;
      return;
    }

    body.innerHTML = '<ul class="mg-lines">' + cart.items.map(lineHTML).join('') + '</ul>';
    if (foot) {
      foot.hidden = false;
      var saved = cart.mrpTotal - cart.subtotal;
      var left = Math.max(0, FREE_SHIP - cart.subtotal);
      var pct = Math.min(100, (cart.subtotal / FREE_SHIP) * 100);
      $('[data-mg-cart-ship]', foot).innerHTML = left > 0
        ? 'Add <b>' + inr(left) + '</b> more for free shipping'
        : '<b>Free shipping unlocked</b>';
      $('[data-mg-cart-ship-fill]', foot).style.width = pct + '%';
      $('[data-mg-cart-sub]', foot).textContent = inr(cart.subtotal);
      var sv = $('[data-mg-cart-saved]', foot);
      sv.hidden = saved <= 0;
      if (saved > 0) sv.innerHTML = 'You save <b>' + inr(saved) + '</b>';
      $('[data-mg-checkout]', foot).setAttribute('href', checkoutUrl());
    }
  }

  function renderBadges() {
    $$('[data-mg-cart-count]').forEach(function (c) {
      c.textContent = cart.count;
      c.hidden = cart.count === 0;
    });
    $$('[data-mg-cart-total]').forEach(function (t) { t.textContent = inr(cart.subtotal); });
  }

  function renderAll() { renderBadges(); renderDrawer(); emitPage(); }
  function emitPage() {
    document.dispatchEvent(new CustomEvent('mg:cart', { detail: cart }));
  }

  /* ---------- drawer open/close --------------------------- */
  var lastFocus = null;
  function openCart() {
    var d = $('[data-mg-cart-drawer]'), s = $('[data-mg-cart-scrim]');
    if (!d) return;
    lastFocus = document.activeElement;
    d.classList.add('is-open'); if (s) s.classList.add('is-open');
    d.removeAttribute('inert');
    document.body.style.overflow = 'hidden';
    var f = d.querySelector('button, a');
    if (f) f.focus();
  }
  function closeCart() {
    var d = $('[data-mg-cart-drawer]'), s = $('[data-mg-cart-scrim]');
    if (!d) return;
    d.classList.remove('is-open'); if (s) s.classList.remove('is-open');
    d.setAttribute('inert', '');
    document.body.style.overflow = '';
    if (lastFocus) lastFocus.focus();
  }

  /* ---------- wiring -------------------------------------- */
  function readButton(b) {
    // A buy box (the product page) publishes the live variant, quantity and
    // discounted price on itself; that always wins over the button's own data.
    var box = b.closest('[data-mg-buybox]');
    if (box && box.dataset.liveVariant) {
      return {
        id: box.dataset.liveId || b.dataset.id,
        title: box.dataset.liveTitle || b.dataset.title || 'Product',
        variant: box.dataset.liveVariant,
        price: box.dataset.livePrice,
        mrp: box.dataset.liveMrp,
        image: box.dataset.liveImage || b.dataset.image || '',
        url: b.dataset.url || 'product.html',
        qty: parseInt(box.dataset.liveQty || '1', 10)
      };
    }
    return {
      id: b.dataset.id || b.dataset.variantId || b.dataset.title,
      title: b.dataset.title || 'Product',
      variant: b.dataset.variant || '',
      price: b.dataset.price,
      mrp: b.dataset.mrp,
      image: b.dataset.image || '',
      url: b.dataset.url || 'product.html',
      qty: parseInt(b.dataset.qty || '1', 10)
    };
  }

  function bind() {
    // add to cart
    $$('[data-mg-add]').forEach(function (b) {
      if (b.__mgBound) return;
      b.__mgBound = true;
      b.addEventListener('click', function (e) {
        e.preventDefault();
        var item = readButton(b);
        var old = b.textContent;
        b.disabled = true; b.classList.add('is-busy');
        add(item).then(function () {
          b.disabled = false; b.classList.remove('is-busy'); b.textContent = old;
          renderAll();
          openCart();
        }).catch(function (err) {
          b.disabled = false; b.classList.remove('is-busy'); b.textContent = old;
          alert(err.message || 'Could not add to cart.');
        });
      });
    });

    // buy now — add, then go straight to checkout
    $$('[data-mg-buynow]').forEach(function (b) {
      if (b.__mgBound) return;
      b.__mgBound = true;
      b.addEventListener('click', function (e) {
        e.preventDefault();
        add(readButton(b)).then(function () { window.location.href = checkoutUrl(); });
      });
    });

    // Shopify's own product form: hijack it into the AJAX cart when JS is on.
    // Without JS the form POSTs to /cart/add as normal and still works.
    $$('form[action*="/cart/add"]').forEach(function (f) {
      if (f.__mgBound) return;
      f.__mgBound = true;
      f.addEventListener('submit', function (e) {
        if (!SHOPIFY) return;                       // preview: leave it alone
        e.preventDefault();
        var btn = f.querySelector('[type="submit"]');
        if (btn) { btn.disabled = true; btn.classList.add('is-busy'); }
        fetch(window.Shopify.routes.root + 'cart/add.js', {
          method: 'POST',
          headers: { 'Accept': 'application/json' },
          body: new FormData(f)
        })
        .then(function (r) {
          if (!r.ok) return r.json().then(function (x) { throw new Error(x.description || 'Could not add to cart'); });
          return sync();
        })
        .then(function () { renderAll(); openCart(); })
        .catch(function (err) { alert(err.message); })
        .then(function () { if (btn) { btn.disabled = false; btn.classList.remove('is-busy'); } });
      });
    });

    // open / close
    $$('[data-mg-cart-open]').forEach(function (b) {
      if (b.__mgBound) return;
      b.__mgBound = true;
      b.addEventListener('click', function (e) { e.preventDefault(); openCart(); });
    });
    $$('[data-mg-cart-close]').forEach(function (b) {
      if (b.__mgBound) return;
      b.__mgBound = true;
      b.addEventListener('click', closeCart);
    });
    var scrim = $('[data-mg-cart-scrim]');
    if (scrim && !scrim.__mgBound) { scrim.__mgBound = true; scrim.addEventListener('click', closeCart); }

    document.addEventListener('keydown', function (e) {
      var d = $('[data-mg-cart-drawer]');
      if (e.key === 'Escape' && d && d.classList.contains('is-open')) closeCart();
    });

    // line item controls (delegated, so re-renders keep working)
    var body = $('[data-mg-cart-body]');
    if (body && !body.__mgBound) {
      body.__mgBound = true;
      body.addEventListener('click', function (e) {
        var li = e.target.closest('.mg-line');
        if (!li) return;
        var key = li.dataset.key;
        var line = cart.items.filter(function (i) { return String(i.key) === String(key); })[0];
        if (!line) return;
        if (e.target.closest('[data-mg-inc]')) change(key, line.qty + 1).then(renderAll);
        if (e.target.closest('[data-mg-dec]')) change(key, line.qty - 1).then(renderAll);
        if (e.target.closest('[data-mg-remove]')) change(key, 0).then(renderAll);
      });
    }
  }

  /* ---------- public ------------------------------------- */
  window.MGCart = {
    mode: SHOPIFY ? 'shopify' : 'demo',
    get: function () { return cart; },
    add: add, change: change, clear: clear,
    refresh: function () { return sync().then(renderAll); },
    open: openCart, close: closeCart,
    checkoutUrl: checkoutUrl,
    inr: inr,
    onChange: function (f) { listeners.push(f); f(cart); }
  };

  function boot() {
    bind();
    var d = $('[data-mg-cart-drawer]');
    if (d && !d.classList.contains('is-open')) d.setAttribute('inert', '');
    if (SHOPIFY) sync().then(renderAll);
    else renderAll();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
  document.addEventListener('shopify:section:load', boot);
})();
