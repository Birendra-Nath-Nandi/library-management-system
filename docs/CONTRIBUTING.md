# Contributing

> **Licence:** this project is source-available until it is submitted and graded. Copyright © 2026 Birendra Nath Nandi and Team. All rights reserved. You may view, study and fork it with credit to the authors; any other reuse requires prior written permission. After grading it will be released under the MIT License. See [LICENSE](../LICENSE) and [LICENSING](LICENSING.md).

This is a final-year project, but it is structured like a small production application. These conventions keep changes predictable and the demo stable.

Read [DEVELOPMENT.md](DEVELOPMENT.md) before making a non-trivial change, and [TESTING.md](TESTING.md) before opening a pull request.

---

## 1. Getting set up

```bash
npm install
npm run dev
```

Open <http://localhost:3000> and sign in with a demo account (see [README.md](../README.md#demo-accounts)).

The first start creates `.data/pglite`, applies migrations and seeds the demo. `npm run db:reset` starts over.

---

## 2. Before you start

- Search the codebase for an existing pattern before adding a new one.
- Keep business rules on the server. Components may display and request, never decide.
- Do not commit `.env.local`, `.data`, `.next` or `node_modules`.
- Do not upgrade a major dependency as part of an unrelated change.
- For a schema change, append a migration; never edit one that has shipped.

---

## 3. Branch and commit style

There is no enforced tooling, but these keep history readable:

- Branch: `feature/<short-name>`, `fix/<short-name>`, `docs/<short-name>`.
- Commit subject in the imperative mood: `Add copy-status action`, `Fix hold expiry on return`.
- Keep commits focused; avoid mixing formatting with behaviour.
- Describe **why** in the body when the change is not obvious.

---

## 4. What to run

Minimum before committing:

```bash
npm run typecheck
npm run lint
npm run verify
```

Before a release or a large change:

```bash
npm run verify:server
npx tsx scripts/verify-analytics.ts
npx tsx scripts/verify-topup.ts
npm run build
```

All suites must pass. If you change a rule, add a case to the relevant suite.

---

## 5. Change recipes

Detailed steps live in [DEVELOPMENT.md](DEVELOPMENT.md):

- add an action,
- add a page,
- add a database column,
- add a setting,
- add a CSV column.

In short:

1. Types in `types/library.ts`.
2. Rule in `lib/engine/actions.ts`.
3. Schema and registry entry in `server/actions.ts`.
4. Store method in `store/useLibraryStore.ts`.
5. UI in the relevant component.
6. Test in `scripts/verify.ts` and, if permissions matter, `scripts/verify-server.ts`.
7. Docs if behaviour, the API or setup changed.

---

## 6. Code style

- TypeScript strict; avoid `any`.
- Server-only code stays under `server/`.
- Client components start with `"use client"`.
- Use the `@/*` path alias.
- Tailwind utilities with `cn()`; no ad-hoc CSS unless necessary.
- Semantic HTML and labelled controls; icon-only buttons need `aria-label`.
- Keep user-facing copy clear and consistent with the existing tone.

---

## 7. Review checklist

- [ ] Rule lives in the engine, not the component.
- [ ] Server validates with Zod and strips unknown fields.
- [ ] Permissions enforced in the registry and the engine.
- [ ] Member, librarian and assistant behaviour considered.
- [ ] Light/dark themes and mobile/desktop checked.
- [ ] Keyboard and screen-reader labels checked.
- [ ] Typecheck, lint and tests pass.
- [ ] Docs updated.
- [ ] No secrets, debug logs or generated files committed.

---

## 8. Reporting bugs

Include:

- what you did,
- what you expected,
- what happened,
- the page or action name,
- the server log line (for example `[action:issueLoan] ...`),
- browser and Node version.

Do not include passwords, session cookies or database URLs.

Security issues: follow [SECURITY.md](SECURITY.md#16-reporting-a-vulnerability).
