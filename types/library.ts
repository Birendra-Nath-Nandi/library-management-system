/**
 * types/library.ts
 * Single source of truth for every domain type in the LMS.
 * All dates are ISO-8601 strings so the store serialises cleanly to
 * localStorage today and to a SQL/Supabase timestamptz column later.
 */

/* ------------------------------------------------------------------ */
/* Primitives                                                          */
/* ------------------------------------------------------------------ */

export type ID = string;
export type ISODateString = string;

export type Role = "admin" | "member";
export type StaffRole = "librarian" | "assistant";
export type MembershipTier = "Student" | "Faculty" | "Staff";
export type DepartmentCode = "CSE" | "ECE" | "EE" | "ME" | "CE";

export interface Department {
  code: DepartmentCode;
  name: string;
  short: string;
}

export interface Course {
  /** University paper code, e.g. "PCC-CS301" */
  code: string;
  title: string;
  /** Branches that take this paper (first-year papers are shared by several) */
  departments: DepartmentCode[];
  /** 1-8 */
  semester: number;
}
/** Alumni and members who left are kept for the library's records and statistics but are not part of day-to-day circulation. */
export type MemberStatus = "active" | "suspended" | "alumni" | "left";
export type Gender = "male" | "female";

/** What kind of item a title is. Each kind has its own borrowing limits (see LibrarySettings.policies). */
export type Material = "text" | "book_bank" | "reference" | "question_paper" | "departmental";
export const MATERIALS: readonly Material[] = ["text", "book_bank", "reference", "question_paper", "departmental"];
export const MATERIAL_LABELS: Record<Material, string> = {
  text: "Text book",
  book_bank: "Book bank",
  reference: "Reference",
  question_paper: "Question papers & syllabus",
  departmental: "Departmental library",
};

/** Library catalogue subjects, as reported by the library's own statistics */
export const SUBJECTS = [
  "Computer Science Engineering",
  "Civil Engineering",
  "Electronics & Communication Engineering",
  "Electrical Engineering",
  "Information Technology",
  "Mechanical Engineering",
  "Production Engineering",
  "Physics",
  "Chemistry",
  "English",
  "Mathematics",
  "Miscellaneous",
] as const;
export type Subject = (typeof SUBJECTS)[number];

export const GENRES = [
  "Textbook",
  "Reference",
  "Fiction",
  "Classic",
  "Science Fiction",
  "Fantasy",
  "Mystery & Thriller",
  "Romance",
  "Non-Fiction",
  "Biography",
  "History",
  "Science",
  "Technology",
  "Self-Help",
] as const;
export type Genre = (typeof GENRES)[number];

export const MEMBERSHIP_TIERS: readonly MembershipTier[] = ["Student", "Faculty", "Staff"];

/* ------------------------------------------------------------------ */
/* Entities                                                            */
/* ------------------------------------------------------------------ */

export interface ShelfLocation {
  /** e.g. "A-03" */
  aisle: string;
  /** Shelf number within the aisle, 1-based */
  shelf: number;
  /** Human readable section, e.g. "Classics" */
  section: string;
}

export interface Book {
  id: ID;
  isbn: string; // stored digits-only (ISBN-10 may end in X)
  title: string;
  author: string;
  genre: Genre;
  /** Courses this book is prescribed for. Empty means out-of-course (general) reading. */
  courseCodes: string[];
  publisher: string;
  publicationYear: number;
  synopsis: string;
  pages: number;
  language: string;
  /** Kind of item: decides the loan period and limit */
  material: Material;
  /** Catalogue subject for statistics */
  subject: Subject;
  /** Remote cover. The UI must render a graceful fallback when this is empty or fails to load. */
  coverUrl: string;
  totalCopies: number;
  /** Copies physically on the shelf (includes copies currently held for a waitlisted member). */
  availableCopies: number;
  shelfLocation: ShelfLocation;
  createdAt: ISODateString;
}

/** Fields an admin supplies when creating / editing a book. */
export type BookInput = Omit<Book, "id" | "createdAt">;

/** One physical copy of a title, with its own accession barcode. */
export type CopyStatus = "available" | "on_loan" | "lost" | "damaged" | "withdrawn";
export interface Copy {
  id: ID;
  bookId: ID;
  /** Accession number printed on the copy's barcode label, e.g. "MIT-0012345" */
  barcode: string;
  status: CopyStatus;
  acquiredAt: ISODateString;
}

export interface User {
  id: ID;
  /** Printed on the digital card + encoded in its QR/barcode, e.g. "LIB-2026-0001" */
  memberCode: string;
  name: string;
  email: string;
  role: Role;
  tier: MembershipTier;
  gender: Gender;
  /** Library staff only: what they may do */
  staffRole: StaffRole | null;
  /** When a member left or graduated (alumni and members who left only) */
  leftAt: ISODateString | null;
  /** Student department (null for librarians and staff) */
  department: DepartmentCode | null;
  /** Current semester 1-8 (students only) */
  semester: number | null;
  /** University roll number (students only), empty otherwise. Students sign in with it. */
  rollNo: string;
  /** University registration number (students only), empty otherwise */
  regNo: string;
  status: MemberStatus;
  phone: string;
  avatarUrl: string;
  joinedAt: ISODateString;
  annualReadingGoal: number;
}

export interface Loan {
  id: ID;
  bookId: ID;
  userId: ID;
  issuedAt: ISODateString;
  dueAt: ISODateString;
  returnedAt: ISODateString | null;
  /** The physical copy handed over (null only for very old records) */
  copyId: ID | null;
  /** Staff member who issued it */
  issuedById: ID | null;
  renewalCount: number;
  /** Set when a member taps "Initiate Return"; the librarian completes it at the desk. */
  returnRequestedAt: ISODateString | null;
}

export type LoanStatus = "active" | "overdue" | "returned";

export type ReservationStatus = "waiting" | "ready" | "fulfilled" | "cancelled" | "expired";

export interface Reservation {
  id: ID;
  bookId: ID;
  userId: ID;
  createdAt: ISODateString;
  status: ReservationStatus;
  /** When the member was told a copy is being held for them */
  notifiedAt: ISODateString | null;
  /** Hold lapses at this time and the copy moves to the next person */
  holdExpiresAt: ISODateString | null;
  resolvedAt: ISODateString | null;
}

export type FineStatus = "pending" | "paid" | "waived";

export interface Fine {
  id: ID;
  userId: ID;
  /** null for manual fines (e.g. damaged book) that are not tied to a loan */
  loanId: ID | null;
  bookId: ID | null;
  /** Current amount owed (can be adjusted by a librarian) */
  amount: number;
  /** Amount originally calculated, kept for audit */
  originalAmount: number;
  daysOverdue: number;
  reason: string;
  status: FineStatus;
  createdAt: ISODateString;
  resolvedAt: ISODateString | null;
}

export interface Review {
  id: ID;
  bookId: ID;
  userId: ID;
  rating: number; // 1-5
  comment: string;
  createdAt: ISODateString;
}

export interface WishlistEntry {
  userId: ID;
  bookId: ID;
  addedAt: ISODateString;
}

export type NotificationType = "due_soon" | "overdue" | "hold_ready" | "fine" | "info";

export interface AppNotification {
  id: ID;
  userId: ID;
  type: NotificationType;
  title: string;
  message: string;
  createdAt: ISODateString;
  read: boolean;
  bookId?: ID;
  /** Prevents the sync job from generating the same system alert twice */
  dedupeKey?: string;
}

export type ActivityType =
  | "loan_issued"
  | "loan_returned"
  | "loan_renewed"
  | "return_requested"
  | "reservation_created"
  | "reservation_cancelled"
  | "hold_ready"
  | "fine_created"
  | "fine_collected"
  | "fine_waived"
  | "fine_adjusted"
  | "member_status"
  | "member_registered"
  | "member_updated"
  | "book_added"
  | "book_updated"
  | "book_deleted"
  | "copy_status"
  | "review_submitted"
  | "settings_updated";

export interface ActivityEntry {
  id: ID;
  type: ActivityType;
  message: string;
  createdAt: ISODateString;
  actorId: ID | null;
}

/** Borrowing limit for one kind of item and one kind of member. `max` of 0 means "can't be taken out". */
export interface PolicyRule {
  group: "student" | "staff";
  material: Material;
  max: number;
  days: number;
  renewable: boolean;
}

export interface Holiday {
  /** YYYY-MM-DD */
  date: string;
  name: string;
}

export interface LibrarySettings {
  /** Limits per member group and kind of item */
  policies: PolicyRule[];
  maxRenewals: number;
  /** Late fee in rupees (INR) per overdue day */
  dailyLateFee: number;
  /** A member with pending fines >= this amount cannot borrow */
  fineBlockThreshold: number;
  /** How long a waitlisted member has to collect a held copy */
  holdWindowDays: number;
  /** Days of the week the library is closed, 0 = Sunday */
  closedWeekdays: number[];
  /** Local opening and closing hour (24h), used for due times */
  openHour: number;
  closeHour: number;
  holidays: Holiday[];
}

/* ------------------------------------------------------------------ */
/* Results & derived view-models                                       */
/* ------------------------------------------------------------------ */

/** Every mutating store action returns this so the UI can toast success / error uniformly. */
export type ActionResult<T = undefined> =
  | { ok: true; data: T; message?: string }
  | { ok: false; error: string };

export type IneligibilityCode =
  | "user_not_found"
  | "book_not_found"
  | "suspended"
  | "max_books"
  | "fines_blocked"
  | "already_borrowed"
  | "no_copies"
  | "not_lendable"
  | "type_limit";

export interface IneligibilityReason {
  code: IneligibilityCode;
  message: string;
}

export type EligibilityResult =
  | { eligible: true }
  | { eligible: false; reasons: IneligibilityReason[] };

export type RenewalCheck = { allowed: true } | { allowed: false; reason: string };

export interface ReturnOutcome {
  loan: Loan;
  daysOverdue: number;
  fine: Fine | null;
  /** Member who was told a copy is now waiting for them, if any */
  notifiedUserId: ID | null;
}

export interface WaitEstimate {
  /** 0 when a copy is already being held for the member, otherwise 1-based place in line */
  position: number;
  estimatedDate: ISODateString | null;
  estimatedDays: number | null;
}

/** What the primary button on the Book Details dialog / drawer should do. */
export type BookActionKind =
  | "borrow" // copy available -> "Reserve for pickup"
  | "claim_hold" // copy already set aside for this member -> "Ready for pickup"
  | "waitlist" // out of stock -> "Join Waitlist"
  | "waitlisted" // already in the queue -> "On Waitlist (#n)"
  | "borrowed" // already has it -> "Already borrowed"
  | "read_only"; // can't be taken out -> "Read in the library"

export interface BookWithMeta extends Book {
  ratingAverage: number; // 0 when unreviewed
  reviewCount: number;
  /** Copies a non-holding member can actually borrow right now */
  freeCopies: number;
}

/* Catalog explorer */

export type AvailabilityFilter = "all" | "available" | "unavailable";
export type CatalogSortKey =
  | "relevance"
  | "title-asc"
  | "title-desc"
  | "author-asc"
  | "year-desc"
  | "year-asc"
  | "rating-desc"
  | "availability-desc";

export type CollectionFilter = "all" | "course" | "general";

export interface CatalogFilters {
  query: string;
  /** course = prescribed for a course, general = out-of-course reading */
  collection: CollectionFilter;
  department: DepartmentCode | null;
  semester: number | null;
  courseCode: string | null;
  genres: Genre[];
  /** Kind of item (text book, book bank, reference...) */
  material: Material | "all";
  subject: Subject | "all";
  availability: AvailabilityFilter;
  yearFrom: number | null;
  yearTo: number | null;
  minRating: number; // 0 = any
  sort: CatalogSortKey;
}

export const DEFAULT_CATALOG_FILTERS: CatalogFilters = {
  query: "",
  collection: "all",
  department: null,
  semester: null,
  courseCode: null,
  genres: [],
  availability: "all",
  material: "all",
  subject: "all",
  yearFrom: null,
  yearTo: null,
  minRating: 0,
  sort: "relevance",
};

/** How the librarian confirmed who is at the desk before issuing a book */
export type CardVerification = "card_scan" | "manual_id";

export interface NewMemberInput {
  name: string;
  email: string;
  phone: string;
  tier: MembershipTier;
  department: DepartmentCode | null;
  semester: number | null;
  rollNo: string;
  regNo: string;
  /** Birth date, only used to set the first password (DDMMYYYY). It is never stored. */
  dob: string;
  gender: Gender;
  annualReadingGoal: number;
}

/** The whole library as one snapshot. The server loads it from the database; the browser holds a scoped copy of it. */
export interface LibraryData {
  users: User[];
  books: Book[];
  /** Physical copies. Only the server keeps this list; the browser asks for a title's copies when it needs them. */
  copies: Copy[];
  loans: Loan[];
  reservations: Reservation[];
  fines: Fine[];
  reviews: Review[];
  wishlist: WishlistEntry[];
  notifications: AppNotification[];
  activity: ActivityEntry[];
  settings: LibrarySettings;
  /** Whoever is signed in (the session user). */
  currentUserId: ID | null;
}

/** Demo sign-in choices: the librarian, a student, or a faculty member (the college staff set) */
export type DemoPersona = "admin" | "member" | "faculty";
