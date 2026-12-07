/* MIT Central Library — documentation behaviour.
   Copy buttons, a reading progress bar, an active table of contents and an
   interactive diagram viewer. No dependencies, no tracking. */
(function () {
  "use strict";

  /* ---------- reading progress ---------- */
  var progress = document.createElement("div");
  progress.className = "doc-progress";
  progress.setAttribute("aria-hidden", "true");
  document.body.appendChild(progress);

  function updateProgress() {
    var height = document.documentElement.scrollHeight - window.innerHeight;
    var ratio = height > 0 ? window.scrollY / height : 0;
    progress.style.width = Math.min(100, Math.max(0, ratio * 100)) + "%";
  }
  window.addEventListener("scroll", updateProgress, { passive: true });
  window.addEventListener("resize", updateProgress);
  updateProgress();

  /* ---------- copy code ---------- */
  Array.prototype.forEach.call(document.querySelectorAll(".code-copy"), function (button) {
    button.addEventListener("click", function () {
      var block = button.closest(".code-block");
      var code = block ? block.querySelector("code") : null;
      if (!code) return;
      var text = code.innerText.replace(/\u00a0/g, " ");

      function done() {
        button.textContent = "Copied";
        window.setTimeout(function () {
          button.textContent = "Copy";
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
        /* clipboard unavailable */
      }
      document.body.removeChild(area);
    });
  });

  /* ---------- active table of contents ---------- */
  var tocLinks = Array.prototype.slice.call(document.querySelectorAll(".doc-toc a[href^='#']"));
  var headings = tocLinks
    .map(function (link) {
      return document.getElementById(link.getAttribute("href").slice(1));
    })
    .filter(Boolean);

  if (headings.length && "IntersectionObserver" in window) {
    var observer = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          tocLinks.forEach(function (link) {
            link.classList.toggle("active", link.getAttribute("href") === "#" + entry.target.id);
          });
        });
      },
      { rootMargin: "-18% 0px -68% 0px", threshold: 0 }
    );
    headings.forEach(function (heading) {
      observer.observe(heading);
    });
  }

  /* ---------- diagrams reveal as they arrive ---------- */
  var figures = Array.prototype.slice.call(document.querySelectorAll(".doc-figure"));
  if (figures.length) {
    if ("IntersectionObserver" in window && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      var figureObserver = new IntersectionObserver(
        function (entries) {
          entries.forEach(function (entry) {
            if (!entry.isIntersecting) return;
            entry.target.classList.add("in");
            figureObserver.unobserve(entry.target);
          });
        },
        { rootMargin: "0px 0px -6% 0px", threshold: 0.05 }
      );
      figures.forEach(function (figure) {
        figureObserver.observe(figure);
      });
    } else {
      figures.forEach(function (figure) {
        figure.classList.add("in");
      });
    }
  }

  /* ---------- interactive diagram viewer ---------- */
  var overlay = document.createElement("div");
  overlay.className = "diagram-lightbox";
  overlay.hidden = true;
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-label", "Interactive diagram viewer");

  var tools = document.createElement("div");
  tools.className = "diagram-lightbox-tools";
  tools.innerHTML =
    '<button type="button" data-zoom="out" aria-label="Zoom out">−</button>' +
    '<span class="diagram-zoom-level" data-zoom-level>100%</span>' +
    '<button type="button" data-zoom="in" aria-label="Zoom in">+</button>' +
    '<button type="button" data-zoom="reset">Reset</button>' +
    '<button type="button" class="is-close" data-zoom="close" aria-label="Close diagram viewer">×</button>';
  overlay.appendChild(tools);

  var inner = document.createElement("div");
  inner.className = "diagram-lightbox-inner";
  var stage = document.createElement("div");
  stage.className = "diagram-zoom-stage";
  inner.appendChild(stage);
  overlay.appendChild(inner);

  var caption = document.createElement("p");
  caption.className = "diagram-lightbox-caption";
  overlay.appendChild(caption);

  var hint = document.createElement("p");
  hint.className = "diagram-lightbox-hint";
  hint.textContent = "Drag to pan · scroll or use + and − to zoom · double-click to reset";
  overlay.appendChild(hint);

  document.body.appendChild(overlay);

  var scale = 1;
  var tx = 0;
  var ty = 0;
  var drag = null;
  var lastFocus = null;
  var level = tools.querySelector("[data-zoom-level]");

  function apply() {
    stage.style.transform = "translate(" + tx + "px, " + ty + "px) scale(" + scale + ")";
    if (level) level.textContent = Math.round(scale * 100) + "%";
  }

  function reset() {
    scale = 1;
    tx = 0;
    ty = 0;
    apply();
    var svg = stage.querySelector("svg");
    if (!svg) return;
    var box = inner.getBoundingClientRect();
    var rect = svg.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    var fit = Math.min(1, box.width / rect.width, box.height / rect.height);
    if (fit < 0.98) {
      var cx = rect.left + rect.width / 2 - (box.left + box.width / 2);
      var cy = rect.top + rect.height / 2 - (box.top + box.height / 2);
      scale = Math.max(0.35, fit * 0.96);
      tx = -cx * scale;
      ty = -cy * scale;
      apply();
    }
  }

  function zoom(factor, clientX, clientY) {
    var next = Math.min(3.5, Math.max(0.5, scale * factor));
    if (next === scale) return;
    var box = inner.getBoundingClientRect();
    var px = clientX == null ? box.width / 2 : clientX - box.left - box.width / 2;
    var py = clientY == null ? box.height / 2 : clientY - box.top - box.height / 2;
    tx = px - (px - tx) * (next / scale);
    ty = py - (py - ty) * (next / scale);
    scale = next;
    apply();
  }

  function openViewer(figure) {
    var svg = figure.querySelector("svg");
    if (!svg) return;
    lastFocus = figure.querySelector(".doc-figure-open") || document.activeElement;
    stage.innerHTML = "";
    stage.appendChild(svg.cloneNode(true));
    var text = figure.querySelector("figcaption span");
    caption.textContent = text ? text.textContent : "Diagram";
    overlay.hidden = false;
    reset();
    document.body.classList.add("menu-open");
    var close = tools.querySelector("[data-zoom='close']");
    if (close) close.focus();
  }

  function closeViewer() {
    overlay.hidden = true;
    document.body.classList.remove("menu-open");
    stage.innerHTML = "";
    if (lastFocus) lastFocus.focus();
  }

  Array.prototype.forEach.call(document.querySelectorAll("[data-diagram-open]"), function (button) {
    button.addEventListener("click", function () {
      var figure = button.closest(".doc-figure");
      if (figure) openViewer(figure);
    });
  });

  tools.addEventListener("click", function (event) {
    var button = event.target.closest("button[data-zoom]");
    if (!button) return;
    var action = button.getAttribute("data-zoom");
    if (action === "in") zoom(1.2);
    else if (action === "out") zoom(0.83);
    else if (action === "reset") reset();
    else if (action === "close") closeViewer();
  });

  inner.addEventListener(
    "wheel",
    function (event) {
      event.preventDefault();
      zoom(event.deltaY > 0 ? 0.9 : 1.1, event.clientX, event.clientY);
    },
    { passive: false }
  );

  inner.addEventListener("pointerdown", function (event) {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    event.preventDefault();
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
    inner.classList.add("is-dragging");
    if (inner.setPointerCapture) {
      try {
        inner.setPointerCapture(event.pointerId);
      } catch (error) {
        /* best effort */
      }
    }
  });

  inner.addEventListener("pointermove", function (event) {
    if (!drag || drag.id !== event.pointerId) return;
    tx += event.clientX - drag.x;
    ty += event.clientY - drag.y;
    drag.x = event.clientX;
    drag.y = event.clientY;
    apply();
  });

  function release(event) {
    if (!drag || (event && drag.id !== event.pointerId)) return;
    drag = null;
    inner.classList.remove("is-dragging");
  }
  inner.addEventListener("pointerup", release);
  inner.addEventListener("pointercancel", release);

  inner.addEventListener("dblclick", reset);

  overlay.addEventListener("click", function (event) {
    if (event.target === overlay) closeViewer();
  });

  document.addEventListener("keydown", function (event) {
    if (overlay.hidden) return;
    if (event.key === "Escape") closeViewer();
    else if (event.key === "+" || event.key === "=") {
      event.preventDefault();
      zoom(1.2);
    } else if (event.key === "-") {
      event.preventDefault();
      zoom(0.83);
    } else if (event.key === "0") {
      event.preventDefault();
      reset();
    } else if (event.key === "ArrowLeft") {
      tx += 40;
      apply();
    } else if (event.key === "ArrowRight") {
      tx -= 40;
      apply();
    } else if (event.key === "ArrowUp") {
      ty += 40;
      apply();
    } else if (event.key === "ArrowDown") {
      ty -= 40;
      apply();
    }
  });
})();
