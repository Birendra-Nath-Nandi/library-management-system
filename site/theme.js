/* MIT Central Library — light and dark theme.
   The head script sets the theme before paint; this file wires the buttons. */
(function () {
  "use strict";

  var root = document.documentElement;
  var STORAGE_KEY = "mit-library-theme";
  var media = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;

  function current() {
    return root.getAttribute("data-theme") === "dark" ? "dark" : "light";
  }

  function sync() {
    var theme = current();
    var next = theme === "dark" ? "light" : "dark";
    var label = "Switch to " + next + " mode";
    Array.prototype.forEach.call(document.querySelectorAll("[data-theme-toggle]"), function (button) {
      button.setAttribute("aria-label", label);
      button.setAttribute("title", label);
      button.setAttribute("aria-pressed", theme === "dark" ? "true" : "false");
    });
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme === "dark" ? "#0f1118" : "#f5f6f9");
  }

  function apply(theme, remember) {
    root.setAttribute("data-theme", theme);
    root.style.colorScheme = theme;
    if (remember) {
      try {
        localStorage.setItem(STORAGE_KEY, theme);
      } catch (error) {
        /* private mode: the choice simply lasts for this page */
      }
    }
    sync();
  }

  function toggle() {
    apply(current() === "dark" ? "light" : "dark", true);
  }

  Array.prototype.forEach.call(document.querySelectorAll("[data-theme-toggle]"), function (button) {
    button.addEventListener("click", toggle);
  });

  if (media) {
    var onChange = function (event) {
      var saved = null;
      try {
        saved = localStorage.getItem(STORAGE_KEY);
      } catch (error) {
        saved = null;
      }
      if (!saved) apply(event.matches ? "dark" : "light", false);
    };
    if (media.addEventListener) media.addEventListener("change", onChange);
    else if (media.addListener) media.addListener(onChange);
  }

  /* keep other open tabs (showcase and docs) in step */
  window.addEventListener("storage", function (event) {
    if (event.key !== STORAGE_KEY) return;
    apply(event.newValue === "dark" ? "dark" : "light", false);
  });

  sync();
})();
