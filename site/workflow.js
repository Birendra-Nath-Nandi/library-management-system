/* MIT Central Library — interactive workflow diagrams.
   The hold lifecycle and the issue sequence are hand-built SVGs so they
   follow the light/dark theme instead of the old light-only Mermaid exports. */
(function () {
  "use strict";

  var HOLD = {
    ready: {
      label: "Ready",
      title: "Ready for pickup",
      text:
        "The copy is reserved and held behind the desk for three days. Availability shows the hold, so nobody else can take it.",
      chips: ["reservations row", "hold_ready notice", "availability"]
    },
    fulfilled: {
      label: "Fulfilled",
      title: "Issued to the member",
      text:
        "The desk scans the member card and issues the copy. The reservation closes and a loan is created in the same transaction.",
      chips: ["loan row", "copy on_loan", "reservation closed"]
    },
    expired: {
      label: "Expired",
      title: "The window closed",
      text:
        "Nobody collected it in time. The hold expires, the copy returns to the shelf and the next person in the queue is offered it.",
      chips: ["hold expired", "queue promoted", "copy released"]
    },
    cancelled: {
      label: "Cancelled",
      title: "The member withdrew",
      text:
        "The member cancels from their shelf. The copy is released immediately and the next waiting member moves up.",
      chips: ["hold cancelled", "queue promoted", "copy released"]
    }
  };

  function initHold() {
    var root = document.querySelector("[data-hold]");
    if (!root) return;

    var nodes = Array.prototype.slice.call(root.querySelectorAll("[data-hold-state]"));
    var detail = root.querySelector("[data-hold-detail]");
    var kicker = root.querySelector("[data-hold-kicker]");
    var title = root.querySelector("[data-hold-title]");
    var text = root.querySelector("[data-hold-text]");
    var chips = root.querySelector("[data-hold-chips]");
    var current = "ready";

    function render(state) {
      var data = HOLD[state];
      if (!data) return;
      current = state;
      nodes.forEach(function (node) {
        var on = node.getAttribute("data-hold-state") === state;
        node.classList.toggle("is-active", on);
        node.setAttribute("aria-pressed", on ? "true" : "false");
      });
      if (detail) detail.setAttribute("data-state", state);
      if (kicker) kicker.textContent = "State · " + data.label;
      if (title) title.textContent = data.title;
      if (text) text.textContent = data.text;
      if (chips) {
        chips.innerHTML = data.chips
          .map(function (chip) {
            return "<code>" + chip + "</code>";
          })
          .join("");
      }
    }

    nodes.forEach(function (node) {
      var state = node.getAttribute("data-hold-state");
      node.addEventListener("click", function () {
        render(state);
      });
      node.addEventListener("keydown", function (event) {
        if (event.key === "Enter" || event.key === " " || event.key === "Spacebar") {
          event.preventDefault();
          render(state);
        }
      });
    });

    render(current);
  }

  var SEQ = [
    {
      kicker: "Step 01 · Desk → issueLoan",
      text:
        "The librarian scans a member card and a copy barcode. The screen submits a typed tuple; no IDs are guessed on the client."
    },
    {
      kicker: "Step 02 · issueLoan → withEngine",
      text:
        "One transaction opens under advisory lock 727001, so two desks cannot issue the same copy or race a hold."
    },
    {
      kicker: "Step 03 · withEngine → Postgres",
      text:
        "A single working window is loaded for this transaction. Every rule below reads that same snapshot."
    },
    {
      kicker: "Step 04 · withEngine → Engine",
      text:
        "Eligibility runs first: account status, unpaid fines and loan limits. Only then does issueLoan write."
    },
    {
      kicker: "Step 05 · Engine → Postgres",
      text:
        "A loan row is inserted, the copy becomes on_loan and available_copies drops by one."
    },
    {
      kicker: "Step 06 · Engine → Postgres",
      text:
        "Any ready reservation for this title is fulfilled and the member's hold is closed."
    },
    {
      kicker: "Step 07 · Engine → Postgres",
      text:
        "The activity entry, notification and outbox e-mail are written inside the same transaction."
    },
    {
      kicker: "Step 08 · Postgres → Engine",
      text:
        "COMMIT. The database now holds the new truth; the result travels back with the before-housekeeping."
    },
    {
      kicker: "Step 09 · Engine → Desk",
      text:
        "A scope-computed patch folds into the browser snapshot. The desk sees the new loan without a refetch."
    }
  ];

  function initSequence() {
    var root = document.querySelector("[data-seq]");
    if (!root) return;

    var messages = Array.prototype.slice.call(root.querySelectorAll("[data-seq-step]"));
    var kicker = root.querySelector("[data-seq-kicker]");
    var text = root.querySelector("[data-seq-text]");
    var counter = root.querySelector("[data-seq-counter]");
    var playButton = root.querySelector("[data-seq-play]");
    var prevButton = root.querySelector("[data-seq-prev]");
    var nextButton = root.querySelector("[data-seq-next]");
    var index = 0;
    var timer = null;

    function render(next) {
      index = Math.max(0, Math.min(SEQ.length - 1, next));
      messages.forEach(function (message, i) {
        var on = i === index;
        message.classList.toggle("is-active", on);
        message.classList.toggle("is-past", i < index);
        message.setAttribute("aria-pressed", on ? "true" : "false");
      });
      if (kicker) kicker.textContent = SEQ[index].kicker;
      if (text) text.textContent = SEQ[index].text;
      if (counter) counter.textContent = index + 1 + " / " + SEQ.length;
      if (prevButton) prevButton.disabled = index === 0;
      if (nextButton) nextButton.disabled = index === SEQ.length - 1;
    }

    function stop() {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
      if (playButton) {
        playButton.textContent = "Play";
        playButton.setAttribute("aria-label", "Play the issue sequence");
        playButton.classList.remove("is-playing");
      }
    }

    function play() {
      if (timer) {
        stop();
        return;
      }
      if (index >= SEQ.length - 1) render(0);
      if (playButton) {
        playButton.textContent = "Pause";
        playButton.setAttribute("aria-label", "Pause the issue sequence");
        playButton.classList.add("is-playing");
      }
      timer = setInterval(function () {
        if (index >= SEQ.length - 1) {
          stop();
          return;
        }
        render(index + 1);
      }, 1600);
    }

    messages.forEach(function (message, i) {
      message.addEventListener("click", function () {
        stop();
        render(i);
      });
      message.addEventListener("keydown", function (event) {
        if (event.key === "Enter" || event.key === " " || event.key === "Spacebar") {
          event.preventDefault();
          stop();
          render(i);
        }
      });
    });

    if (playButton) playButton.addEventListener("click", play);
    if (prevButton) {
      prevButton.addEventListener("click", function () {
        stop();
        render(index - 1);
      });
    }
    if (nextButton) {
      nextButton.addEventListener("click", function () {
        stop();
        render(index + 1);
      });
    }

    render(0);
  }

  function ready(fn) {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", fn);
    } else {
      fn();
    }
  }

  ready(function () {
    initHold();
    initSequence();
  });
})();
