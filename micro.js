/* NodeX micro-interactions — see micro.css for the numbered set.
   Progressive enhancement: with JS off the page is complete as before. */
(function () {
  "use strict";
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function vibrate(pattern) { if (navigator.vibrate) navigator.vibrate(pattern); }

  /* ---------- 1 · Skeleton handoff (tool cards, 200ms crossfade) ---------- */
  var toolCards = document.querySelectorAll(".tool-card");
  toolCards.forEach(function (card) {
    var skel = document.createElement("div");
    skel.className = "mx-skel";
    skel.setAttribute("aria-hidden", "true");
    skel.innerHTML =
      '<i style="width:64px;height:22px"></i>' +
      '<i style="width:82%;height:30px;margin-top:22px"></i>' +
      '<i style="width:100%;height:16px;margin-top:20px"></i>' +
      '<i style="width:88%;height:16px;margin-top:9px"></i>' +
      '<i style="width:110px;height:18px;margin-top:30px"></i>';
    card.appendChild(skel);
    function reveal() {
      setTimeout(function () {
        skel.classList.add("mx-done");
        setTimeout(function () { skel.remove(); }, 240);
      }, reduced ? 0 : 520);
    }
    if ("IntersectionObserver" in window) {
      var io = new IntersectionObserver(function (entries) {
        if (entries[0].isIntersecting) { io.disconnect(); reveal(); }
      }, { threshold: 0.25 });
      io.observe(card);
    } else { reveal(); }
  });

  /* ---------- Products: data read from the real rows on the page ---------- */
  var rows = Array.prototype.slice.call(document.querySelectorAll("#products .price-row"));
  var table = document.querySelector("#products .price-table");
  if (!rows.length || !table) return;

  function categorize(name) {
    var n = name.toLowerCase();
    if (/notion|icon pack|figma|instagram template|resume|prompt pack|creator os|contract/.test(n)) return "packs";
    if (/booking|appointment|hotel|salon|doctor|clinic|taxi|car rental|event|travel|pet care|laundry/.test(n)) return "booking";
    if (/e-commerce|store|pharmacy|bookstore|marketplace|food delivery/.test(n)) return "stores";
    return "systems";
  }

  var products = rows.map(function (row) {
    var nameEl = row.querySelector(".price-name");
    var name = nameEl.textContent.trim();
    var priceText = row.querySelector(".price-val").textContent.replace(/\$\d+(?=\$)/, "");
    var price = parseInt(priceText.replace(/[^0-9]/g, ""), 10) || 0;
    var link = row.querySelector(".price-tag");
    row.dataset.mxCat = categorize(name);
    return {
      row: row, nameEl: nameEl, name: name, price: price,
      desc: row.querySelector(".price-inc").textContent.trim(),
      href: link ? link.href : "https://nodex5.gumroad.com",
      cat: row.dataset.mxCat
    };
  });

  /* Saved shortlist (liquid hearts), kept in this browser only */
  var saved = [];
  try { saved = JSON.parse(localStorage.getItem("nx-saved-products") || "[]"); } catch (e) { saved = []; }
  function persistSaved() {
    try { localStorage.setItem("nx-saved-products", JSON.stringify(saved)); } catch (e) {}
    savedBtn.textContent = "Saved · " + saved.length;
  }
  function isSaved(name) { return saved.indexOf(name) !== -1; }

  /* ---------- 2 · Tab pill glide (product filters, ~300ms spring) ---------- */
  var bar = document.createElement("div");
  bar.className = "mx-bar";
  var filters = document.createElement("div");
  filters.className = "mx-filters";
  filters.setAttribute("role", "tablist");
  filters.setAttribute("aria-label", "Filter products");
  var pill = document.createElement("div");
  pill.className = "mx-pill";
  filters.appendChild(pill);
  var TABS = [["all", "All"], ["stores", "Stores"], ["booking", "Booking"], ["systems", "Systems"], ["packs", "Packs"]];
  var count = document.createElement("p");
  count.className = "mx-count";
  count.setAttribute("aria-live", "polite");

  function movePill(btn) {
    pill.style.width = btn.offsetWidth + "px";
    pill.style.height = btn.offsetHeight + "px";
    pill.style.transform = "translate(" + btn.offsetLeft + "px," + btn.offsetTop + "px)";
  }
  function applyFilter(cat, btn) {
    filters.querySelectorAll("button").forEach(function (b) {
      b.classList.toggle("mx-on", b === btn);
      b.setAttribute("aria-selected", b === btn ? "true" : "false");
    });
    movePill(btn);
    var shown = 0;
    products.forEach(function (p) {
      var show = cat === "all" || p.cat === cat;
      p.row.classList.toggle("mx-hide", !show);
      if (show) {
        shown++;
        p.row.style.animation = "none";
        void p.row.offsetWidth;
        p.row.style.animation = "";
      }
    });
    count.textContent = "Showing " + shown + " of " + products.length + " products — tap a name for details, tap the heart to save it.";
  }
  TABS.forEach(function (tab, i) {
    var btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = tab[1];
    btn.setAttribute("role", "tab");
    btn.addEventListener("click", function () { applyFilter(tab[0], btn); });
    filters.appendChild(btn);
    if (i === 0) btn.dataset.mxFirst = "1";
  });
  var savedBtn = document.createElement("button");
  savedBtn.type = "button";
  savedBtn.className = "mx-saved-btn";
  savedBtn.addEventListener("click", function () { openSaved(); });
  bar.appendChild(filters);
  bar.appendChild(savedBtn);
  table.parentNode.insertBefore(bar, table);
  table.parentNode.insertBefore(count, table);
  applyFilter("all", filters.querySelector("[data-mx-first]"));
  window.addEventListener("resize", function () {
    var on = filters.querySelector(".mx-on");
    if (on) movePill(on);
  });

  /* ---------- 8 · Stack recede sheet (shared by detail + saved) ---------- */
  var backdrop = document.createElement("div");
  backdrop.className = "mx-backdrop";
  var sheet = document.createElement("div");
  sheet.className = "mx-sheet";
  sheet.setAttribute("role", "dialog");
  sheet.setAttribute("aria-modal", "true");
  sheet.hidden = true;
  document.body.appendChild(backdrop);
  document.body.appendChild(sheet);
  var lastFocus = null;
  var savedScrollY = 0;

  function openSheet(html) {
    lastFocus = document.activeElement;
    savedScrollY = window.scrollY;
    /* Recede around the current viewport centre, not the page top —
       scaling a very tall <main> from its top shifts content by
       8% of the scroll depth and the browser re-anchors the scroll. */
    var origin = "50% " + (savedScrollY + window.innerHeight / 2) + "px";
    document.querySelectorAll("main, .site-footer").forEach(function (el) {
      el.style.transformOrigin = origin;
    });
    sheet.innerHTML = '<div class="mx-grab" aria-hidden="true"></div>' + html +
      '<button type="button" class="mx-sheet-close">Close</button>';
    sheet.hidden = false;
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        sheet.classList.add("mx-open");
        backdrop.classList.add("mx-open");
        document.body.classList.add("mx-sheet-open");
      });
    });
    sheet.querySelector(".mx-sheet-close").addEventListener("click", closeSheet);
    sheet.querySelector(".mx-sheet-close").focus({ preventScroll: true });
  }
  function closeSheet() {
    sheet.classList.remove("mx-open");
    backdrop.classList.remove("mx-open");
    document.body.classList.remove("mx-sheet-open");
    setTimeout(function () { sheet.hidden = true; }, reduced ? 0 : 430);
    /* The recede transform shifts the visual page; pin the scroll back
       to where the sheet was opened so closing never jumps. */
    window.scrollTo({ top: savedScrollY, behavior: "instant" });
    if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
    /* And once more after the recede transition settles, in case the
       browser re-anchored during the animation. */
    var restoreY = savedScrollY;
    setTimeout(function () {
      if (Math.abs(window.scrollY - restoreY) > 4) {
        window.scrollTo({ top: restoreY, behavior: "instant" });
      }
    }, reduced ? 0 : 460);
  }
  backdrop.addEventListener("click", closeSheet);
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && !sheet.hidden) closeSheet();
  });

  /* ---------- 7 · Number roll (saved total, changed digits only) ---------- */
  var prevTotal = "";
  function rollHTML(value) {
    var str = "$" + value, html = "";
    str.split("").forEach(function (ch, i) {
      if (ch === "$") { html += "<span>$</span>"; return; }
      var prev = prevTotal[i] && prevTotal[i] !== "$" ? prevTotal[i] : ch;
      html += '<span class="mx-digit"><i data-from="' + prev + '" data-to="' + ch + '">';
      for (var d = 0; d < 10; d++) html += "<b>" + d + "</b>";
      html += "</i></span>";
    });
    prevTotal = str;
    return '<span class="mx-roll">' + html + "</span>";
  }
  function runRoll(scope) {
    scope.querySelectorAll(".mx-digit i").forEach(function (stack) {
      stack.style.transform = "translateY(-" + stack.dataset.from + "em)";
      requestAnimationFrame(function () {
        requestAnimationFrame(function () {
          stack.style.transform = "translateY(-" + stack.dataset.to + "em)";
        });
      });
    });
  }

  function savedProducts() {
    return products.filter(function (p) { return isSaved(p.name); });
  }
  function openSaved() {
    var items = savedProducts();
    var total = items.reduce(function (sum, p) { return sum + p.price; }, 0);
    var list = items.length
      ? items.map(function (p) {
          return '<div class="mx-saved-item"><b>' + p.name + '</b><span>$' + p.price +
            ' <button type="button" class="mx-remove" data-remove="' + p.name + '">Remove</button></span></div>';
        }).join("")
      : "<p>Nothing saved yet — tap the heart beside any product and it will wait for you here.</p>";
    openSheet(
      "<h3>Saved products</h3>" + list +
      '<div class="mx-total-row"><span>Total if you take them all</span><span id="mxTotal">' +
      rollHTML(total) + "</span></div>" +
      "<p style=\"margin-top:12px\">Prices are the live Gumroad prices shown on this page. Each product is bought separately on Gumroad.</p>"
    );
    runRoll(sheet);
    sheet.querySelectorAll("[data-remove]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        toggleSaved(btn.dataset.remove, null);
        openSaved();
      });
    });
  }

  /* ---------- 3 · Liquid heart + 4 · shared-element morph ---------- */
  function heartSVG(filled, id) {
    return '<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">' +
      '<defs><clipPath id="mxhc-' + id + '"><path d="M12 21s-7.6-4.8-10-9.1C.4 8.5 2.4 4.9 5.8 4.9c2 0 3.4 1.1 4.2 2.4.8-1.3 2.2-2.4 4.2-2.4 3.4 0 5.4 3.6 3.8 7C19.6 16.2 12 21 12 21z"/></clipPath></defs>' +
      '<path d="M12 21s-7.6-4.8-10-9.1C.4 8.5 2.4 4.9 5.8 4.9c2 0 3.4 1.1 4.2 2.4.8-1.3 2.2-2.4 4.2-2.4 3.4 0 5.4 3.6 3.8 7C19.6 16.2 12 21 12 21z" fill="none" stroke="#dc5000" stroke-width="1.8"/>' +
      '<g clip-path="url(#mxhc-' + id + ')"><rect class="mx-liquid" x="0" y="' + (filled ? 0 : 24) +
      '" width="24" height="24" fill="#dc5000" style="transition:y .45s cubic-bezier(.32,.72,.24,1)"/></g></svg>';
  }
  var heartBtns = {};
  function toggleSaved(name, btn) {
    if (isSaved(name)) saved = saved.filter(function (n) { return n !== name; });
    else saved.push(name);
    persistSaved();
    var target = btn || heartBtns[name];
    if (target) {
      var liquid = target.querySelector(".mx-liquid");
      if (liquid) liquid.setAttribute("y", isSaved(name) ? 0 : 24);
      target.setAttribute("aria-pressed", isSaved(name) ? "true" : "false");
      target.classList.remove("mx-bounce");
      void target.offsetWidth;
      target.classList.add("mx-bounce");
    }
    vibrate(15);
  }

  products.forEach(function (p, idx) {
    var nameBtn = document.createElement("button");
    nameBtn.type = "button";
    nameBtn.className = "mx-name-btn";
    nameBtn.textContent = p.name;
    p.nameEl.textContent = "";
    p.nameEl.appendChild(nameBtn);

    var heart = document.createElement("button");
    heart.type = "button";
    heart.className = "mx-heart";
    heart.innerHTML = heartSVG(isSaved(p.name), idx);
    heart.setAttribute("aria-label", "Save " + p.name);
    heart.setAttribute("aria-pressed", isSaved(p.name) ? "true" : "false");
    heart.addEventListener("click", function () { toggleSaved(p.name, heart); });
    p.nameEl.appendChild(heart);
    heartBtns[p.name] = heart;

    nameBtn.addEventListener("click", function () {
      var from = nameBtn.getBoundingClientRect();
      openSheet(
        '<h3 id="mxSheetTitle">' + p.name + "</h3><p>" + p.desc + "</p>" +
        '<p class="mx-price-line">$' + p.price + "</p>" +
        '<div class="mx-sheet-actions">' +
        '<a class="btn btn-accent" href="' + p.href + '" target="_blank" rel="noopener">Get it on Gumroad →</a>' +
        '<button type="button" class="mx-saved-btn" id="mxSheetSave">' +
        (isSaved(p.name) ? "Saved ✓" : "Save for later") + "</button></div>"
      );
      var saveBtn = sheet.querySelector("#mxSheetSave");
      saveBtn.addEventListener("click", function () {
        toggleSaved(p.name, null);
        saveBtn.textContent = isSaved(p.name) ? "Saved ✓" : "Save for later";
      });
      /* Morph: the tapped name flies into the sheet title. */
      if (!reduced) {
        var title = sheet.querySelector("#mxSheetTitle");
        var clone = document.createElement("div");
        clone.textContent = p.name;
        clone.style.cssText = "position:fixed;z-index:320;pointer-events:none;font-weight:800;color:#ffedd7;" +
          "left:" + from.left + "px;top:" + from.top + "px;width:" + from.width + "px;" +
          "font-size:" + getComputedStyle(nameBtn).fontSize + ";line-height:1.2;" +
          "transition:all .42s cubic-bezier(.32,.72,.24,1)";
        document.body.appendChild(clone);
        title.style.opacity = "0";
        setTimeout(function () {
          var to = title.getBoundingClientRect();
          clone.style.left = to.left + "px";
          clone.style.top = to.top + "px";
          clone.style.width = to.width + "px";
          clone.style.fontSize = getComputedStyle(title).fontSize;
        }, 60);
        setTimeout(function () { clone.remove(); title.style.opacity = "1"; }, 560);
      }
    });
  });
  persistSaved();

  /* ---------- 5 · Velocity tilt (WedVow image + tool cards) ---------- */
  var tiltTargets = Array.prototype.slice.call(toolCards);
  var wedvowImg = document.querySelector("#wedvow img");
  if (wedvowImg) tiltTargets.push(wedvowImg);
  tiltTargets.forEach(function (el) {
    el.classList.add("mx-tilt");
    var lastX = null, lastY = null;
    el.addEventListener("pointermove", function (e) {
      if (reduced) return;
      if (lastX === null) { lastX = e.clientX; lastY = e.clientY; return; }
      var vx = e.clientX - lastX, vy = e.clientY - lastY;
      lastX = e.clientX; lastY = e.clientY;
      var ry = Math.max(-9, Math.min(9, vx * 0.55));
      var rx = Math.max(-7, Math.min(7, -vy * 0.45));
      el.style.transition = "transform .12s ease-out";
      el.style.transform = "perspective(700px) rotateY(" + ry + "deg) rotateX(" + rx + "deg)";
    });
    function springBack() {
      lastX = null; lastY = null;
      el.style.transition = "transform .55s cubic-bezier(.34,1.56,.64,1)";
      el.style.transform = "";
    }
    el.addEventListener("pointerleave", springBack);
    el.addEventListener("pointerup", springBack);
  });

  /* ---------- 6 · Haptic detents (budget slider in the contact form) ---------- */
  var budget = document.getElementById("cf-budget");
  var budgetOut = document.getElementById("cf-budget-out");
  var BUDGETS = ["Under $500", "$500 – $1,000", "$1,000 – $2,500", "$2,500 – $5,000", "$5,000+"];
  if (budget && budgetOut) {
    budgetOut.textContent = BUDGETS[+budget.value];
    budget.addEventListener("input", function () {
      budgetOut.textContent = BUDGETS[+budget.value];
      vibrate(12);
    });
  }

  /* ---------- 9 + 10 · Hold to send, button becomes loader, then check ---------- */
  var form = document.getElementById("contactForm");
  var sendBtn = document.getElementById("cf-send");
  if (form && sendBtn) {
    var label = sendBtn.textContent.trim();
    sendBtn.classList.add("mx-hold");
    sendBtn.innerHTML = '<span class="mx-fill"></span><span class="mx-hold-txt">' + label + "</span>";
    var fill = sendBtn.querySelector(".mx-fill");
    var txt = sendBtn.querySelector(".mx-hold-txt");
    var hint = document.createElement("p");
    hint.className = "mx-hold-hint";
    hint.textContent = "Hold the button for 1 second to send — letting go early cancels. Keyboard: focus and press Enter.";
    form.appendChild(hint);

    /* Put the chosen budget into the email, only when the form is valid.
       Capture phase so this runs before script.js composes the mailto. */
    form.addEventListener("submit", function () {
      var name = document.getElementById("cf-name").value.trim();
      var email = document.getElementById("cf-email").value.trim();
      var msgEl = document.getElementById("cf-message");
      var valid = name.length >= 2 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) &&
        msgEl.value.trim().length >= 10;
      if (valid && budget && msgEl.value.indexOf("Budget range:") === -1) {
        msgEl.value = msgEl.value.trim() + "\n\nBudget range: " + BUDGETS[+budget.value];
      }
    }, true);

    var holdStart = null, holdRAF = null, sending = false;
    function resetBtn() {
      sending = false;
      fill.style.transition = "none";
      fill.style.transform = "scaleX(0)";
      txt.textContent = label;
    }
    function send() {
      sending = true;
      txt.innerHTML = '<span class="mx-spin" aria-hidden="true"></span> Opening your email app…';
      form.requestSubmit();
      var invalid = form.querySelector('[aria-invalid="true"]');
      if (invalid) { resetBtn(); return; }
      setTimeout(function () {
        txt.innerHTML = '<svg class="mx-check" width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">' +
          '<path d="M4 12.5 L9.5 18 L20 6.5" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
          " Ready — press Send in your email app";
        vibrate([20, 40, 20]);
        setTimeout(resetBtn, 4000);
      }, 900);
    }
    function tick(now) {
      if (!holdStart) return;
      var p = Math.min(1, (now - holdStart) / 1000);
      fill.style.transform = "scaleX(" + p + ")";
      if (p >= 1) { holdStart = null; send(); return; }
      holdRAF = requestAnimationFrame(tick);
    }
    sendBtn.addEventListener("pointerdown", function (e) {
      if (sending || e.button > 0) return;
      e.preventDefault();
      holdStart = performance.now();
      holdRAF = requestAnimationFrame(tick);
    });
    ["pointerup", "pointerleave", "pointercancel"].forEach(function (ev) {
      sendBtn.addEventListener(ev, function () {
        if (!holdStart) return;
        holdStart = null;
        cancelAnimationFrame(holdRAF);
        fill.style.transition = "transform .25s ease";
        fill.style.transform = "scaleX(0)";
        setTimeout(function () { fill.style.transition = "none"; }, 270);
      });
    });
    /* A plain click (keyboard Enter/Space) still submits normally. */
    sendBtn.addEventListener("click", function (e) {
      if (e.detail > 0) e.preventDefault();
    });
  }
})();
