/* MIT Central Library — landing page behaviour.
   No dependencies, no tracking. */
(function () {
  "use strict";

  var doc = document.documentElement;
  var nav = document.getElementById("nav");
  var toggle = document.querySelector(".menu-toggle");
  var menu = document.getElementById("mobile-menu");
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- sticky nav and page progress ---------- */
  var progress = document.createElement("div");
  progress.className = "page-progress";
  progress.setAttribute("aria-hidden", "true");
  document.body.appendChild(progress);

  function onScroll() {
    if (nav) nav.classList.toggle("scrolled", window.scrollY > 12);
    var height = document.documentElement.scrollHeight - window.innerHeight;
    var ratio = height > 0 ? window.scrollY / height : 0;
    progress.style.width = Math.min(100, Math.max(0, ratio * 100)) + "%";
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll);
  onScroll();

  /* ---------- hero depth ---------- */
  var hero = document.querySelector(".hero");
  var heroBrowser = document.querySelector(".hero-browser");
  if (hero && heroBrowser && !reduceMotion) {
    var heroFrame = 0;
    hero.addEventListener("pointermove", function (event) {
      if (window.innerWidth < 900) return;
      if (heroFrame) return;
      heroFrame = window.requestAnimationFrame(function () {
        var box = hero.getBoundingClientRect();
        var x = (event.clientX - box.left) / box.width - 0.5;
        var y = (event.clientY - box.top) / box.height - 0.5;
        heroBrowser.style.transform =
          "perspective(1400px) rotateX(" + (-y * 3.2).toFixed(2) + "deg) rotateY(" + (x * 3.6).toFixed(2) + "deg)";
        heroBrowser.classList.add("is-tilting");
        heroFrame = 0;
      });
    });
    hero.addEventListener("pointerleave", function () {
      heroBrowser.style.transform = "";
      heroBrowser.classList.remove("is-tilting");
    });
  }

  /* ---------- mobile menu ---------- */
  function closeMenu() {
    if (!toggle || !menu) return;
    toggle.setAttribute("aria-expanded", "false");
    toggle.setAttribute("aria-label", "Open menu");
    menu.hidden = true;
    document.body.classList.remove("menu-open");
  }

  function openMenu() {
    if (!toggle || !menu) return;
    toggle.setAttribute("aria-expanded", "true");
    toggle.setAttribute("aria-label", "Close menu");
    menu.hidden = false;
    document.body.classList.add("menu-open");
  }

  if (toggle && menu) {
    toggle.addEventListener("click", function () {
      if (toggle.getAttribute("aria-expanded") === "true") closeMenu();
      else openMenu();
    });

    menu.addEventListener("click", function (event) {
      if (event.target.closest("a")) closeMenu();
    });

    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") closeMenu();
    });

    window.addEventListener("resize", function () {
      if (window.innerWidth > 1020) closeMenu();
    });
  }

  /* ---------- reveal on scroll ---------- */
  var reveals = document.querySelectorAll("[data-reveal]");

  if (!reduceMotion && "IntersectionObserver" in window) {
    var revealObserver = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("in");
          revealObserver.unobserve(entry.target);
        });
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.06 }
    );
    reveals.forEach(function (el) {
      revealObserver.observe(el);
    });
  } else {
    reveals.forEach(function (el) {
      el.classList.add("in");
    });
  }

  /* ---------- stat counters ---------- */
  var counters = document.querySelectorAll("[data-count]");
  var numberFormat = new Intl.NumberFormat("en-IN");

  function runCounter(el) {
    var target = Number(el.getAttribute("data-count"));
    var suffix = el.getAttribute("data-suffix") || "";
    if (!Number.isFinite(target) || target <= 0) return;
    if (reduceMotion) {
      el.textContent = numberFormat.format(target) + suffix;
      return;
    }

    var duration = 1400;
    var start = null;

    function frame(now) {
      if (start === null) start = now;
      var progress = Math.min((now - start) / duration, 1);
      var eased = 1 - Math.pow(1 - progress, 3);
      el.textContent = numberFormat.format(Math.round(target * eased)) + suffix;
      if (progress < 1) requestAnimationFrame(frame);
    }

    requestAnimationFrame(frame);
  }

  if (counters.length) {
    if ("IntersectionObserver" in window) {
      var countObserver = new IntersectionObserver(
        function (entries) {
          entries.forEach(function (entry) {
            if (!entry.isIntersecting) return;
            runCounter(entry.target);
            countObserver.unobserve(entry.target);
          });
        },
        { threshold: 0.5 }
      );
      counters.forEach(function (el) {
        countObserver.observe(el);
      });
    } else {
      counters.forEach(runCounter);
    }
  }

  /* ---------- copy the run commands ---------- */
  var copyButtons = document.querySelectorAll("[data-copy]");

  copyButtons.forEach(function (button) {
    button.addEventListener("click", function () {
      var source = document.getElementById(button.getAttribute("data-copy"));
      if (!source) return;
      var text = source.innerText.replace(/\u00a0/g, " ");

      function done() {
        var label = button.querySelector("span");
        if (label) {
          var original = label.textContent;
          label.textContent = "Copied";
          window.setTimeout(function () {
            label.textContent = original;
          }, 1600);
          return;
        }
        var originalText = button.textContent;
        button.textContent = "Copied";
        window.setTimeout(function () {
          button.textContent = originalText;
        }, 1600);
      }

      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(text).then(done, function () {});
        return;
      }

      var area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      try {
        document.execCommand("copy");
        done();
      } catch (error) {
        /* clipboard unavailable — leave the label alone */
      }
      document.body.removeChild(area);
    });
  });

  /* ---------- mark the section being read ---------- */
  var navLinks = Array.prototype.slice.call(document.querySelectorAll(".nav-links a[href^='#']"));
  var sections = navLinks
    .map(function (link) {
      return document.getElementById(link.getAttribute("href").slice(1));
    })
    .filter(Boolean);

  if (sections.length && "IntersectionObserver" in window) {
    var activeObserver = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          navLinks.forEach(function (link) {
            link.classList.toggle("active", link.getAttribute("href") === "#" + entry.target.id);
          });
        });
      },
      { rootMargin: "-45% 0px -50% 0px", threshold: 0 }
    );
    sections.forEach(function (section) {
      activeObserver.observe(section);
    });
  }

  /* ---------- accessible tabs (roles, workflows, layers, tables) ---------- */
  document.querySelectorAll("[data-tabs]").forEach(function (group) {
    var buttons = Array.prototype.slice.call(group.querySelectorAll("[role='tab']"));
    if (!buttons.length) return;

    function activate(button, focus) {
      buttons.forEach(function (other) {
        var selected = other === button;
        other.setAttribute("aria-selected", selected ? "true" : "false");
        other.setAttribute("tabindex", selected ? "0" : "-1");
        var panel = document.getElementById(other.getAttribute("aria-controls"));
        if (panel) panel.hidden = !selected;
      });
      if (focus) button.focus();
    }

    buttons.forEach(function (button, index) {
      if (!button.hasAttribute("tabindex")) button.setAttribute("tabindex", button.getAttribute("aria-selected") === "true" ? "0" : "-1");
      button.addEventListener("click", function () {
        activate(button, false);
      });
      button.addEventListener("keydown", function (event) {
        var key = event.key;
        var next = null;
        if (key === "ArrowRight" || key === "ArrowDown") next = index + 1;
        else if (key === "ArrowLeft" || key === "ArrowUp") next = index - 1;
        else if (key === "Home") next = 0;
        else if (key === "End") next = buttons.length - 1;
        if (next === null) return;
        event.preventDefault();
        activate(buttons[(next + buttons.length) % buttons.length], true);
      });
    });
  });

  /* ---------- capability filter ---------- */
  var capFilterButtons = Array.prototype.slice.call(document.querySelectorAll("[data-cap-filter]"));
  var capCards = Array.prototype.slice.call(document.querySelectorAll("[data-cap-grid] [data-cat]"));
  var capEmpty = document.querySelector(".cap-empty");

  if (capFilterButtons.length && capCards.length) {
    capFilterButtons.forEach(function (button) {
      button.addEventListener("click", function () {
        var filter = button.getAttribute("data-cap-filter");
        capFilterButtons.forEach(function (other) {
          var active = other === button;
          other.classList.toggle("is-active", active);
          other.setAttribute("aria-pressed", active ? "true" : "false");
        });
        var shown = 0;
        capCards.forEach(function (card) {
          var match = filter === "all" || card.getAttribute("data-cat") === filter;
          card.hidden = !match;
          if (match) shown += 1;
        });
        if (capEmpty) capEmpty.hidden = shown !== 0;
      });
    });
  }

  /* ---------- documentation search and filter ---------- */
  var docsGrid = document.querySelector("[data-docs-grid]");
  var docsSearch = document.querySelector("[data-docs-search]");
  var docsFilterButtons = Array.prototype.slice.call(document.querySelectorAll("[data-docs-filter]"));
  var docsEmpty = document.querySelector(".docs-empty");
  var docsCategory = "all";

  function filterDocs() {
    if (!docsGrid) return;
    var query = docsSearch ? docsSearch.value.trim().toLowerCase() : "";
    var shown = 0;
    Array.prototype.slice.call(docsGrid.querySelectorAll(".doc-card")).forEach(function (card) {
      var category = card.getAttribute("data-category") || "";
      var haystack = card.getAttribute("data-search") || card.textContent.toLowerCase();
      var matchCategory = docsCategory === "all" || category === docsCategory;
      var matchQuery = !query || haystack.indexOf(query) !== -1;
      var match = matchCategory && matchQuery;
      card.hidden = !match;
      if (match) shown += 1;
    });
    if (docsEmpty) docsEmpty.hidden = shown !== 0;
  }

  if (docsGrid) {
    docsFilterButtons.forEach(function (button) {
      button.addEventListener("click", function () {
        docsCategory = button.getAttribute("data-docs-filter");
        docsFilterButtons.forEach(function (other) {
          var active = other === button;
          other.classList.toggle("is-active", active);
          other.setAttribute("aria-pressed", active ? "true" : "false");
        });
        filterDocs();
      });
    });
    if (docsSearch) docsSearch.addEventListener("input", filterDocs);
  }

  /* ---------- diagram lightbox ---------- */
  var zoomables = Array.prototype.slice.call(document.querySelectorAll("[data-zoom]"));
  var lightbox = null;
  var lastFocus = null;

  function closeLightbox() {
    if (!lightbox) return;
    lightbox.classList.remove("open");
    document.body.classList.remove("lightbox-open");
    window.setTimeout(function () {
      if (lightbox) lightbox.hidden = true;
    }, 260);
    if (lastFocus) lastFocus.focus();
  }

  function buildLightbox() {
    lightbox = document.createElement("div");
    lightbox.className = "lightbox";
    lightbox.setAttribute("role", "dialog");
    lightbox.setAttribute("aria-modal", "true");
    lightbox.setAttribute("aria-label", "Diagram preview");
    lightbox.hidden = true;
    lightbox.innerHTML =
      '<button class="lightbox-close" type="button" aria-label="Close preview">' +
      '<svg class="icon" aria-hidden="true"><use href="#i-x" /></svg></button>' +
      '<img alt="" />' +
      '<p class="lightbox-caption"></p>';
    document.body.appendChild(lightbox);
    lightbox.addEventListener("click", function (event) {
      if (event.target === lightbox || event.target.closest(".lightbox-close")) closeLightbox();
    });
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && lightbox && lightbox.classList.contains("open")) closeLightbox();
    });
  }

  function openLightbox(figure) {
    var image = figure.querySelector("img");
    if (!image) return;
    if (!lightbox) buildLightbox();
    var preview = lightbox.querySelector("img");
    var caption = lightbox.querySelector(".lightbox-caption");
    preview.src = image.currentSrc || image.src;
    preview.alt = image.alt || "";
    var captionText = figure.querySelector("figcaption");
    var captionParts = captionText ? [captionText.querySelector("strong"), captionText.querySelector("span")].filter(Boolean).map(function (part) { return part.textContent.trim(); }) : [];
    caption.textContent = captionParts.join(" — ");
    lastFocus = document.activeElement;
    lightbox.hidden = false;
    window.requestAnimationFrame(function () {
      lightbox.classList.add("open");
      document.body.classList.add("lightbox-open");
      var close = lightbox.querySelector(".lightbox-close");
      if (close) close.focus();
    });
  }

  zoomables.forEach(function (figure) {
    figure.addEventListener("click", function () {
      openLightbox(figure);
    });
    figure.addEventListener("keydown", function (event) {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        openLightbox(figure);
      }
    });
  });

  /* ---------- current year ---------- */
  var year = document.querySelector("[data-year]");
  if (year) year.textContent = String(new Date().getFullYear());

  doc.classList.add("js");
})();
