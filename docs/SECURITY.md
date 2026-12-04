# Security

This page describes the threat model, the controls that are implemented, and the steps needed before real use. It is written to be auditable: every claim points at a file or a behaviour that the server tests exercise.

Related: [ARCHITECTURE.md](ARCHITECTURE.md#5-authentication-and-authorisation), [API.md](API.md), [CONFIGURATION.md](CONFIGURATION.md), [TESTING.md](TESTING.md).

---

## 1. Assets

| Asset | Why it matters |
| --- | --- |
| Member personal data | Names, e-mail, phone, roll and registration numbers are personal information. |
| Credentials | Password hashes and session tokens grant account access. |
| Circulation state | Loans, holds, fines and stock must be accurate and fair. |
| Financial records | Fines must survive catalogue changes and cannot be silently altered by unauthorised staff. |
| Audit trail | Activity entries explain who did what. |
| Session secret | Compromise allows forging any session. |
| Database credentials | Full read/write access to everything. |

---

## 2. Threat model

Realistic threats for a college library deployment:

1. A member edits browser state or forges a request to issue books, waive fines or read other members' data.
2. Two desks act at the same time and corrupt stock or double-issue the last copy.
3. An attacker submits a cross-site form to change settings while a librarian is signed in (CSRF).
4. Someone guesses passwords or brute-forces sign-in.
5. A stolen or leaked session cookie is reused.
6. A library assistant performs librarian-only actions (waive fines, change rules, delete books, roll over semesters).
7. Malicious input causes SQL injection or script injection.
8. A demo deployment is accidentally exposed with public credentials.
9. Secrets are committed to the repository.
10. A compromised dependency or an outdated package introduces a vulnerability.

Out of scope for this project: nation-state attackers, physical server compromise, multi-tenant isolation, and real-time collaborative editing.

---

## 3. Authentication

### Passwords

- Hashed with **bcrypt** (`bcryptjs`), cost 10 for real accounts, cost 4 only for the generated demo accounts.
- Plain-text passwords are never stored. The server suite asserts that every hash begins with `$2`.
- Password minimum is 6 characters on change; the first password is the birth date in `DDMMYYYY`.
- Changing a password increments `token_version`, which invalidates every other session for that account.
- The new password must differ from the current one.

### Sign-in identifiers

- E-mail (case-insensitive, trimmed) or university roll number (exact).
- Unknown identifiers are compared against a **dummy bcrypt hash**, so “no such user” and “wrong password” take similar time and return the same message.
- The message is deliberately generic: “Incorrect e-mail/roll number or password.”

### Rate limiting

- `server/rate-limit.ts` allows **8 failed attempts per `IP | identifier` in 10 minutes**.
- A successful sign-in clears the counter.
- It is **in memory and per server process**. With multiple instances, put a shared store (Redis) behind it.

### First sign-in

- Enrolled members are created with `must_change = true`.
- The shell forces `/profile` until the password is changed.
- The temporary password is returned once at enrolment and never again in bulk imports.

---

## 4. Sessions

| Property | Value |
| --- | --- |
| Cookie name | `lms_session` |
| Format | JWT, HS256, signed with `AUTH_SECRET` |
| Payload | Subject = user id, `tv` = token version |
| Lifetime | 7 days |
| `httpOnly` | Yes — page scripts cannot read it |
| `SameSite` | `Lax` |
| `Secure` | Yes when the request is HTTPS (directly or via `x-forwarded-proto`) |
| `Path` | `/` |

- Every request re-reads the credential row and compares `token_version`.
- A password change, a reset or an administrative invalidation signs other sessions out.
- Tampered, truncated, garbage and stale-version tokens are rejected (covered by the server suite).
- `AUTH_SECRET` must be at least 16 characters; a short value stops session creation.
- With no `AUTH_SECRET`, a random secret is stored in `.data/auth-secret`. That is fine for one machine but **must not** be used for serverless or multi-instance hosting.

### Logout

`POST /api/auth/logout` clears the cookie with `maxAge: 0`. Because the token is stateless, a copied token remains valid until it expires or the token version changes. For immediate global revocation, increment `token_version`.

---

## 5. CSRF

Three layers:

1. **`sameOrigin(req)`** on every mutating route:
   - if `Origin` is present, its host must equal `x-forwarded-host` or `host`;
   - if `Origin` is absent, `Sec-Fetch-Site: cross-site` is refused.
2. **`SameSite=Lax`** cookies, so cross-site POSTs do not carry the session.
3. **JSON-only bodies**, which cannot be sent by a simple HTML form.

The server suite exercises cross-origin refusal through the route behaviour. If you add a mutating route, call `sameOrigin` first.

---

## 6. Authorization

Two independent dimensions:

- `role`: `admin` (staff portal) or `member`.
- `staffRole`: `librarian`, `assistant` or null.

Checks exist at three levels:

1. **UI** — `canAccess()` hides routes; the shell redirects the wrong role.
2. **Action registry** — `librarianOnly` refuses assistants for sensitive actions; `isStaff` guards notices, requests, reading room, fines.
3. **Domain engine** — `requireAdmin()` and `mayActFor()` are the final authority. Members can only act on their own loans, reservations and notifications.

Because Zod strips unknown fields, a member cannot set `role`, `status` or `memberCode` through `updateMember`. The server suite attempts this and confirms it is ignored.

### Assistant librarian restrictions

The assistant can:

- issue and return books,
- collect fines,
- work the reading room,
- manage books and members,
- answer requests and post notices.

The assistant cannot:

- waive or adjust fines,
- change library rules or settings,
- run semester rollover,
- delete books,
- run the demo top-up (librarian only).

In demo mode only, any staff account can reset the demo data from Profile; this is a development convenience and should not exist in production (`DEMO_MODE=false`).

---

## 7. Data scoping

Members never receive other members' personal data. `server/scope.ts`:

| Data | Member receives |
| --- | --- |
| Users | Self, plus other members reduced to an anonymous id with empty e-mail, phone, roll and registration |
| Loans | Own loans; other open loans with `anon-*` user ids |
| Reservations | Own plus waiting/ready holds, anonymised |
| Fines | Own only |
| Notifications | Own only |
| Wishlist | Own only |
| Activity | None |
| Books, reviews, settings | All (needed for the catalog and limits) |
| Copies | Not included; fetched per title by staff only |

Anonymous ids are deterministic per viewer and target (`anon-<hash>`), so a row keeps the same pseudonym across updates without revealing identity. This lets members see “copies free” and queue positions accurately.

Patches are computed from the actor's scoped view, so a mutation reply cannot leak another member's private row indirectly.

---

## 8. Input validation and injection

- Every action has a **Zod tuple schema**. Arguments are validated before any rule runs; unknown fields are stripped.
- String lengths are bounded (names, notes, replies, comments).
- IDs are length-bounded; numeric amounts are range-checked.
- SQL uses **parameterised queries** throughout (`$1`, `$2`, …). No user input is concatenated into SQL.
- React escapes rendered text, so stored content cannot inject script.
- CSV import validates each row with the same schemas as the forms and caps files at 600 rows.
- ISBN lookup validates the checksum before calling external services.

Not implemented: a rich-text editor (so no HTML sanitisation is needed) and file uploads (so no upload scanning is needed).

---

## 9. Secrets and configuration

| Secret | Handling |
| --- | --- |
| `AUTH_SECRET` | Environment variable in production; generated file for local use. Never commit it. |
| `DATABASE_URL` | Environment variable; contains the database password. Never commit it. |
| `ADMIN_PASSWORD` | Environment variable used once to create the first librarian. Change it after first sign-in. |
| Demo passwords | Public by design; demo mode must be off in production. |

- `.env`, `.env.local`, `.data` and `.next` are git-ignored.
- Do not put secrets in `NEXT_PUBLIC_*` variables; they are shipped to the browser.
- Rotate `AUTH_SECRET` to invalidate all sessions (everyone signs in again).
- Store production secrets in the hosting provider's secret manager.

---

## 10. Transport and browser

- Serve production over **HTTPS**. The session cookie is `Secure` when the request is HTTPS.
- Camera access (card scanning) requires HTTPS or `localhost`.
- `Cache-Control: no-store` on API responses prevents shared caches from holding member data.
- The app does not use third-party analytics or trackers.
- Remote images are allowed from any HTTPS host (`next.config.mjs`) for book covers. If that is too broad, restrict `images.remotePatterns` to the cover hosts you use.

### Security headers

The project does not ship a custom header policy. Add them at the platform or in `next.config.mjs`:

```js
async headers() {
  return [{
    source: "/(.*)",
    headers: [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
      { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
    ],
  }];
}
```

Add a Content-Security-Policy once you have inventoried the inline scripts and image hosts; start in report-only mode.

---

## 11. Demo mode risk

Demo mode is convenient and dangerous if exposed:

- The librarian password is public (`admin123`).
- One-click sign-in buttons are visible.
- Demo reset can wipe data.
- Demo accounts use a cheap bcrypt cost.

Before any real use:

1. Set `DEMO_MODE=false`.
2. Set a strong `ADMIN_PASSWORD` and `AUTH_SECRET`.
3. Use a fresh production database (do not carry demo rows into real use).
4. Change both staff passwords.
5. Confirm the one-click buttons and demo reset are gone.

---

## 12. Logging and privacy

- Server errors log the action name (`[action:<name>]`) and a message, not the request body or password.
- Do not log passwords, tokens, full cookies or database URLs.
- The activity log stores the staff actor and a human-readable message; it is visible to staff only.
- The outbox stores the exact e-mail that would be sent, including the unsubscribe token. Treat it as personal data.
- Backups contain credentials and personal data; encrypt and restrict them.

---

## 13. Dependencies and supply chain

- Dependencies are pinned with a lock file. Install with `npm ci` in CI and production.
- Avoid adding packages with native build steps unless necessary.
- Review new packages for maintenance, licence and known vulnerabilities.
- Run `npm audit` periodically and update within the pinned major versions.
- Do not run `npm update` blindly; see [DEPENDENCIES.md](DEPENDENCIES.md).

---

## 14. Known limitations

| Limitation | Impact | Mitigation |
| --- | --- | --- |
| In-memory rate limiter | Per process; resets on restart | Shared store for multi-instance |
| Stateless JWT | A copied token works until expiry | Short lifetime or token-version revocation; HTTPS |
| No 2FA | Password compromise is enough | Strong passwords; restrict staff accounts |
| No CSP by default | Weaker XSS defence in depth | Add the headers above |
| PGlite single process | Not safe for serverless/multi-instance | Use hosted Postgres |
| Lazy housekeeping | Expiry timing depends on usage | Top-up at start; acceptable for a college desk |
| No background job queue | E-mails queued, not retried | Integrate a provider with retries |
| No per-field audit of member edits | Activity logs the action, not a diff | Add field-level audit if required |
| Demo reset is powerful | Wipes the library | Demo mode only; absent when `DEMO_MODE=false` |
| Camera needs permission | Desk fallback required | Manual member ID is recorded |

---

## 15. Hardening checklist

Before production:

- [ ] `DEMO_MODE=false`.
- [ ] `AUTH_SECRET` is long, random and set in the host.
- [ ] `DATABASE_URL` uses TLS and a least-privilege database user.
- [ ] `ADMIN_PASSWORD` is strong; both staff passwords changed after first sign-in.
- [ ] HTTPS enforced; HSTS enabled.
- [ ] Security headers added (see above).
- [ ] Backups enabled, encrypted and restore-tested.
- [ ] Database and hosting firewalls restrict access.
- [ ] E-mail provider configured with SPF/DKIM/DMARC.
- [ ] Rate limiting moved to a shared store if running multiple instances.
- [ ] Logs reviewed for secrets and personal data.
- [ ] `npm audit` reviewed; dependencies updated within pinned majors.
- [ ] Demo accounts and demo data absent from the production database.
- [ ] Staff accounts limited to people who need them.
- [ ] Unsubscribe links use the correct `APP_URL`.

---

## 16. Reporting a vulnerability

This is a student project, not a commercial product. If you find a security issue while evaluating it:

1. Do not open a public issue with exploit details.
2. Contact the project author or the college library directly.
3. Include the affected route or file, steps to reproduce, and the impact.
4. Allow reasonable time for a fix before disclosure.
