/**
 * server/db/ddl.ts
 * Schema migrations. Each entry runs once, in order, inside a transaction, and is recorded in schema_migrations.
 * Add new entries to the end; never edit one that has already shipped.
 */
export const MIGRATIONS: { version: number; name: string; sql: string }[] = [
  {
    version: 1,
    name: "initial schema",
    sql: `
CREATE TABLE users (
  id text PRIMARY KEY,
  member_code text NOT NULL UNIQUE,
  name text NOT NULL,
  email text NOT NULL,
  role text NOT NULL CHECK (role IN ('admin','member')),
  tier text NOT NULL CHECK (tier IN ('Student','Faculty','Staff')),
  department text,
  semester int CHECK (semester IS NULL OR semester BETWEEN 1 AND 8),
  roll_no text NOT NULL DEFAULT '',
  status text NOT NULL CHECK (status IN ('active','suspended')),
  phone text NOT NULL DEFAULT '',
  avatar_url text NOT NULL DEFAULT '',
  joined_at timestamptz NOT NULL,
  annual_reading_goal int NOT NULL CHECK (annual_reading_goal BETWEEN 1 AND 365)
);
CREATE UNIQUE INDEX users_email_key ON users (lower(email));
CREATE UNIQUE INDEX users_roll_no_key ON users (roll_no) WHERE roll_no <> '';

CREATE TABLE credentials (
  user_id text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  password_hash text NOT NULL,
  token_version int NOT NULL DEFAULT 0,
  must_change boolean NOT NULL DEFAULT false
);

CREATE TABLE books (
  id text PRIMARY KEY,
  isbn text NOT NULL UNIQUE,
  title text NOT NULL,
  author text NOT NULL,
  genre text NOT NULL,
  course_codes jsonb NOT NULL DEFAULT '[]',
  publisher text NOT NULL,
  publication_year int NOT NULL,
  synopsis text NOT NULL,
  pages int NOT NULL,
  language text NOT NULL,
  cover_url text NOT NULL DEFAULT '',
  total_copies int NOT NULL CHECK (total_copies >= 0),
  available_copies int NOT NULL,
  shelf_location jsonb NOT NULL,
  created_at timestamptz NOT NULL,
  CONSTRAINT books_copies_sane CHECK (available_copies >= 0 AND available_copies <= total_copies)
);

CREATE TABLE loans (
  id text PRIMARY KEY,
  book_id text NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  issued_at timestamptz NOT NULL,
  due_at timestamptz NOT NULL,
  returned_at timestamptz,
  renewal_count int NOT NULL DEFAULT 0,
  return_requested_at timestamptz
);
CREATE INDEX loans_user_idx ON loans (user_id);
CREATE INDEX loans_book_idx ON loans (book_id);
-- A member can hold at most one copy of a title at a time, even if two desks race.
CREATE UNIQUE INDEX loans_one_active_copy ON loans (user_id, book_id) WHERE returned_at IS NULL;

CREATE TABLE reservations (
  id text PRIMARY KEY,
  book_id text NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL,
  status text NOT NULL CHECK (status IN ('waiting','ready','fulfilled','cancelled','expired')),
  notified_at timestamptz,
  hold_expires_at timestamptz,
  resolved_at timestamptz
);
CREATE INDEX reservations_book_idx ON reservations (book_id, status);
CREATE INDEX reservations_user_idx ON reservations (user_id);
CREATE UNIQUE INDEX reservations_one_open ON reservations (user_id, book_id) WHERE status IN ('waiting','ready');

-- loan_id / book_id are plain columns on purpose: fines are a financial record and outlive a deleted book.
CREATE TABLE fines (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  loan_id text,
  book_id text,
  amount numeric(10,2) NOT NULL CHECK (amount >= 0),
  original_amount numeric(10,2) NOT NULL,
  days_overdue int NOT NULL DEFAULT 0,
  reason text NOT NULL,
  status text NOT NULL CHECK (status IN ('pending','paid','waived')),
  created_at timestamptz NOT NULL,
  resolved_at timestamptz
);
CREATE INDEX fines_user_idx ON fines (user_id);

CREATE TABLE reviews (
  id text PRIMARY KEY,
  book_id text NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rating int NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL,
  UNIQUE (book_id, user_id)
);

CREATE TABLE wishlist (
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  book_id text NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  added_at timestamptz NOT NULL,
  PRIMARY KEY (user_id, book_id)
);

CREATE TABLE notifications (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type text NOT NULL,
  title text NOT NULL,
  message text NOT NULL,
  created_at timestamptz NOT NULL,
  read boolean NOT NULL DEFAULT false,
  book_id text,
  dedupe_key text
);
CREATE INDEX notifications_user_idx ON notifications (user_id);

-- Append-only audit trail
CREATE TABLE activity (
  id text PRIMARY KEY,
  type text NOT NULL,
  message text NOT NULL,
  created_at timestamptz NOT NULL,
  actor_id text
);
CREATE INDEX activity_created_idx ON activity (created_at DESC);

CREATE TABLE settings (
  id int PRIMARY KEY CHECK (id = 1),
  data jsonb NOT NULL
);
`,
  },
  {
    version: 2,
    name: "roll-number sign-in, optional ISBN and email",
    sql: `
ALTER TABLE users ADD COLUMN reg_no text NOT NULL DEFAULT '';
DROP INDEX users_email_key;
CREATE UNIQUE INDEX users_email_key ON users (lower(email)) WHERE email <> '';
CREATE UNIQUE INDEX users_reg_no_key ON users (reg_no) WHERE reg_no <> '';
ALTER TABLE books DROP CONSTRAINT books_isbn_key;
CREATE UNIQUE INDEX books_isbn_key ON books (isbn) WHERE isbn <> '';
ALTER TABLE books DROP CONSTRAINT IF EXISTS books_publication_year_check;
`,
  },
  {
    version: 3,
    name: "copies, material types, gender, staff roles, visits",
    sql: `
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_status_check;
ALTER TABLE users ADD CONSTRAINT users_status_check CHECK (status IN ('active','suspended','alumni','left'));
ALTER TABLE users ADD COLUMN left_at timestamptz;
ALTER TABLE users ADD COLUMN gender text NOT NULL DEFAULT 'male' CHECK (gender IN ('male','female'));
ALTER TABLE users ADD COLUMN staff_role text CHECK (staff_role IS NULL OR staff_role IN ('librarian','assistant'));

ALTER TABLE books ADD COLUMN material text NOT NULL DEFAULT 'text' CHECK (material IN ('text','book_bank','reference','question_paper','departmental'));
ALTER TABLE books ADD COLUMN subject text NOT NULL DEFAULT 'Miscellaneous';
ALTER TABLE books ALTER COLUMN synopsis SET DEFAULT '';
CREATE INDEX books_material_idx ON books (material);
CREATE INDEX books_subject_idx ON books (subject);

CREATE TABLE copies (
  id text PRIMARY KEY,
  book_id text NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  barcode text NOT NULL UNIQUE,
  status text NOT NULL CHECK (status IN ('available','on_loan','lost','damaged','withdrawn')),
  acquired_at timestamptz NOT NULL
);
CREATE INDEX copies_book_idx ON copies (book_id);

ALTER TABLE loans ADD COLUMN copy_id text REFERENCES copies(id) ON DELETE SET NULL;
ALTER TABLE loans ADD COLUMN issued_by text;
CREATE INDEX loans_issued_idx ON loans (issued_at);
CREATE INDEX loans_returned_idx ON loans (returned_at);
CREATE INDEX loans_open_idx ON loans (due_at) WHERE returned_at IS NULL;
CREATE INDEX fines_created_idx ON fines (created_at);
CREATE INDEX reservations_created_idx ON reservations (created_at);

-- Reading-room check-ins. Not part of the circulation engine; written and read directly.
CREATE TABLE visits (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  entered_at timestamptz NOT NULL,
  left_at timestamptz
);
CREATE INDEX visits_entered_idx ON visits (entered_at);
CREATE INDEX visits_user_idx ON visits (user_id);
`,
  },
  {
    version: 4,
    name: "email preferences, outbox, book requests, notices",
    sql: `
-- Students choose whether to get e-mail copies of their notifications. No row means they have not been asked yet.
CREATE TABLE email_prefs (
  user_id text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  opt_in boolean NOT NULL,
  token text NOT NULL UNIQUE,
  decided_at timestamptz NOT NULL
);

-- Every e-mail the library would send. In demo mode nothing leaves the server; the message is kept here to read.
CREATE TABLE outbox (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  to_email text NOT NULL,
  subject text NOT NULL,
  body text NOT NULL,
  kind text NOT NULL,
  created_at timestamptz NOT NULL
);
CREATE INDEX outbox_user_idx ON outbox (user_id, created_at DESC);
CREATE INDEX outbox_created_idx ON outbox (created_at DESC);

-- Titles members ask the library to buy
CREATE TABLE book_requests (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title text NOT NULL,
  author text NOT NULL DEFAULT '',
  note text NOT NULL DEFAULT '',
  status text NOT NULL CHECK (status IN ('open','ordered','added','declined')),
  response text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL,
  resolved_at timestamptz
);
CREATE INDEX book_requests_user_idx ON book_requests (user_id, created_at DESC);

CREATE TABLE notices (
  id text PRIMARY KEY,
  title text NOT NULL,
  body text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL,
  expires_at timestamptz,
  author_id text
);
CREATE INDEX notices_created_idx ON notices (created_at DESC);
`,
  },
];
