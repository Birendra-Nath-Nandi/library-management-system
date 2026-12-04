# Dependencies

The project deliberately uses a small, pinned set of libraries. This page explains what each one does, why it is there, and the rules for adding or upgrading.

Source of truth: `package.json` and `package-lock.json`.

---

## 1. Runtime dependencies

### Framework and UI

| Package | Version | Used for |
| --- | --- | --- |
| `next` | `^14.2.18` | App Router, route handlers, instrumentation, font optimisation |
| `react`, `react-dom` | `^18.3.1` | UI runtime |
| `next-themes` | `^0.4.3` | Light / dark / system theme with class strategy |
| `lucide-react` | `^0.460.0` | Icon set used across navigation and actions |
| `class-variance-authority` | `^0.7.1` | Variant styling for the ShadCN-style primitives |
| `clsx`, `tailwind-merge` | `^2.1.1`, `^2.5.4` | Conditional class names and conflict-free merging |
| `tailwindcss-animate` | `^1.0.7` | Animation utilities used by dialogs and menus |
| `sonner` | `^1.7.0` | Toast notifications |
| `vaul` | `^1.1.2` | Mobile drawer used by the slide-over menu |
| `cmdk` | `^1.1.1` | Command palette (Ctrl/Cmd + K) |

### Radix primitives

All `@radix-ui/react-*` packages are unstyled, accessible building blocks behind `components/ui`:

`alert-dialog`, `avatar`, `checkbox`, `dialog`, `dropdown-menu`, `label`, `popover`, `progress`, `scroll-area`, `select`, `separator`, `slot`, `tabs`, `tooltip`.

They give keyboard support, focus management and ARIA semantics without a heavy component library.

### Forms and validation

| Package | Version | Used for |
| --- | --- | --- |
| `react-hook-form` | `^7.53.2` | Form state and submission in dialogs and profile screens |
| `@hookform/resolvers` | `^3.9.1` | Connects Zod schemas to React Hook Form |
| `zod` | `~3.25.76` | Shared client/server schemas; action argument validation |

Zod is pinned to the 3.25 line. Zod 4 changes the API and is not compatible with the current resolvers and schemas.

### Client state

| Package | Version | Used for |
| --- | --- | --- |
| `zustand` | `^5.0.1` | The single client store for the scoped snapshot, patches and connection flags |

No Redux, React Query or SWR: the store is small and the server is the source of truth.

### Data display

| Package | Version | Used for |
| --- | --- | --- |
| `@tanstack/react-table` | `^8.20.5` | Sortable, filterable tables (members, books, fines) |
| `recharts` | `^2.13.3` | Dashboard and analytics charts |
| `date-fns` | `^3.6.0` | Date formatting and arithmetic in the UI |

### Database

| Package | Version | Used for |
| --- | --- | --- |
| `pg` | `^8.23.1` | PostgreSQL driver and connection pool in production |
| `@electric-sql/pglite` | `^0.6.1` | Real PostgreSQL compiled to WebAssembly for zero-setup local use |

The same SQL runs on both. PGlite is a development/demo convenience, not a production database for multi-instance hosting.

### Authentication and security

| Package | Version | Used for |
| --- | --- | --- |
| `bcryptjs` | `^3.0.3` | Password hashing (pure JS, no native build step) |
| `jose` | `^6.2.18` | HS256 JWT signing and verification for the session cookie |

### Documents and codes

| Package | Version | Used for |
| --- | --- | --- |
| `jspdf` | `2.5.2` | PDF generation (analytics export) |
| `jspdf-autotable` | `3.8.4` | Tables in PDF exports |
| `qrcode.react` | `^4.1.0` | QR code on the digital library card |
| `jsbarcode` | `^3.12.3` | Code 128 barcode on the digital card and labels |
| `html5-qrcode` | `^2.3.8` | Camera-based QR/barcode scanning at the desk |

`jspdf` and `jspdf-autotable` are pinned exactly because their APIs change between minor releases.

---

## 2. Development dependencies

| Package | Version | Used for |
| --- | --- | --- |
| `typescript` | `^5.6.3` | Strict type checking |
| `@types/node` | `^20.17.6` | Node types (targets Node 20) |
| `@types/react`, `@types/react-dom` | `^18.3.12`, `^18.3.1` | React types |
| `@types/pg` | `^8.23.1` | `pg` types |
| `eslint` | `^8.57.1` | Linting |
| `eslint-config-next` | `^14.2.18` | Next.js lint rules |
| `tailwindcss` | `^3.4.15` | Utility CSS |
| `postcss` | `^8.4.49` | CSS pipeline |
| `autoprefixer` | `^10.4.20` | Vendor prefixes |
| `tsx` | `^4.19.2` | Runs TypeScript scripts directly (`verify`, `db:reset`, `syllabus`) |
| `read-excel-file` | `^9.3.20` | Reads the MAKAUT `.xlsx` workbooks when rebuilding the syllabus |

No test runner package is installed. The verification suites are plain TypeScript scripts executed with `tsx` and exit non-zero on failure.

---

## 3. Version policy

- Use the supplied `package-lock.json`. `npm ci` is the reproducible install.
- Do not install packages by name without a version. The stack is a tested set: Next 14, React 18, Tailwind 3, Radix, Zod 3.25, TypeScript 5.6.
- Avoid `npm update`. A new major of Next, React, Tailwind, Zod or the ShadCN CLI changes APIs and can break the build.
- If you add a ShadCN component, pin the CLI:

  ```bash
  npx shadcn@2.1.8 add <component>
  ```

  The latest CLI uses a different style and may overwrite existing primitives.

- Keep `@types/*` aligned with the runtime major (Node 20, React 18).

### Safe upgrades

Patch and minor updates within the pinned ranges are generally safe:

```bash
npm install next@14 react@18 react-dom@18 zod@3.25
npm run typecheck && npm run verify && npm run build
```

For a major upgrade, do it on a branch and re-run all five suites plus a manual pass over the screens.

---

## 4. Why these choices

| Need | Choice | Alternative considered | Reason |
| --- | --- | --- | --- |
| Full-stack framework | Next.js App Router | Separate Express + React SPA | One deploy, server components, route handlers, instrumentation |
| Styling | Tailwind + Radix | MUI, Chakra | Small runtime, accessible primitives, full design control |
| Client state | Zustand | Redux, React Query | Tiny API; the server owns data, so a cache library is unnecessary |
| Validation | Zod | Yup, Joi | Shared TypeScript types between client and server |
| Database | Postgres (PGlite locally) | SQLite, MongoDB | Real SQL, transactions, constraints, `jsonb`, easy hosting |
| Auth | bcrypt + JWT cookie | NextAuth, sessions table | Explicit control, no extra service, easy to audit |
| PDF | jsPDF + autotable | Puppeteer, server PDF | Runs in the browser, no headless Chrome |
| Barcode/QR | jsbarcode + qrcode.react | Canvas drawing by hand | Reliable, small, well tested |

---

## 5. Licence notes

The project itself is a student project for Mallabhum Institute of Technology. Third-party packages keep their own licences, predominantly MIT, ISC or Apache-2.0. Before redistributing, review the licences of any package you add and keep their notices.

---

## 6. Adding a dependency

1. Confirm the need cannot be met with an existing package or a small helper.
2. Install a pinned version: `npm install package@x.y.z`.
3. Check it supports React 18 / Next 14 and the Node runtime.
4. Prefer packages with types or add `@types/*`.
5. If it is server-only and native/WASM, add it to `serverComponentsExternalPackages` in `next.config.mjs`.
6. Run `npm run typecheck`, `npm run lint`, `npm run verify`, `npm run build`.
7. Note it in this file with its purpose.

---

## 7. Removing a dependency

1. Search for imports: `rg "from \"package\""`.
2. Remove the code and the import.
3. `npm uninstall package`.
4. Run typecheck, lint, tests and build.
5. Update this page.
