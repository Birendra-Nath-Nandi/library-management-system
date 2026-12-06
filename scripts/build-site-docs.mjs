/* Generate the on-site documentation from docs/*.md and README.md.
 *
 * The showcase is static (GitHub Pages), so the documents are rendered ahead of
 * time rather than in the browser. Run `npm run site:docs` after editing a
 * document. The generated pages live in site/docs/ and are committed.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { marked } from "marked";
import hljs from "highlight.js";

const ROOT = process.cwd();
const SITE = path.join(ROOT, "site");
const OUT = path.join(SITE, "docs");
const REPO = "https://github.com/Birendra-Nath-Nandi/library-management-system";
const BLOB = `${REPO}/blob/main`;

const DOCS = [
  {
    src: "docs/README.md",
    out: "index.html",
    group: "Start here",
    nav: "Documentation index",
    blurb: "The reading order for every audience: evaluating, running and changing the project.",
  },
  {
    src: "README.md",
    out: "project-overview.html",
    group: "Start here",
    nav: "Project overview",
    blurb: "The front door: what the system is, its highlights, stack, quick start and commands.",
  },
  {
    src: "docs/ARCHITECTURE.md",
    out: "architecture.html",
    group: "Understand",
    nav: "Architecture",
    blurb: "Goals, layers, request lifecycles, authorisation, the domain model and every design trade-off.",
  },
  {
    src: "docs/WORKFLOWS.md",
    out: "workflows.html",
    group: "Understand",
    nav: "Workflows",
    blurb: "Each real library task followed from the counter to the rows written in the database.",
  },
  {
    src: "docs/USER_GUIDE.md",
    out: "user-guide.html",
    group: "Understand",
    nav: "User guide",
    blurb: "Day-to-day instructions for members, the librarian and the library assistant.",
  },
  {
    src: "docs/DEMO_DATA.md",
    out: "demo-data.html",
    group: "Understand",
    nav: "What is real",
    blurb: "An honest inventory of which demo records are real and which are generated.",
  },
  {
    src: "docs/PHASE_HISTORY.md",
    out: "phase-history.html",
    group: "Understand",
    nav: "Phase history",
    blurb: "How the project grew, phase by phase, from the first scaffold to the finished desk.",
  },
  {
    src: "docs/SETUP.md",
    out: "setup.html",
    group: "Run & deploy",
    nav: "Setup",
    blurb: "Prerequisites, install, first run, database options, imports, scanning and troubleshooting.",
  },
  {
    src: "docs/CONFIGURATION.md",
    out: "configuration.html",
    group: "Run & deploy",
    nav: "Configuration",
    blurb: "Every environment variable, demo-versus-production behaviour, secrets and files on disk.",
  },
  {
    src: "docs/DEPLOYMENT.md",
    out: "deployment.html",
    group: "Run & deploy",
    nav: "Deployment",
    blurb: "Vercel, Railway, Render, Fly.io or your own VPS — Postgres, HTTPS, backups and rollback.",
  },
  {
    src: "docs/DEVELOPMENT.md",
    out: "development.html",
    group: "Build & operate",
    nav: "Development",
    blurb: "The file map, conventions, and recipes for adding an action, page, column or setting.",
  },
  {
    src: "docs/DATABASE.md",
    out: "database.html",
    group: "Build & operate",
    nav: "Database",
    blurb: "All 18 tables, constraints, migrations, the working window, backup and reset.",
  },
  {
    src: "docs/API.md",
    out: "api.html",
    group: "Build & operate",
    nav: "HTTP API",
    blurb: "Every route, action, argument schema, response shape and permission in one reference.",
  },
  {
    src: "docs/TESTING.md",
    out: "testing.html",
    group: "Build & operate",
    nav: "Testing",
    blurb: "The four verification suites, what they prove, how to run them and the manual QA list.",
  },
  {
    src: "docs/SECURITY.md",
    out: "security.html",
    group: "Build & operate",
    nav: "Security",
    blurb: "Threat model, sessions, CSRF, authorisation, data scoping and the production checklist.",
  },
  {
    src: "docs/DEPENDENCIES.md",
    out: "dependencies.html",
    group: "Build & operate",
    nav: "Dependencies",
    blurb: "Each runtime and development package, why it exists and how versions are chosen.",
  },
  {
    src: "docs/CONTRIBUTING.md",
    out: "contributing.html",
    group: "Build & operate",
    nav: "Contributing",
    blurb: "Branch, commit, review and testing conventions for anyone working on the code.",
  },
  {
    src: "docs/LICENSING.md",
    out: "licensing.html",
    group: "Licence",
    nav: "Licensing",
    blurb: "What is allowed today, how attribution and permission work, and the move to MIT after grading.",
  },
  {
    src: "LICENSE",
    out: "license.html",
    group: "Licence",
    nav: "Licence text",
    blurb: "The full source-available terms: study and fork with credit, reuse only with permission.",
  },
];

const bySrc = new Map(DOCS.map((doc) => [doc.src, doc]));

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function slugify(value) {
  return String(value)
    .toLowerCase()
    .replace(/`/g, "")
    .replace(/&amp;/g, " and ")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
}

function plainText(tokens) {
  if (!tokens) return "";
  return tokens
    .map((token) => {
      if (token.type === "text" || token.type === "codespan" || token.type === "escape") {
        return token.text || "";
      }
      if (token.type === "strong" || token.type === "em" || token.type === "link") {
        return plainText(token.tokens);
      }
      return token.raw ? token.raw.replace(/[*_`#[\]]/g, "") : "";
    })
    .join("");
}

function resolveHref(href, src, out) {
  if (!href) return href;
  if (/^(https?:|mailto:|tel:|data:)/i.test(href)) return href;
  if (href.startsWith("#")) return href;

  const [rawPath, hash = ""] = href.split("#");
  const suffix = hash ? `#${hash}` : "";
  if (!rawPath) return href;

  const srcDir = path.posix.dirname(src.replace(/\\/g, "/"));
  const resolved = path.posix.normalize(path.posix.join(srcDir, rawPath));
  const mdCandidate = resolved.endsWith(".md") ? resolved : `${resolved}.md`;
  const target = bySrc.get(resolved) || bySrc.get(mdCandidate);

  if (target) {
    const base = path.posix.basename(out);
    const prefix = target.out === "index.html" ? "" : "";
    return `${prefix}${target.out}${suffix}`;
  }

  if (resolved === "LICENSE") return `license.html${suffix}`;
  if (resolved === "docs") return `index.html${suffix}`;

  if (/\.(md|ts|tsx|js|mjs|json|sql|yml|yaml|css|txt|example)$/i.test(resolved) || resolved.startsWith(".")) {
    return `${BLOB}/${resolved}${suffix}`;
  }

  return href;
}

async function readDiagram(name) {
  const file = path.join(SITE, "assets", "diagrams", `${name}.svg`);
  let svg = await fs.readFile(file, "utf8");
  svg = svg.replace(/^<\?xml[^>]*\?>\s*/, "");
  const viewBox = svg.match(/viewBox="([\d.\s-]+)"/);
  if (viewBox) {
    const [x, y, width, height] = viewBox[1].split(/\s+/);
    svg = svg.replace(/\swidth="[^"]*"/, ` width="${width}"`).replace(/\sheight="[^"]*"/, ` height="${height}"`);
    svg = svg.replace(/\sstyle="max-width:[^"]*"/, "");
  }
  return svg;
}

function figureHtml(svg, caption) {
  return `<figure class="doc-figure"><div class="doc-figure-stage">${svg}</div><figcaption><span>${escapeHtml(caption)}</span><button class="doc-figure-open" type="button" data-diagram-open aria-label="Explore diagram: ${escapeHtml(caption)}">Explore</button></figcaption></figure>`;
}

async function buildMarkdown(src, out, text) {
  const toc = [];
  const docKey = src.startsWith("docs/") ? path.posix.basename(src, ".md") : path.posix.basename(out, ".html").toUpperCase();
  let diagramIndex = 0;

  // Replace mermaid fences with pre-rendered, committed SVG figures.
  const mermaidBlocks = [];
  const mermaidRe = /```mermaid\r?\n([\s\S]*?)```/g;
  text = text.replace(mermaidRe, () => {
    diagramIndex += 1;
    mermaidBlocks.push(`@@MERMAID:${docKey}:${diagramIndex}@@`);
    return `\n\n${mermaidBlocks[mermaidBlocks.length - 1]}\n\n`;
  });

  const renderer = {
    heading(token) {
      const depth = token.depth;
      const inner = this.parser.parseInline(token.tokens);
      const id = slugify(plainText(token.tokens));
      if (depth === 2 || depth === 3) toc.push({ depth, id, text: plainText(token.tokens) });
      if (depth === 1) return `<h1 id="${id}">${inner}</h1>\n`;
      return `<h${depth} id="${id}"><a class="anchor" href="#${id}" aria-label="Link to this section">#</a>${inner}</h${depth}>\n`;
    },
    link(token) {
      const href = resolveHref(token.href, src, out);
      const external = /^(https?:|mailto:)/i.test(href);
      const title = token.title ? ` title="${escapeHtml(token.title)}"` : "";
      const target = external ? ' target="_blank" rel="noreferrer"' : "";
      return `<a href="${escapeHtml(href)}"${title}${target}>${this.parser.parseInline(token.tokens)}</a>`;
    },
    image(token) {
      const srcUrl = /^(https?:|data:)/i.test(token.href) ? token.href : token.href;
      const title = token.title ? ` title="${escapeHtml(token.title)}"` : "";
      return `<img src="${escapeHtml(srcUrl)}" alt="${escapeHtml(token.text || "")}"${title} loading="lazy" />`;
    },
    code(token) {
      const lang = (token.lang || "").trim().split(/\s+/)[0];
      let body = token.text || "";
      let html;
      if (lang && hljs.getLanguage(lang)) {
        html = hljs.highlight(body, { language: lang, ignoreIllegals: true }).value;
      } else if (lang) {
        html = escapeHtml(body);
      } else {
        html = hljs.highlightAuto(body).value;
      }
      return `<div class="code-block"><button class="code-copy" type="button" aria-label="Copy code">Copy</button><pre><code class="hljs${lang ? ` language-${escapeHtml(lang)}` : ""}">${html}</code></pre></div>\n`;
    },
  };

  marked.use({ gfm: true, renderer });

  let html = marked.parse(text);

  // Give wide tables their own scroll container.
  html = html.replace(/<table>/g, '<div class="table-wrap"><table>').replace(/<\/table>/g, "</table></div>");

  // Swap the placeholders for rendered diagrams.
  for (let i = 0; i < mermaidBlocks.length; i += 1) {
    const name = `${docKey}-${i + 1}`;
    let svg;
    try {
      svg = await readDiagram(name);
    } catch {
      svg = "";
    }
    const caption = `Figure ${i + 1}. ${src.startsWith("docs/WORKFLOWS") ? "Workflow" : "Architecture"} diagram, rendered from the documentation source.`;
    html = html.replace(mermaidBlocks[i], svg ? figureHtml(svg, caption) : "");
  }

  return { html, toc };
}

function sidebar(current) {
  const groups = [];
  for (const doc of DOCS) {
    let group = groups.find((item) => item.name === doc.group);
    if (!group) {
      group = { name: doc.group, docs: [] };
      groups.push(group);
    }
    group.docs.push(doc);
  }
  return groups
    .map(
      (group) => `<div class="doc-nav-group">
        <p class="doc-nav-label">${escapeHtml(group.name)}</p>
        <ul>${group.docs
          .map(
            (doc) =>
              `<li><a href="./${doc.out}"${doc.out === current ? ' aria-current="page"' : ""}>${escapeHtml(doc.nav)}</a></li>`
          )
          .join("")}</ul>
      </div>`
    )
    .join("");
}

function pageTemplate({ doc, title, html, toc, index }) {
  const prev = DOCS[index - 1];
  const next = DOCS[index + 1];
  const tocHtml = toc
    .filter((item) => item.depth === 2)
    .map((item) => `<li><a href="#${item.id}">${escapeHtml(item.text)}</a></li>`)
    .join("");

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(title)} — MIT Central Library docs</title>
    <meta name="description" content="${escapeHtml(doc.blurb)}" />
    <meta name="theme-color" content="#f5f6f9" />
    <link rel="icon" href="../assets/favicon.svg" type="image/svg+xml" />
    <link rel="preload" href="../assets/fonts/public-sans-var.woff2" as="font" type="font/woff2" crossorigin />
    <link rel="preload" href="../assets/fonts/spectral-500.woff2" as="font" type="font/woff2" crossorigin />
    <link rel="stylesheet" href="../styles.css" />
    <link rel="stylesheet" href="../assets/vendor/hljs.css" />
    <link rel="stylesheet" href="../doc.css" />
    <script>
      (function () {
        document.documentElement.classList.add("js");
        try {
          var saved = localStorage.getItem("mit-library-theme");
          var theme = saved || (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
          document.documentElement.setAttribute("data-theme", theme);
          document.documentElement.style.colorScheme = theme;
        } catch (error) {
          document.documentElement.setAttribute("data-theme", "light");
        }
      })();
    </script>
  </head>
  <body class="doc-page">
    <a class="skip" href="#doc-main">Skip to content</a>
    <header class="nav scrolled doc-nav">
      <div class="wrap nav-inner">
        <a class="brand" href="../index.html">
          <svg class="brand-mark" viewBox="0 0 40 40" aria-hidden="true">
            <rect width="40" height="40" rx="10" fill="#7a1f36" />
            <rect x="9" y="11" width="6" height="19" rx="1" fill="#f7f1e6" />
            <rect x="17" y="7" width="6" height="23" rx="1" fill="#c9963f" />
            <rect x="25.2" y="12" width="6" height="18" rx="1" transform="rotate(8 28 30)" fill="#f7f1e6" />
            <rect x="7" y="31.5" width="26" height="2" rx="1" fill="#f7f1e6" opacity=".7" />
          </svg>
          <span class="brand-text">
            <strong>MIT Library</strong>
            <small>Documentation</small>
          </span>
        </a>
        <nav class="nav-links doc-nav-links" aria-label="Documentation">
          <a href="./index.html">All docs</a>
          <a href="../index.html#architecture">Architecture</a>
          <a href="../index.html#workflows">Workflows</a>
          <a href="../index.html#docs">Docs hub</a>
        </nav>
        <div class="nav-actions">
          <button class="theme-toggle" type="button" data-theme-toggle aria-label="Switch to dark mode" title="Switch to dark mode">
            <svg class="icon theme-icon-moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A8.5 8.5 0 1 1 11.2 3a6.6 6.6 0 0 0 9.8 9.8Z" /></svg>
            <svg class="icon theme-icon-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2" /><path d="M12 20v2" /><path d="m4.9 4.9 1.4 1.4" /><path d="m17.7 17.7 1.4 1.4" /><path d="M2 12h2" /><path d="M20 12h2" /><path d="m4.9 19.1 1.4-1.4" /><path d="m17.7 6.3 1.4-1.4" /></svg>
          </button>
          <a class="btn btn-outline btn-sm nav-github" href="${REPO}" target="_blank" rel="noreferrer" aria-label="GitHub repository">
            <svg class="icon" aria-hidden="true"><use href="#i-github" /></svg>
            <span>GitHub</span>
          </a>
        </div>
      </div>
    </header>

    <main class="doc-shell wrap" id="doc-main">
      <aside class="doc-side" aria-label="All documents">
        <a class="doc-back" href="../index.html">← Back to the showcase</a>
        ${sidebar(doc.out)}
        <p class="doc-licence">Source-available until grading. Please credit <strong>Birendra Nath Nandi and Team</strong>.</p>
      </aside>

      <article class="doc-article">
        <nav class="doc-crumbs" aria-label="Breadcrumb">
          <a href="../index.html">Showcase</a><span aria-hidden="true">/</span>
          <a href="./index.html">Docs</a><span aria-hidden="true">/</span>
          <span>${escapeHtml(doc.group)}</span>
        </nav>
        <details class="doc-mobile-docs">
          <summary>All documents</summary>
          ${sidebar(doc.out)}
        </details>
        ${html}
        <nav class="doc-pager" aria-label="Previous and next document">
          ${
            prev
              ? `<a class="doc-pager-link prev" href="./${prev.out}"><span>Previous</span><strong>← ${escapeHtml(prev.nav)}</strong></a>`
              : "<span></span>"
          }
          ${
            next
              ? `<a class="doc-pager-link next" href="./${next.out}"><span>Next</span><strong>${escapeHtml(next.nav)} →</strong></a>`
              : "<span></span>"
          }
        </nav>
        <p class="doc-source">
          Found a mistake? The authoritative source is
          <a href="${BLOB}/${doc.src}" target="_blank" rel="noreferrer">${escapeHtml(doc.src)}</a>.
        </p>
      </article>

      <aside class="doc-toc" aria-label="On this page">
        <p class="doc-nav-label">On this page</p>
        ${tocHtml ? `<ul>${tocHtml}</ul>` : `<p class="doc-toc-empty">This page is a short index.</p>`}
      </aside>
    </main>

    <footer class="doc-footer">
      <div class="wrap">
        <p>© 2026 Birendra Nath Nandi and Team. Source available for study — credit the authors and ask before reuse.</p>
        <p><a href="../index.html">Showcase</a> · <a href="./index.html">Documentation</a> · <a href="${REPO}" target="_blank" rel="noreferrer">GitHub</a></p>
      </div>
    </footer>

    <svg width="0" height="0" style="position: absolute" aria-hidden="true">
      <symbol id="i-github" viewBox="0 0 24 24">
        <path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.4 5.4 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4" />
        <path d="M9 18c-4.51 2-5-2-7-2" />
      </symbol>
    </svg>
    <script src="../theme.js" defer></script>
    <script src="../doc.js" defer></script>
  </body>
</html>
`;
}

function filterFor(group) {
  if (group === "Run & deploy") return "run";
  if (group === "Build & operate") return "build";
  if (group === "Licence") return "licence";
  return "understand";
}

function hubCards() {
  return DOCS.map((doc, index) => {
    const filter = filterFor(doc.group);
    const search = `${doc.nav} ${doc.blurb} ${doc.group} ${doc.src}`.toLowerCase();
    const number = String(index + 1).padStart(2, "0");
    return `<a class="doc-card" href="./docs/${doc.out}" data-category="${filter}" data-search="${escapeHtml(search)}">
            <span class="doc-card-top"><span class="doc-card-num">${number}</span><span class="doc-card-cat">${escapeHtml(doc.group)}</span></span>
            <h3>${escapeHtml(doc.nav)}</h3>
            <p>${escapeHtml(doc.blurb)}</p>
            <span class="doc-card-open">Read the document <svg class="icon" aria-hidden="true"><use href="#i-arrow" /></svg></span>
          </a>`;
  }).join("\n          ");
}

async function syncLandingHub() {
  const file = path.join(SITE, "index.html");
  let html;
  try {
    html = await fs.readFile(file, "utf8");
  } catch {
    return;
  }
  const blockRe = /<!-- DOCS:START -->[\s\S]*?<!-- DOCS:END -->/;
  if (!blockRe.test(html)) return;
  const block = `<!-- DOCS:START -->\n          ${hubCards()}\n          <!-- DOCS:END -->`;
  html = html.replace(blockRe, block);
  html = html.replace(/(data-doc-count>)\d+(<)/g, `$1${DOCS.length}$2`);
  await fs.writeFile(file, html);
  console.log(`updated docs hub in site/index.html (${DOCS.length} documents)`);
}

async function main() {
  await fs.mkdir(OUT, { recursive: true });

  for (let index = 0; index < DOCS.length; index += 1) {
    const doc = DOCS[index];
    const text = await fs.readFile(path.join(ROOT, doc.src), "utf8");
    const firstHeading = text.match(/^#\s+(.+)$/m);
    const title = firstHeading ? firstHeading[1].replace(/`/g, "") : doc.nav;
    const { html, toc } = await buildMarkdown(doc.src, doc.out, text);
    const page = pageTemplate({ doc, title, html, toc, index });
    await fs.writeFile(path.join(OUT, doc.out), page);
    console.log(`rendered ${doc.src} -> site/docs/${doc.out}`);
  }

  // Copy the highlight.js theme once so doc pages do not depend on a CDN.
  await fs.mkdir(path.join(SITE, "assets", "vendor"), { recursive: true });
  await fs.copyFile(
    path.join(ROOT, "node_modules", "highlight.js", "styles", "github-dark.css"),
    path.join(SITE, "assets", "vendor", "hljs.css")
  );
  console.log("copied highlight.js theme");

  await syncLandingHub();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
