/* MIT Central Library — documentation behaviour.
   Copy buttons, a reading progress bar, an active table of contents and a
   keyboard-accessible diagram lightbox. No dependencies, no tracking. */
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

  /* ---------- diagram lightbox ---------- */
  var overlay = document.createElement("div");
  overlay.className = "diagram-lightbox";
  overlay.hidden = true;
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-label", "Expanded diagram");

  var inner = document.createElement("div");
  inner.className = "diagram-lightbox-inner";
  overlay.appendChild(inner);

  var close = document.createElement("button");
  close.type = "button";
  close.className = "diagram-lightbox-close";
  close.setAttribute("aria-label", "Close expanded diagram");
  close.textContent = "×";
  overlay.appendChild(close);

  document.body.appendChild(overlay);

  var lastFocus = null;

  function openLightbox(figure) {
    var svg = figure.querySelector("svg");
    if (!svg) return;
    lastFocus = figure;
    inner.innerHTML = "";
    inner.appendChild(svg.cloneNode(true));
    overlay.hidden = false;
    document.body.classList.add("menu-open");
    close.focus();
  }

  function closeLightbox() {
    overlay.hidden = true;
    document.body.classList.remove("menu-open");
    inner.innerHTML = "";
    if (lastFocus) lastFocus.focus();
  }

  Array.prototype.forEach.call(document.querySelectorAll(".doc-figure"), function (figure) {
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

  overlay.addEventListener("click", function (event) {
    if (event.target === overlay) closeLightbox();
  });
  close.addEventListener("click", closeLightbox);
  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && !overlay.hidden) closeLightbox();
  });
})();
