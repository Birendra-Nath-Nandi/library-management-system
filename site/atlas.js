/* MIT Central Library — interactive diagrams.
   A hand-built SVG system map, a relationship map and a loan journey.
   No dependencies, no tracking. Everything is rendered from data in this file. */
(function () {
  "use strict";

  var NS = "http://www.w3.org/2000/svg";
  var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function svgEl(name, attrs) {
    var el = document.createElementNS(NS, name);
    if (attrs) {
      Object.keys(attrs).forEach(function (key) {
        el.setAttribute(key, attrs[key]);
      });
    }
    return el;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function smoothPath(points) {
    if (!points || points.length < 2) return "";
    var d = "M" + points[0].x + " " + points[0].y;
    for (var i = 0; i < points.length - 1; i++) {
      var p0 = points[i - 1] || points[i];
      var p1 = points[i];
      var p2 = points[i + 1];
      var p3 = points[i + 2] || p2;
      var c1x = p1.x + (p2.x - p0.x) / 10;
      var c1y = p1.y + (p2.y - p0.y) / 10;
      var c2x = p2.x - (p3.x - p1.x) / 10;
      var c2y = p2.y - (p3.y - p1.y) / 10;
      d += " C" + c1x.toFixed(1) + " " + c1y.toFixed(1) + " " + c2x.toFixed(1) + " " + c2y.toFixed(1) + " " + p2.x + " " + p2.y;
    }
    return d;
  }

  function hexId(id) {
    return String(id).replace(/[^a-z0-9_-]/gi, "-");
  }

  /* ---------------------------------------------------------------
     Shared pan and zoom for an SVG with a <g data-world> inside.
     --------------------------------------------------------------- */

  function makeNavigator(svg, viewport, options) {
    var world = svg.querySelector("[data-world]");
    var min = options && options.min ? options.min : 0.72;
    var max = options && options.max ? options.max : 3.2;
    var initial = (options && options.initial) || { scale: 1, tx: 0, ty: 0 };
    var scale = initial.scale;
    var tx = initial.tx;
    var ty = initial.ty;
    var pointer = null;

    function apply() {
      world.setAttribute("transform", "translate(" + tx + " " + ty + ") scale(" + scale + ")");
    }

    function point(event) {
      var pt = svg.createSVGPoint();
      pt.x = event.clientX;
      pt.y = event.clientY;
      return pt.matrixTransform(svg.getScreenCTM().inverse());
    }

    function zoomBy(factor, clientX, clientY) {
      var p;
      if (clientX == null) {
        var box = svg.viewBox.baseVal;
        p = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      } else {
        p = point({ clientX: clientX, clientY: clientY });
      }
      var next = clamp(scale * factor, min, max);
      if (next === scale) return;
      tx = p.x - (p.x - tx) * (next / scale);
      ty = p.y - (p.y - ty) * (next / scale);
      scale = next;
      apply();
    }

    function reset() {
      scale = initial.scale;
      tx = initial.tx;
      ty = initial.ty;
      apply();
    }

    viewport.addEventListener(
      "wheel",
      function (event) {
        var expanded = viewport.closest(".is-expanded");
        if (!expanded && !event.ctrlKey && !event.metaKey) return;
        event.preventDefault();
        zoomBy(event.deltaY > 0 ? 0.9 : 1.1, event.clientX, event.clientY);
      },
      { passive: false }
    );

    viewport.addEventListener("pointerdown", function (event) {
      if (event.button !== 0 && event.pointerType === "mouse") return;
      if (event.target.closest(".atlas-node, .schema-node")) return;
      event.preventDefault();
      pointer = { id: event.pointerId, last: point(event), x: event.clientX, y: event.clientY };
      viewport.classList.add("is-dragging");
      if (viewport.setPointerCapture) {
        try {
          viewport.setPointerCapture(event.pointerId);
        } catch (error) {
          /* capture is best-effort */
        }
      }
    });

    viewport.addEventListener("pointermove", function (event) {
      if (!pointer || pointer.id !== event.pointerId) return;
      var p = point(event);
      tx += p.x - pointer.last.x;
      ty += p.y - pointer.last.y;
      pointer.last = p;
      apply();
    });

    function release(event) {
      if (!pointer || (event && pointer.id !== event.pointerId)) return;
      pointer = null;
      viewport.classList.remove("is-dragging");
    }
    viewport.addEventListener("pointerup", release);
    viewport.addEventListener("pointercancel", release);

    apply();
    return {
      zoomBy: zoomBy,
      reset: reset,
      fit: function () {
        scale = 1;
        tx = 0;
        ty = 0;
        apply();
      }
    };
  }

  /* ---------------------------------------------------------------
     Interactive system atlas
     --------------------------------------------------------------- */

  var LAYERS = [
    { id: "ui", num: "01", name: "Browser UI", short: "Browser UI", role: "Presentation" },
    { id: "state", num: "02", name: "Client state", short: "Client state", role: "Client state" },
    { id: "http", num: "03", name: "HTTP boundary", short: "HTTP boundary", role: "HTTP boundary" },
    { id: "services", num: "04", name: "Application services", short: "Services", role: "Application services" },
    { id: "domain", num: "05", name: "Domain engine", short: "Domain", role: "Domain" },
    { id: "persistence", num: "06", name: "Persistence", short: "Persistence", role: "Persistence" }
  ];

  var ATLAS_NODES = [
    {
      id: "catalog", layer: "ui", x: 130, y: 52, w: 200,
      title: "Catalog", sub: "browse, reserve, review",
      text: "Members search by title, author, ISBN, branch, semester or paper. Availability is scoped before the screen renders: on-loan and held copies are already subtracted.",
      meta: ["Next.js 14", "React 18", "Tailwind"],
      href: "./docs/workflows.html#3-finding-a-book", link: "Read the catalogue flow"
    },
    {
      id: "shelf", layer: "ui", x: 360, y: 52, w: 200,
      title: "My shelf", sub: "loans, renewals, returns",
      text: "My shelf is the member’s view of the same circulation records the desk uses: due dates, renewals, return requests and the digital card.",
      meta: ["React hooks", "Zustand selectors"],
      href: "./docs/user-guide.html", link: "Open the member guide"
    },
    {
      id: "desk", layer: "ui", x: 590, y: 52, w: 200,
      title: "Front desk", sub: "issue, return, collect",
      text: "The desk issues, returns, renews and collects fines. Scan a member card, scan a copy, and the same pure rules run without a second screen.",
      meta: ["Next.js 14", "ShadCN", "Barcode"],
      href: "./docs/workflows.html#4-borrowing", link: "See the borrowing flow"
    },
    {
      id: "reports", layer: "ui", x: 820, y: 52, w: 200,
      title: "Reports", sub: "circulation and insight",
      text: "Reports are built from loans that actually happened: circulation by month, popular titles, overdue exposure and reading-room use. No separate spreadsheet.",
      meta: ["Charts", "CSV export", "Scoped data"],
      href: "./docs/architecture.html#9-analytics", link: "Read about analytics"
    },
    {
      id: "snapshot", layer: "state", x: 220, y: 172, w: 230,
      title: "Shared snapshot", sub: "one scoped copy of the library",
      text: "The first load returns one role-scoped snapshot. Every later action returns a patch, so the screen keeps one copy of the library instead of refetching everything.",
      meta: ["Zustand 5", "TypeScript"],
      href: "./docs/architecture.html#8-client-state-and-synchronisation", link: "Read about synchronisation"
    },
    {
      id: "hooks", layer: "state", x: 520, y: 172, w: 220,
      title: "Selector hooks", sub: "derive loans, queues, reports",
      text: "Selector hooks derive exactly what a component needs from the snapshot. A loan row, a queue position and a report are all views of the same state.",
      meta: ["React hooks", "Memoised selectors"],
      href: "./docs/architecture.html#8-client-state-and-synchronisation", link: "Read about selector hooks"
    },
    {
      id: "patch", layer: "state", x: 820, y: 172, w: 220,
      title: "Patch applier", sub: "fold the reply into the screen",
      text: "A patch is computed from the caller’s scope. It can only contain rows that caller could already read, so synchronisation cannot leak a record.",
      meta: ["Patches", "Scoped", "No refetch"],
      href: "./docs/security.html", link: "Read the scoping rules"
    },
    {
      id: "cookie", layer: "http", x: 150, y: 292, w: 210,
      title: "Session cookie", sub: "signed, HttpOnly, SameSite",
      text: "The session is a signed JWT in an HttpOnly, SameSite=Lax cookie. Writes also check Origin, so a cross-site form cannot borrow a book.",
      meta: ["JWT", "SameSite=Lax", "Origin check"],
      href: "./docs/security.html", link: "Read the session rules"
    },
    {
      id: "zod", layer: "http", x: 440, y: 292, w: 200,
      title: "Zod validation", sub: "bounded, stripped tuples",
      text: "Every action has a Zod tuple. Unknown fields are stripped and every string, number and date is bounded before a service or rule sees the input.",
      meta: ["Zod", "Tuples", "No partial write"],
      href: "./docs/api.html", link: "Open the API reference"
    },
    {
      id: "route", layer: "http", x: 720, y: 292, w: 250,
      title: "Route handlers", sub: "the only HTTP door",
      text: "Reads return a scoped snapshot; writes call one named action and return a result plus a patch. Reads and writes are dynamic and marked no-store.",
      meta: ["Route handlers", "gzip", "no-store"],
      href: "./docs/api.html", link: "Open the API reference"
    },
    {
      id: "registry", layer: "services", x: 125, y: 412, w: 200,
      title: "Action registry", sub: "named mutations and roles",
      text: "The action registry names every mutation and the roles allowed to run it. An action that is not registered cannot be called, even by a signed-in user.",
      meta: ["TypeScript", "Role checks"],
      href: "./docs/architecture.html#5-action-registry", link: "Read about the registry"
    },
    {
      id: "txn", layer: "services", x: 365, y: 412, w: 180,
      title: "Transaction", sub: "one lock, one commit",
      text: "One transaction per action, serialised by advisory lock 727001. It contains the rule check, the diff, the activity entry and any queued e-mail.",
      meta: ["Advisory lock", "ACID"],
      href: "./docs/architecture.html#4-request-lifecycle", link: "Follow the request lifecycle"
    },
    {
      id: "scope", layer: "services", x: 590, y: 412, w: 210,
      title: "Snapshot & scope", sub: "what this actor may see",
      text: "Scoping decides what the actor may see. The same action returns different snapshots and patches to a member, an assistant and a librarian.",
      meta: ["Scoped reads", "Permissions"],
      href: "./docs/security.html", link: "Read the permission model"
    },
    {
      id: "analytics", layer: "services", x: 845, y: 412, w: 190,
      title: "Analytics", sub: "computed from the same window",
      text: "Analytics is computed from the scoped window, not from a separate warehouse, so the numbers agree with the desk and the member’s own shelf.",
      meta: ["Aggregates", "CSV"],
      href: "./docs/architecture.html#9-analytics", link: "Read about analytics"
    },
    {
      id: "eligibility", layer: "domain", x: 125, y: 532, w: 190,
      title: "Eligibility", sub: "status, fines, limits",
      text: "Eligibility checks membership status, unpaid fines, loan limits and duplicate open loans before a copy is offered. The check is a pure function.",
      meta: ["Pure functions", "No I/O"],
      href: "./docs/workflows.html#4-borrowing", link: "See the borrowing rules"
    },
    {
      id: "circulation", layer: "domain", x: 355, y: 532, w: 200,
      title: "Circulation", sub: "issue, return, renew, fulfil",
      text: "Issue, return, renew and fulfil are pure functions. They take data in and return a result; they do not read the clock or the database.",
      meta: ["Pure functions", "Calendar-aware"],
      href: "./docs/workflows.html#4-borrowing", link: "Follow circulation"
    },
    {
      id: "holds", layer: "domain", x: 600, y: 532, w: 170,
      title: "Holds", sub: "queue, pickup, expiry",
      text: "Holds expire, promote the next person in the queue and reserve a copy for pickup. The queue is ordered by creation time, never by refresh order.",
      meta: ["Queue", "Pickup window"],
      href: "./docs/workflows.html#42-join-the-waitlist-no-copy-free", link: "Read the waitlist flow"
    },
    {
      id: "fines", layer: "domain", x: 815, y: 532, w: 175,
      title: "Fines", sub: "days × daily rate",
      text: "Fines are calendar-based: days after the due date × the daily rate, with adjustments and waivers kept as audited rows rather than silent edits.",
      meta: ["₹2/day default", "Audited"],
      href: "./docs/workflows.html#5-returning-a-book-and-fines", link: "Read the fine rules"
    },
    {
      id: "repo", layer: "persistence", x: 180, y: 652, w: 220,
      title: "Repository", sub: "load a window, save a diff",
      text: "The repository loads only the rows an action needs and saves only the difference. Every statement is parameterised.",
      meta: ["Parameterised SQL", "Windowed reads"],
      href: "./docs/database.html", link: "Read the database guide"
    },
    {
      id: "postgres", layer: "persistence", x: 460, y: 652, w: 260,
      title: "PostgreSQL / PGlite", sub: "the durable library",
      text: "Hosted PostgreSQL in production; PGlite — a real Postgres in one file — for the demo. Eighteen tables with foreign keys and unique constraints.",
      meta: ["PostgreSQL", "PGlite", "18 tables"],
      href: "./docs/database.html", link: "Open the schema"
    },
    {
      id: "migrations", layer: "persistence", x: 780, y: 652, w: 220,
      title: "Migrations", sub: "append-only history",
      text: "Migrations are append-only and run once under a lock. The schema moves forward; it never rewrites history.",
      meta: ["Migrations", "Run once"],
      href: "./docs/database.html", link: "Read about migrations"
    }
  ];

  var ATLAS_EDGES = [
    ["catalog", "snapshot"], ["shelf", "snapshot"], ["desk", "snapshot"], ["reports", "snapshot"],
    ["snapshot", "route"], ["hooks", "route"], ["patch", "snapshot"],
    ["cookie", "route"], ["zod", "route"],
    ["route", "registry"],
    ["registry", "txn"], ["txn", "scope"], ["scope", "analytics"],
    ["registry", "eligibility"], ["txn", "circulation"], ["scope", "holds"], ["analytics", "fines"],
    ["eligibility", "repo"], ["circulation", "repo"], ["holds", "repo"], ["fines", "repo"],
    ["repo", "postgres"], ["migrations", "postgres"],
    ["patch", "catalog"]
  ];

  var TRACE = [
    { node: "catalog", text: "A member taps <strong>Reserve for pickup</strong> on a title with a free copy." },
    { node: "snapshot", text: "The screen reads the one scoped snapshot and calls the named action. Nothing is guessed on the client." },
    { node: "route", text: "<strong>POST /api/actions/reserve</strong>. The route checks Origin, then verifies the signed session cookie." },
    { node: "registry", text: "The action registry confirms a member may reserve, and Zod validates the tuple before any rule runs." },
    { node: "txn", text: "One transaction begins under advisory lock <strong>727001</strong>. From here, writes are serialised." },
    { node: "circulation", text: "Pure rules run: eligibility, limits, stock and existing holds. <strong>Nothing is written yet.</strong>" },
    { node: "repo", text: "The diff is saved: the reservation, the notification and the activity entry, all inside the same transaction." },
    { node: "postgres", text: "<strong>Commit.</strong> Postgres now holds the new truth; before-housekeeping is returned with the result." },
    { node: "patch", text: "A scope-computed patch travels back and folds into the browser snapshot. No refetch." },
    { node: "catalog", text: "The availability count updates. One screen, one truth and <strong>no stale second copy</strong>." }
  ];

  var ARROW =
    '<svg class="icon" aria-hidden="true"><use href="#i-arrow" /></svg>';

  function initSystemAtlas() {
    var root = document.querySelector("[data-atlas]");
    if (!root) return;
    var svg = root.querySelector("[data-atlas-svg]");
    var viewport = root.querySelector("[data-atlas-viewport]");
    var tip = root.querySelector("[data-atlas-tip]");
    var detail = root.querySelector("[data-atlas-detail]");
    var caption = root.querySelector("[data-atlas-caption]");
    var counter = root.querySelector("[data-atlas-counter]");
    var progressBar = root.querySelector("[data-atlas-progress]");
    var stepsList = root.querySelector("[data-atlas-steps]");
    var playButton = root.querySelector("[data-atlas-trace]");
    var playLabel = playButton ? playButton.querySelector(".atlas-play-label") : null;
    if (!svg || !viewport) return;

    var layerIndex = {};
    LAYERS.forEach(function (layer, index) {
      layerIndex[layer.id] = { layer: layer, index: index };
    });

    var nodeById = {};
    var nodeEls = [];
    var edgeEls = [];
    var neighbors = {};
    var selected = null;
    var hovered = null;
    var trace = { progress: 0, step: -1, playing: false, raf: 0, last: 0, done: false };
    var route = null;
    var packet = null;
    var halo = null;
    var routeLength = 0;

    svg.setAttribute("viewBox", "0 0 1160 780");
    svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
    var world = svgEl("g", { "data-world": "" });
    svg.appendChild(world);

    /* layer bands */
    LAYERS.forEach(function (layer, index) {
      var top = 18 + index * 120;
      var band = svgEl("rect", { class: "atlas-band", x: 12, y: top, width: 1136, height: 112, rx: 14 });
      world.appendChild(band);
      var num = svgEl("text", { class: "atlas-band-num", x: 24, y: top + 30 });
      num.textContent = layer.num;
      world.appendChild(num);
      var name = svgEl("text", { class: "atlas-band-label", x: 24, y: top + 50 });
      name.textContent = layer.short;
      world.appendChild(name);
    });

    /* nodes and neighbor table */
    ATLAS_NODES.forEach(function (node) {
      node.h = 56;
      nodeById[node.id] = node;
      neighbors[node.id] = {};
    });

    ATLAS_EDGES.forEach(function (pair) {
      neighbors[pair[0]][pair[1]] = true;
      neighbors[pair[1]][pair[0]] = true;
    });

    /* edges */
    ATLAS_EDGES.forEach(function (pair) {
      var a = nodeById[pair[0]];
      var b = nodeById[pair[1]];
      if (!a || !b) return;
      var d;
      if (a.layer === b.layer) {
        var y = a.y + a.h / 2;
        var right = a.x < b.x;
        var sx = right ? a.x + a.w : a.x;
        var tx = right ? b.x : b.x + b.w;
        d = "M" + sx + " " + y + " C" + (sx + (right ? 34 : -34)) + " " + y + " " + (tx + (right ? -34 : 34)) + " " + y + " " + tx + " " + y;
      } else {
        var down = a.y < b.y;
        var cx = a.x + a.w / 2;
        var cy = down ? a.y + a.h : a.y;
        var dx = b.x + b.w / 2;
        var dy = down ? b.y : b.y + b.h;
        var mid = (cy + dy) / 2;
        d = "M" + cx + " " + cy + " C" + cx + " " + mid + " " + dx + " " + mid + " " + dx + " " + dy;
      }
      var path = svgEl("path", { class: "atlas-edge", d: d, "data-from": a.id, "data-to": b.id });
      world.appendChild(path);
      edgeEls.push({ el: path, from: a.id, to: b.id });
    });

    /* trace route sits under the node cards, above the relationship lines */
    var tracePoints = TRACE.map(function (step) {
      var node = nodeById[step.node];
      return { x: node.x + node.w / 2, y: node.y + node.h / 2 };
    });
    route = svgEl("path", { class: "atlas-trace-route", d: smoothPath(tracePoints) });
    world.appendChild(route);
    routeLength = route.getTotalLength();
    route.style.strokeDasharray = String(routeLength);
    route.style.strokeDashoffset = String(routeLength);
    route.style.opacity = "0";

    /* nodes on top of edges */
    ATLAS_NODES.forEach(function (node) {
      var g = svgEl("g", {
        class: "atlas-node",
        "data-node": node.id,
        tabindex: "0",
        role: "button",
        "aria-label": node.title + ", " + node.sub
      });
      var rect = svgEl("rect", { x: node.x, y: node.y, width: node.w, height: node.h, rx: 12 });
      g.appendChild(rect);
      var dot = svgEl("circle", { class: "atlas-node-dot", cx: node.x + node.w - 15, cy: node.y + 16, r: 3 });
      g.appendChild(dot);
      var title = svgEl("text", { class: "atlas-node-title", x: node.x + 14, y: node.y + 24 });
      title.textContent = node.title;
      g.appendChild(title);
      var sub = svgEl("text", { class: "atlas-node-sub", x: node.x + 14, y: node.y + 41 });
      sub.textContent = node.sub;
      g.appendChild(sub);
      node.el = g;
      nodeEls.push(node);

      g.addEventListener("pointerenter", function (event) {
        hovered = node.id;
        paint(node.id);
        showTip(node, event);
      });
      g.addEventListener("pointermove", function (event) {
        moveTip(event);
      });
      g.addEventListener("pointerleave", function () {
        hovered = null;
        hideTip();
        paint(selected || traceNodeId());
      });
      g.addEventListener("click", function () {
        selectNode(node.id, true);
      });
      g.addEventListener("focus", function () {
        hovered = node.id;
        paint(node.id);
        var box = g.getBoundingClientRect();
        showTipAt(node, box.left + box.width / 2, box.top);
      });
      g.addEventListener("blur", function () {
        hovered = null;
        hideTip();
        paint(selected || traceNodeId());
      });
      g.addEventListener("keydown", function (event) {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          selectNode(node.id, true);
        }
      });
      world.appendChild(g);
    });

    /* trace packet on top of everything */
    halo = svgEl("circle", { class: "atlas-trace-halo", r: 17, cx: -40, cy: -40, visibility: "hidden" });
    packet = svgEl("circle", { class: "atlas-trace-packet", r: 7, cx: -40, cy: -40, visibility: "hidden" });
    world.appendChild(halo);
    world.appendChild(packet);

    var compact = window.matchMedia("(max-width: 720px)").matches;
    var start = nodeById.catalog;
    var initial = compact
      ? { scale: 2.3, tx: 580 - (start.x + start.w / 2) * 2.3, ty: 390 - (start.y + start.h / 2) * 2.3 }
      : { scale: 1, tx: 0, ty: 0 };
    var nav = makeNavigator(svg, viewport, { min: 0.72, max: 3.2, initial: initial });

    var hint = root.querySelector(".atlas-hint");
    if (hint && window.matchMedia("(pointer: coarse)").matches) {
      hint.textContent = "Drag to pan · use + / − to zoom";
    }

    function layerOf(node) {
      return layerIndex[node.layer].layer;
    }

    function detailHtml(node) {
      var layer = layerOf(node);
      var meta = node.meta.map(function (item) {
        return "<span>" + item + "</span>";
      }).join("");
      return (
        '<p class="atlas-detail-kicker">Layer ' + layer.num + " · " + layer.role + "</p>" +
        "<h3>" + node.title + "</h3>" +
        "<p>" + node.text + "</p>" +
        '<div class="atlas-detail-meta">' + meta + "</div>" +
        '<a class="text-link" href="' + node.href + '">' + node.link + " " + ARROW + "</a>"
      );
    }

    function selectNode(id, updateTrace) {
      var node = nodeById[id];
      if (!node) return;
      selected = id;
      if (detail) detail.innerHTML = detailHtml(node);
      paint(id);
      if (updateTrace) {
        var index = TRACE.findIndex(function (step) {
          return step.node === id;
        });
        if (index >= 0) pauseTrace();
        if (index >= 0 && trace.step !== index) {
          setTraceStep(index);
        }
      }
    }

    function paint(id) {
      var set = id ? neighbors[id] || {} : {};
      nodeEls.forEach(function (node) {
        var active = node.id === id;
        node.el.classList.toggle("is-active", active);
        node.el.classList.toggle("is-near", !active && !!set[node.id]);
        node.el.classList.toggle("is-dim", !!id && !active && !set[node.id]);
      });
      edgeEls.forEach(function (edge) {
        var hit = !!id && (edge.from === id || edge.to === id);
        edge.el.classList.toggle("is-lit", hit);
        edge.el.classList.toggle("is-dim", !!id && !hit);
      });
    }

    function showTip(node, event) {
      if (!tip) return;
      var layer = layerOf(node);
      tip.innerHTML = "<strong>" + node.title + "</strong><span>" + node.sub + " · " + layer.name + "</span>";
      tip.hidden = false;
      moveTip(event);
    }

    function showTipAt(node, clientX, clientY) {
      if (!tip) return;
      var layer = layerOf(node);
      tip.innerHTML = "<strong>" + node.title + "</strong><span>" + node.sub + " · " + layer.name + "</span>";
      tip.hidden = false;
      placeTip(clientX, clientY);
    }

    function moveTip(event) {
      placeTip(event.clientX, event.clientY);
    }

    /* Keep the card inside the map: clamp it sideways and flip it below the
       pointer when there is no room above, so it never clips at the top. */
    function placeTip(clientX, clientY) {
      if (!tip || tip.hidden) return;
      var box = viewport.getBoundingClientRect();
      var pad = 8;
      var half = tip.offsetWidth / 2;
      var min = pad + half;
      var max = box.width - pad - half;
      var left = max > min ? clamp(clientX - box.left, min, max) : box.width / 2;
      var top = clientY - box.top;
      var below = top - tip.offsetHeight - 12 < pad;
      tip.classList.toggle("is-below", below);
      tip.style.left = left + "px";
      tip.style.top = top + "px";
    }

    function hideTip() {
      if (tip) tip.hidden = true;
    }

    function traceNodeId() {
      return trace.step >= 0 ? TRACE[trace.step].node : null;
    }

    function paintTraceNode() {
      nodeEls.forEach(function (node) {
        node.el.classList.toggle("is-trace", node.id === traceNodeId());
      });
    }

    function setTraceStep(index, options) {
      var step = clamp(index, 0, TRACE.length - 1);
      trace.step = step;
      trace.progress = step / (TRACE.length - 1);
      if (!options || !options.keepDetail) selectNode(TRACE[step].node, false);
      if (caption) caption.innerHTML = TRACE[step].text;
      if (counter) counter.textContent = step + 1 + " / " + TRACE.length;
      if (progressBar) progressBar.style.width = trace.progress * 100 + "%";
      Array.prototype.forEach.call(stepsList ? stepsList.children : [], function (button, i) {
        button.setAttribute("aria-current", i === step ? "step" : "false");
      });
      paintTraceNode();
      updatePacket();
    }

    function updatePacket() {
      if (!route || !packet || !halo) return;
      var length = routeLength * trace.progress;
      route.style.strokeDashoffset = String(routeLength - length);
      route.style.opacity = trace.progress > 0 ? "1" : "0";
      if (trace.progress > 0) {
        var point = route.getPointAtLength(length);
        packet.setAttribute("cx", point.x);
        packet.setAttribute("cy", point.y);
        halo.setAttribute("cx", point.x);
        halo.setAttribute("cy", point.y);
        packet.setAttribute("visibility", "visible");
        halo.setAttribute("visibility", "visible");
      } else {
        packet.setAttribute("visibility", "hidden");
        halo.setAttribute("visibility", "hidden");
      }
    }

    function setPlayState(playing) {
      trace.playing = playing;
      if (playButton) {
        playButton.classList.toggle("is-playing", playing);
        playButton.setAttribute("aria-pressed", playing ? "true" : "false");
      }
    }

    function pauseTrace() {
      if (!trace.playing) return;
      setPlayState(false);
      window.cancelAnimationFrame(trace.raf);
      trace.last = 0;
      if (playLabel) playLabel.textContent = trace.done ? "Replay" : "Resume";
    }

    function playTrace() {
      if (reduced) {
        var next = trace.step < TRACE.length - 1 ? trace.step + 1 : 0;
        setTraceStep(next);
        trace.done = next === TRACE.length - 1;
        if (playLabel) playLabel.textContent = trace.done ? "Replay" : "Next step";
        return;
      }
      if (compact) nav.fit();
      if (trace.done || trace.progress >= 1) {
        trace.progress = 0;
        trace.step = -1;
        route.style.strokeDashoffset = String(routeLength);
        route.style.opacity = "0";
        if (stepsList) {
          Array.prototype.forEach.call(stepsList.children, function (button) {
            button.setAttribute("aria-current", "false");
          });
        }
      }
      trace.done = false;
      setPlayState(true);
      if (playLabel) playLabel.textContent = "Pause";
      if (trace.step < 0) setTraceStep(0, { keepDetail: true });
      trace.last = 0;
      trace.raf = window.requestAnimationFrame(tick);
    }

    function tick(now) {
      if (!trace.playing) return;
      if (!trace.last) trace.last = now;
      var delta = now - trace.last;
      trace.last = now;
      var duration = (TRACE.length - 1) * 1050;
      trace.progress = Math.min(1, trace.progress + delta / duration);
      var step = Math.min(TRACE.length - 1, Math.floor(trace.progress * (TRACE.length - 1) + 0.45));
      if (step !== trace.step) setTraceStep(step);
      else {
        if (progressBar) progressBar.style.width = trace.progress * 100 + "%";
        updatePacket();
      }
      if (trace.progress >= 1) {
        setPlayState(false);
        trace.done = true;
        if (playLabel) playLabel.textContent = "Replay";
        return;
      }
      trace.raf = window.requestAnimationFrame(tick);
    }

    /* step buttons */
    if (stepsList) {
      TRACE.forEach(function (step, index) {
        var li = document.createElement("li");
        var button = document.createElement("button");
        button.type = "button";
        button.className = "trace-step";
        button.textContent = String(index + 1).padStart(2, "0");
        button.setAttribute("aria-label", "Step " + (index + 1) + ": " + nodeById[step.node].title);
        button.addEventListener("click", function () {
          pauseTrace();
          trace.done = false;
          if (playLabel) playLabel.textContent = "Resume";
          setTraceStep(index);
        });
        li.appendChild(button);
        stepsList.appendChild(li);
      });
    }

    if (playButton) {
      playButton.addEventListener("click", function () {
        if (trace.playing) pauseTrace();
        else playTrace();
      });
    }

    /* zoom controls */
    Array.prototype.forEach.call(root.querySelectorAll("[data-atlas-zoom]"), function (button) {
      button.addEventListener("click", function () {
        nav.zoomBy(button.getAttribute("data-atlas-zoom") === "in" ? 1.2 : 0.83);
      });
    });
    var reset = root.querySelector("[data-atlas-reset]");
    if (reset) reset.addEventListener("click", resetToStart);

    /* full screen */
    var expand = root.querySelector("[data-atlas-expand]");
    var close = root.querySelector("[data-atlas-close]");
    var lastFocus = null;
    function toggleExpand(force) {
      var open = typeof force === "boolean" ? force : !root.classList.contains("is-expanded");
      root.classList.toggle("is-expanded", open);
      document.body.classList.toggle("atlas-open", open);
      if (expand) {
        expand.setAttribute("aria-expanded", open ? "true" : "false");
        expand.textContent = open ? "Collapse" : "Expand";
      }
      if (open) {
        lastFocus = document.activeElement;
        if (close) close.focus();
      } else if (lastFocus) {
        lastFocus.focus();
      }
    }
    if (expand) expand.addEventListener("click", function () { toggleExpand(); });
    if (close) close.addEventListener("click", function () { toggleExpand(false); });
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && root.classList.contains("is-expanded")) toggleExpand(false);
    });

    /* start state — also used by Reset and double-click */
    function resetToStart() {
      pauseTrace();
      trace.progress = 0;
      trace.step = -1;
      trace.done = false;
      route.style.strokeDashoffset = String(routeLength);
      route.style.opacity = "0";
      if (progressBar) progressBar.style.width = "0%";
      if (counter) counter.textContent = "0 / " + TRACE.length;
      if (caption) {
        caption.innerHTML = "Press <strong>Trace a borrow</strong> to follow one write from a screen to the database and back.";
      }
      if (playLabel) playLabel.textContent = "Trace a borrow";
      Array.prototype.forEach.call(stepsList ? stepsList.children : [], function (button) {
        button.setAttribute("aria-current", "false");
      });
      nodeEls.forEach(function (node) {
        node.el.classList.remove("is-trace");
      });
      packet.setAttribute("visibility", "hidden");
      halo.setAttribute("visibility", "hidden");
      hovered = null;
      hideTip();
      selectNode("catalog", false);
      setPlayState(false);
      nav.reset();
    }

    resetToStart();
    viewport.addEventListener("dblclick", resetToStart);
  }

  /* ---------------------------------------------------------------
     Interactive relationship map
     --------------------------------------------------------------- */

  var TABLES = [
    { id: "users", target: "users", group: "people", x: 24, y: 70, title: "users", sub: "people", count: "12 fields" },
    { id: "credentials", target: "credentials", group: "people", x: 24, y: 142, title: "credentials", sub: "passwords", count: "5 fields" },
    { id: "email_prefs", target: "email-prefs", group: "people", x: 24, y: 214, title: "email_prefs", sub: "consent", count: "3 fields" },
    { id: "loans", target: "loans", group: "circulation", x: 236, y: 70, title: "loans", sub: "circulation", count: "9 fields" },
    { id: "reservations", target: "reservations", group: "circulation", x: 236, y: 142, title: "reservations", sub: "holds", count: "7 fields" },
    { id: "fines", target: "fines", group: "circulation", x: 236, y: 214, title: "fines", sub: "money", count: "7 fields" },
    { id: "visits", target: "visits", group: "circulation", x: 236, y: 286, title: "visits", sub: "reading room", count: "4 fields" },
    { id: "books", target: "books", group: "catalogue", x: 448, y: 70, title: "books", sub: "titles", count: "10 fields" },
    { id: "copies", target: "copies", group: "catalogue", x: 448, y: 142, title: "copies", sub: "physical", count: "6 fields" },
    { id: "reviews", target: "reviews", group: "catalogue", x: 448, y: 214, title: "reviews", sub: "ratings", count: "6 fields" },
    { id: "wishlist", target: "wishlist", group: "catalogue", x: 448, y: 286, title: "wishlist", sub: "saved", count: "3 fields" },
    { id: "notifications", target: "notifications", group: "records", x: 660, y: 70, title: "notifications", sub: "alerts", count: "6 fields" },
    { id: "outbox", target: "outbox", group: "records", x: 660, y: 142, title: "outbox", sub: "e-mail", count: "6 fields" },
    { id: "book_requests", target: "book-requests", group: "records", x: 660, y: 214, title: "book_requests", sub: "asks", count: "6 fields" },
    { id: "notices", target: "notices", group: "records", x: 660, y: 286, title: "notices", sub: "board", count: "5 fields" },
    { id: "activity", target: "activity", group: "system", x: 872, y: 70, title: "activity", sub: "audit", count: "6 fields" },
    { id: "settings", target: "settings", group: "system", x: 872, y: 142, title: "settings", sub: "rules", count: "9 fields" },
    { id: "migrations", target: "migrations", group: "system", x: 872, y: 214, title: "migrations", sub: "versions", count: "2 fields" }
  ];

  var SCHEMA_EDGES = [
    ["users", "credentials"], ["users", "email_prefs"],
    ["users", "loans"], ["users", "reservations"], ["users", "fines"], ["users", "visits"],
    ["books", "copies"], ["books", "reviews"], ["books", "wishlist"],
    ["books", "loans"], ["books", "reservations"], ["books", "notifications"],
    ["copies", "loans"],
    ["loans", "fines"], ["loans", "reservations"],
    ["notifications", "outbox"], ["notifications", "book_requests"]
  ];

  var GROUPS = [
    { id: "people", title: "People" },
    { id: "circulation", title: "Circulation" },
    { id: "catalogue", title: "Catalogue" },
    { id: "records", title: "Desk & records" },
    { id: "system", title: "System" }
  ];

  function initSchemaAtlas() {
    var root = document.querySelector("[data-schema]");
    if (!root) return;
    var svg = root.querySelector("[data-schema-svg]");
    var viewport = root.querySelector("[data-schema-viewport]");
    var tip = root.querySelector("[data-schema-tip]");
    if (!svg || !viewport) return;

    var tableById = {};
    var nodes = [];
    var edges = [];
    var neighbors = {};
    var selected = null;
    var hovered = null;

    var xByGroup = { people: 24, circulation: 236, catalogue: 448, records: 660, system: 872 };
    var w = 156;
    var h = 52;

    svg.setAttribute("viewBox", "0 0 1080 400");
    svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
    var world = svgEl("g", { "data-world": "" });
    svg.appendChild(world);

    GROUPS.forEach(function (group) {
      var label = svgEl("text", { class: "schema-group-label", x: xByGroup[group.id], y: 34 });
      label.textContent = group.title;
      world.appendChild(label);
    });

    TABLES.forEach(function (table) {
      table.w = w;
      table.h = h;
      tableById[table.id] = table;
      neighbors[table.id] = {};
    });

    SCHEMA_EDGES.forEach(function (pair) {
      neighbors[pair[0]][pair[1]] = true;
      neighbors[pair[1]][pair[0]] = true;
    });

    SCHEMA_EDGES.forEach(function (pair) {
      var a = tableById[pair[0]];
      var b = tableById[pair[1]];
      if (!a || !b) return;
      var d;
      if (a.x === b.x) {
        var down = a.y < b.y;
        var cx = a.x + w / 2;
        var cy = down ? a.y + h : a.y;
        var dy = down ? b.y : b.y + h;
        d = "M" + cx + " " + cy + " L" + cx + " " + dy;
      } else {
        var right = a.x < b.x;
        var sx = right ? a.x + w : a.x;
        var sy = a.y + h / 2;
        var tx = right ? b.x : b.x + w;
        var ty = b.y + h / 2;
        var bend = Math.max(24, Math.abs(tx - sx) * 0.42);
        d = "M" + sx + " " + sy + " C" + (sx + (right ? bend : -bend)) + " " + sy + " " + (tx + (right ? -bend : bend)) + " " + ty + " " + tx + " " + ty;
      }
      var path = svgEl("path", { class: "schema-edge", d: d, "data-from": a.id, "data-to": b.id });
      world.appendChild(path);
      edges.push({ el: path, from: a.id, to: b.id });
    });

    TABLES.forEach(function (table) {
      var g = svgEl("g", {
        class: "schema-node",
        "data-table": table.id,
        tabindex: "0",
        role: "button",
        "aria-label": table.title + ", " + table.sub + ", " + table.count
      });
      g.appendChild(svgEl("rect", { x: table.x, y: table.y, width: w, height: h, rx: 10 }));
      var name = svgEl("text", { class: "schema-name", x: table.x + 12, y: table.y + 22 });
      name.textContent = table.title;
      g.appendChild(name);
      var sub = svgEl("text", { class: "schema-sub", x: table.x + 12, y: table.y + 38 });
      sub.textContent = table.sub;
      g.appendChild(sub);
      var count = svgEl("text", { class: "schema-count", x: table.x + w - 13, y: table.y + 22, "text-anchor": "end" });
      count.textContent = table.count;
      g.appendChild(count);
      table.el = g;
      nodes.push(table);

      g.addEventListener("pointerenter", function (event) {
        hovered = table.id;
        paint(table.id);
        showTip(table, event);
      });
      g.addEventListener("pointermove", function (event) {
        moveTip(event);
      });
      g.addEventListener("pointerleave", function () {
        hovered = null;
        hideTip();
        paint(selected);
      });
      g.addEventListener("click", function () {
        activate(table);
      });
      g.addEventListener("focus", function () {
        hovered = table.id;
        paint(table.id);
      });
      g.addEventListener("blur", function () {
        hovered = null;
        paint(selected);
      });
      g.addEventListener("keydown", function (event) {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          activate(table);
        }
      });
      world.appendChild(g);
    });

    var compact = window.matchMedia("(max-width: 720px)").matches;
    var initial = compact
      ? { scale: 2.3, tx: 540 - 420 * 2.3, ty: 200 - 180 * 2.3 }
      : { scale: 1, tx: 0, ty: 0 };
    var nav = makeNavigator(svg, viewport, { min: 0.7, max: 3.4, initial: initial });

    var hint = root.querySelector(".atlas-hint");
    if (hint && window.matchMedia("(pointer: coarse)").matches) {
      hint.textContent = "Drag to pan · use + / − to zoom";
    }

    function paint(id) {
      var set = id ? neighbors[id] || {} : {};
      nodes.forEach(function (node) {
        var active = node.id === id;
        node.el.classList.toggle("is-active", active);
        node.el.classList.toggle("is-near", !active && !!set[node.id]);
        node.el.classList.toggle("is-dim", !!id && !active && !set[node.id]);
      });
      edges.forEach(function (edge) {
        var hit = !!id && (edge.from === id || edge.to === id);
        edge.el.classList.toggle("is-lit", hit);
        edge.el.classList.toggle("is-dim", !!id && !hit);
      });
    }

    function activate(table) {
      selected = table.id;
      paint(table.id);
      var chip = document.getElementById("tbl-tab-" + table.target);
      if (chip) chip.click();
    }

    function showTip(table, event) {
      if (!tip) return;
      tip.innerHTML = "<strong>" + table.title + "</strong><span>" + table.sub + " · " + table.count + "</span>";
      tip.hidden = false;
      moveTip(event);
    }

    function moveTip(event) {
      if (!tip || tip.hidden) return;
      var box = viewport.getBoundingClientRect();
      var pad = 8;
      var half = tip.offsetWidth / 2;
      var min = pad + half;
      var max = box.width - pad - half;
      var left = max > min ? clamp(event.clientX - box.left, min, max) : box.width / 2;
      var top = event.clientY - box.top;
      var below = top - tip.offsetHeight - 12 < pad;
      tip.classList.toggle("is-below", below);
      tip.style.left = left + "px";
      tip.style.top = top + "px";
    }

    function hideTip() {
      if (tip) tip.hidden = true;
    }

    /* keep the map in step when a chip is selected */
    var explorer = root.closest(".data-explorer") || document;
    Array.prototype.forEach.call(explorer.querySelectorAll(".table-chip"), function (chip) {
      chip.addEventListener("click", function () {
        var id = chip.id.replace(/^tbl-tab-/, "");
        var match = TABLES.find(function (table) {
          return table.target === id;
        });
        if (match) {
          selected = match.id;
          paint(match.id);
        }
      });
    });

    Array.prototype.forEach.call(root.querySelectorAll("[data-schema-zoom]"), function (button) {
      button.addEventListener("click", function () {
        nav.zoomBy(button.getAttribute("data-schema-zoom") === "in" ? 1.2 : 0.83);
      });
    });
    function resetView() {
      hovered = null;
      hideTip();
      selected = "users";
      paint("users");
      var chip = document.getElementById("tbl-tab-users");
      if (chip) chip.click();
      nav.reset();
    }

    var reset = root.querySelector("[data-schema-reset]");
    if (reset) reset.addEventListener("click", resetView);
    viewport.addEventListener("dblclick", resetView);

    var expand = root.querySelector("[data-schema-expand]");
    var close = root.querySelector("[data-schema-close]");
    var lastFocus = null;
    function toggleExpand(force) {
      var open = typeof force === "boolean" ? force : !root.classList.contains("is-expanded");
      root.classList.toggle("is-expanded", open);
      document.body.classList.toggle("atlas-open", open);
      if (expand) {
        expand.setAttribute("aria-expanded", open ? "true" : "false");
        expand.textContent = open ? "Collapse" : "Expand";
      }
      if (open) {
        lastFocus = document.activeElement;
        if (close) close.focus();
      } else if (lastFocus) {
        lastFocus.focus();
      }
    }
    if (expand) expand.addEventListener("click", function () { toggleExpand(); });
    if (close) close.addEventListener("click", function () { toggleExpand(false); });
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && root.classList.contains("is-expanded")) toggleExpand(false);
    });

    selected = "users";
    paint("users");
  }

  /* ---------------------------------------------------------------
     Loan journey
     --------------------------------------------------------------- */

  var JOURNEY = [
    {
      title: "Requested",
      text: "A member asks for a title that is on the shelf. The request is held for pickup; nothing has left the building yet.",
      rule: "<strong>What changes:</strong> a reservation row, a notification and the catalog’s available count. The copy is held for three days; if it is not collected, the next person in the queue is promoted.",
      records: ["reservations", "notifications", "books.available"]
    },
    {
      title: "Ready",
      text: "Staff confirm the copy and put it on the hold shelf. The member gets a pickup deadline and, if opted in, an e-mail in the outbox.",
      rule: "<strong>What changes:</strong> the reservation moves to <code>ready</code>, the copy is held, and the outbox gains a message only when consent allows it.",
      records: ["reservations.status", "copies.status", "outbox"]
    },
    {
      title: "Issued",
      text: "At the desk, the member card and the copy barcode are scanned. The loan is created and the reservation is fulfilled in one transaction.",
      rule: "<strong>What changes:</strong> a loan row, the copy moves to <code>on_loan</code>, the reservation is fulfilled, activity is written and stock counters resynchronise.",
      records: ["loans", "copies", "reservations", "activity"]
    },
    {
      title: "Due",
      text: "The due date is the closing time of the next open day, not a blind seven-day count. Closed days and the calendar are part of the rule.",
      rule: "<strong>What changes:</strong> nothing yet. The due date is visible on My shelf and at the desk, and a reminder can be queued before it passes.",
      records: ["loans.due_at", "notifications"]
    },
    {
      title: "Returned",
      text: "The desk closes the loan, the copy returns to stock, and any next hold is promoted to ready. Overdue days are counted from the day after the due date.",
      rule: "<strong>What changes:</strong> the return date, the copy status, stock counters, the next hold, activity and possibly a fine.",
      records: ["loans.returned_at", "copies", "reservations", "fines"]
    },
    {
      title: "Fine settled",
      text: "A fine is collected, adjusted or waived with a reason. The member receives a receipt; the audit trail keeps who changed what and why.",
      rule: "<strong>What changes:</strong> the fine moves to <code>paid</code> or <code>waived</code>, the activity entry records the reason, and the borrowing block is recalculated.",
      records: ["fines", "activity", "receipt"]
    }
  ];

  function initJourney() {
    var root = document.querySelector("[data-journey]");
    if (!root) return;
    var title = root.querySelector("[data-journey-title]");
    var text = root.querySelector("[data-journey-text]");
    var rule = root.querySelector("[data-journey-rule]");
    var records = root.querySelector("[data-journey-records]");
    var steps = Array.prototype.slice.call(root.querySelectorAll("[data-journey-step]"));
    var button = root.querySelector("[data-journey-play]");
    var label = button ? button.querySelector(".atlas-play-label") : null;
    var timer = 0;
    var current = 0;
    var playing = false;

    function show(index) {
      current = clamp(index, 0, JOURNEY.length - 1);
      var stage = JOURNEY[current];
      if (title) title.textContent = stage.title;
      if (text) text.textContent = stage.text;
      if (rule) rule.innerHTML = stage.rule;
      if (records) {
        records.innerHTML = stage.records.map(function (item) {
          return "<span>" + item + "</span>";
        }).join("");
      }
      steps.forEach(function (step, i) {
        step.setAttribute("aria-pressed", i === current ? "true" : "false");
      });
    }

    function stop() {
      playing = false;
      window.clearInterval(timer);
      timer = 0;
      if (button) button.classList.remove("is-playing");
      if (label) label.textContent = current === JOURNEY.length - 1 ? "Replay journey" : "Play journey";
    }

    function start() {
      if (playing) {
        stop();
        return;
      }
      if (current === JOURNEY.length - 1) show(0);
      playing = true;
      if (button) button.classList.add("is-playing");
      if (label) label.textContent = "Pause";
      if (reduced) {
        show(current + 1 < JOURNEY.length ? current + 1 : 0);
        stop();
        return;
      }
      timer = window.setInterval(function () {
        if (current >= JOURNEY.length - 1) {
          stop();
          return;
        }
        show(current + 1);
      }, 2400);
    }

    steps.forEach(function (step) {
      step.addEventListener("click", function () {
        stop();
        show(Number(step.getAttribute("data-journey-step")));
      });
    });
    if (button) button.addEventListener("click", start);
    show(0);
  }

  /* --------------------------------------------------------------- */

  function init() {
    initSystemAtlas();
    initSchemaAtlas();
    initJourney();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
