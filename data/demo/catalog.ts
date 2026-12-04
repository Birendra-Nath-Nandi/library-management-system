/**
 * data/demo/catalog.ts
 * The library's holdings: 3,636 titles and every physical copy with its own barcode.
 *
 *  - 1,567 titles come from the MAKAUT syllabus lists (data/syllabus.json) and 16 are general reading.
 *  - The other titles are generated so the catalogue matches the size the library reports. They use invented authors
 *    and have no ISBN; the librarian can correct a record from the book edit form.
 *  - 163 of the harder textbooks sit in the book bank (about 6,100 volumes), a few hundred reference titles,
 *    question-paper sets, and 648 titles kept in the departmental libraries for reading there only.
 *  - Copy counts follow how many students need a title, kept a little below demand so some titles run short.
 */
import { GENERAL_BOOKS } from "@/data/general-books";
import syllabus from "@/data/syllabus.json";
import { COURSES } from "@/lib/academics";
import { coverUrlForIsbn } from "@/lib/isbn";
import { addDays } from "@/lib/rules";
import { BRANCHES, CURRENT_BY_YEAR } from "@/data/demo/people";
import { between, chance, logNormal, pick, shuffle, type Rand } from "@/data/demo/rng";
import { formatBarcode } from "@/lib/engine/copies";
import type { Book, Copy, DepartmentCode, Genre, Material, Subject } from "@/types/library";

export const TARGET_TITLES = 3636;
export const BOOK_BANK_TITLES = 163;
export const BOOK_BANK_VOLUMES = 6137;
export const DEPARTMENTAL_TITLES = 648;
export const DEPARTMENTAL_VOLUMES = 850;

const DEPT_SUBJECT: Record<DepartmentCode, Subject> = {
  CSE: "Computer Science Engineering", ECE: "Electronics & Communication Engineering", EE: "Electrical Engineering", ME: "Mechanical Engineering", CE: "Civil Engineering",
};
const DEPT_SECTION: Record<DepartmentCode, string> = {
  CSE: "Computer Science & Engineering", ECE: "Electronics & Communication", EE: "Electrical Engineering", ME: "Mechanical Engineering", CE: "Civil Engineering",
};

const TOPICS: Record<Subject, string[]> = {
  "Computer Science Engineering": ["Data Structures", "Algorithms", "Operating Systems", "Computer Networks", "Database Systems", "Compiler Design", "Computer Architecture", "Theory of Computation", "Software Engineering", "Artificial Intelligence", "Machine Learning", "Computer Graphics", "Cryptography", "Distributed Systems", "Discrete Structures", "Programming in C", "Object-Oriented Programming", "Digital Logic", "Cloud Computing", "Data Mining"],
  "Information Technology": ["Web Technologies", "Information Security", "Internet of Things", "Big Data Analytics", "Mobile Application Development", "Software Testing", "Information Retrieval", "Network Security", "Data Warehousing", "E-Commerce", "Human-Computer Interaction", "Systems Analysis and Design", "Multimedia Systems", "Python Programming", "Java Programming", "Wireless Sensor Networks", "Blockchain Technology", "Computer Forensics"],
  "Electronics & Communication Engineering": ["Analog Circuits", "Digital Signal Processing", "Communication Systems", "VLSI Design", "Microprocessors", "Electromagnetic Theory", "Antennas and Wave Propagation", "Control Systems", "Embedded Systems", "Microwave Engineering", "Optical Fibre Communication", "Digital Communication", "Electronic Devices", "Mobile Communication", "Satellite Communication", "Information Theory"],
  "Electrical Engineering": ["Electrical Machines", "Power Systems", "Power Electronics", "Circuit Theory", "Control Engineering", "Electrical Measurements", "High Voltage Engineering", "Switchgear and Protection", "Electric Drives", "Renewable Energy Systems", "Network Analysis", "Utilization of Electric Power", "Transformers", "Smart Grids", "Instrumentation"],
  "Mechanical Engineering": ["Thermodynamics", "Fluid Mechanics", "Heat Transfer", "Machine Design", "Strength of Materials", "Theory of Machines", "Manufacturing Processes", "Internal Combustion Engines", "Refrigeration and Air Conditioning", "Finite Element Analysis", "Engineering Mechanics", "Turbomachinery", "Metrology", "CAD/CAM", "Robotics", "Industrial Engineering"],
  "Production Engineering": ["Production Planning and Control", "Metal Cutting", "Machine Tools", "Welding Technology", "Foundry Technology", "Tool Design", "Work Study", "Quality Control", "Operations Research", "Industrial Management", "Casting and Forming", "Non-Conventional Machining", "Plant Layout", "Supply Chain Management", "Lean Manufacturing"],
  "Civil Engineering": ["Structural Analysis", "Concrete Technology", "Soil Mechanics", "Foundation Engineering", "Surveying", "Transportation Engineering", "Environmental Engineering", "Hydrology", "Water Resources", "Steel Structures", "Building Materials", "Construction Management", "Irrigation Engineering", "Earthquake Engineering", "Fluid Mechanics for Civil Engineers"],
  Physics: ["Engineering Physics", "Quantum Mechanics", "Optics", "Solid State Physics", "Electrodynamics", "Statistical Mechanics", "Modern Physics", "Waves and Oscillations", "Semiconductor Physics", "Laser Physics"],
  Chemistry: ["Engineering Chemistry", "Physical Chemistry", "Organic Chemistry", "Inorganic Chemistry", "Polymer Science", "Corrosion Science", "Environmental Chemistry", "Analytical Chemistry", "Material Science", "Fuels and Combustion"],
  English: ["Technical English", "Communication Skills", "Business Communication", "English Grammar and Composition", "Report Writing", "Professional Ethics", "Soft Skills", "Technical Writing", "Literature for Engineers", "Vocabulary Building"],
  Mathematics: ["Engineering Mathematics", "Linear Algebra", "Differential Equations", "Probability and Statistics", "Numerical Methods", "Complex Variables", "Vector Calculus", "Transform Techniques", "Graph Theory", "Optimization Techniques"],
  Miscellaneous: ["Environmental Studies", "Indian Constitution", "Engineering Economics", "Entrepreneurship", "Management Principles", "Human Values", "General Knowledge", "Essays and Biographies", "Competitive Examinations", "Career Guidance"],
};
const SUBJECT_ORDER = Object.keys(TOPICS) as Subject[];
const SUBJECT_AISLE: Record<Subject, string> = {
  "Computer Science Engineering": "T-CSE", "Information Technology": "T-IT", "Electronics & Communication Engineering": "T-ECE", "Electrical Engineering": "T-EE",
  "Mechanical Engineering": "T-ME", "Production Engineering": "T-PE", "Civil Engineering": "T-CE", Physics: "T-PHY", Chemistry: "T-CHM", English: "T-ENG", Mathematics: "T-MTH", Miscellaneous: "T-GEN",
};
/** How many extra titles each subject gets, proportional to how much of the shelf it takes */
const EXTRA_SPLIT: Record<Subject, number> = {
  "Computer Science Engineering": 0.16, "Information Technology": 0.12, "Electronics & Communication Engineering": 0.1, "Electrical Engineering": 0.1, "Mechanical Engineering": 0.1,
  "Production Engineering": 0.07, "Civil Engineering": 0.09, Physics: 0.06, Chemistry: 0.05, English: 0.04, Mathematics: 0.07, Miscellaneous: 0.04,
};
const PATTERNS = ["Fundamentals of %", "%: Principles and Practice", "Advanced %", "Introduction to %", "Problems and Solutions in %", "Handbook of %", "Modern %", "Essentials of %", "%: Theory and Applications", "A Textbook of %", "Concepts in %", "% Made Simple", "Schaum-style Exercises in %", "Applied %", "Elements of %"];
const PUBLISHERS = ["Oxford University Press", "Tata McGraw-Hill", "PHI Learning", "Pearson Education", "S. Chand & Company", "Wiley India", "Cengage Learning", "New Age International", "Khanna Publishers", "Dhanpat Rai & Sons", "Universities Press", "McGraw-Hill Education", "Laxmi Publications", "BPB Publications", "Vikas Publishing House", "Technical Publications"];
const INITIALS = "ABCDEGHJKMNPRSTVW".split("");
const SURN = "Agarwal Banerjee Bhattacharya Chakraborty Chandra Das Desai Ghosh Gupta Iyer Jain Kapoor Khan Kulkarni Mahajan Mehta Menon Mishra Mukherjee Nair Pillai Rao Reddy Roy Saxena Sen Sharma Singh Srinivasan Thakur Varma Verma Joshi Bose Dutta Basu Murthy Patel Pandey Sinha Mallick Hazra Mandal Rathore Bansal Goyal Ahuja Naidu Krishnan Kumar Walker Bennett Hughes Collins Fischer Harper Morgan Peterson Sullivan Whitfield Lawson Hartley Brennan Okafor Lindqvist".split(" ");

const ordinal = (n: number) => ["", "1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th"][n] ?? `${n}th`;

interface SyllabusBook { title: string; author: string; publisher: string; year: number | null; courseCodes: string[] }

function subjectOfCourses(codes: string[]): { subject: Subject; depts: DepartmentCode[] } {
  const courses = codes.map((c) => COURSES.find((x) => x.code === c)).filter(Boolean) as (typeof COURSES)[number][];
  if (!courses.length) return { subject: "Miscellaneous", depts: [] };
  const first = courses[0];
  const depts = [...new Set(courses.flatMap((c) => c.departments))] as DepartmentCode[];
  const title = first.title.toLowerCase();
  if (depts.length === 1) return { subject: DEPT_SUBJECT[depts[0]], depts };
  if (/physic/.test(title)) return { subject: "Physics", depts };
  if (/chem/.test(title)) return { subject: "Chemistry", depts };
  if (/math|calculus|algebra|probab|numerical|statistic/.test(title)) return { subject: "Mathematics", depts };
  if (/english|communicat|language/.test(title)) return { subject: "English", depts };
  const dominant = depts.length ? DEPT_SUBJECT[depts[0]] : "Miscellaneous";
  return { subject: /management|economic|environment|constitution|values|ethic/.test(title) ? "Miscellaneous" : dominant, depts };
}

function shelf(material: Material, subject: Subject, dept: DepartmentCode | null, rand: Rand, code?: string): Book["shelfLocation"] {
  const n = between(rand, 1, 8);
  if (material === "book_bank") return { aisle: `BB-${dept ?? "GEN"}`, shelf: n, section: "Book Bank" };
  if (material === "reference") return { aisle: "REF", shelf: n, section: "Reference" };
  if (material === "question_paper") return { aisle: "QP", shelf: n, section: "Question Papers & Syllabus" };
  if (material === "departmental") return { aisle: `DL-${dept ?? "GEN"}`, shelf: n, section: `${dept ? DEPT_SECTION[dept] : "General"} Departmental Library` };
  void code;
  return { aisle: SUBJECT_AISLE[subject], shelf: n, section: subject === "Miscellaneous" ? "General" : subject };
}

export interface Catalog {
  books: Book[];
  copies: Copy[];
  /** Everything students are expected to need each semester */
  bySemester: Map<string, Book[]>;
  weight: Map<string, number>;
  general: Book[];
}

export function buildCatalog(now: Date, rand: Rand): Catalog {
  const books: Book[] = [];
  const synopsisFor = (b: { title: string; subject: Subject }) => "";
  void synopsisFor;
  const acquired = () => addDays(now, -between(rand, 420, 2600));

  /* ---- syllabus titles ---- */
  (syllabus.books as SyllabusBook[]).forEach((s, i) => {
    const { subject, depts } = subjectOfCourses(s.courseCodes);
    const dept = depts.length === 1 ? depts[0] : null;
    books.push({
      id: `s${String(i + 1).padStart(3, "0")}`, isbn: "", title: s.title, author: s.author || "Author not listed", genre: "Textbook", courseCodes: s.courseCodes,
      publisher: s.publisher, publicationYear: s.year ?? 0, synopsis: "", pages: 0, language: "English", material: "text", subject, coverUrl: "",
      totalCopies: 0, availableCopies: 0, shelfLocation: shelf("text", subject, dept, rand), createdAt: acquired(),
    });
  });
  for (const g of GENERAL_BOOKS) {
    books.push({
      id: g.id, isbn: g.isbn, title: g.title, author: g.author, genre: g.genre, courseCodes: [], publisher: g.publisher, publicationYear: g.year, synopsis: g.synopsis,
      pages: g.pages, language: "English", material: "text", subject: "Miscellaneous", coverUrl: coverUrlForIsbn(g.isbn), totalCopies: 0, availableCopies: 0,
      shelfLocation: { aisle: g.shelf[0], shelf: g.shelf[1], section: g.shelf[2] }, createdAt: acquired(),
    });
  }
  const general = books.filter((b) => b.courseCodes.length === 0);

  /* ---- generated titles ---- */
  const used = new Set(books.map((b) => b.title.toLowerCase()));
  const author = () => `${pick(rand, INITIALS)}. ${chance(rand, 0.45) ? `${pick(rand, INITIALS)}. ` : ""}${pick(rand, SURN)}`;
  const coursesBySubject = new Map<Subject, (typeof COURSES)[number][]>();
  for (const c of COURSES) {
    const subj = subjectOfCourses([c.code]).subject;
    coursesBySubject.set(subj, [...(coursesBySubject.get(subj) ?? []), c]);
  }
  const makeTitle = (subject: Subject) => {
    for (let tries = 0; ; tries++) {
      const topic = pick(rand, TOPICS[subject]);
      let t = pick(rand, PATTERNS).replace("%", topic);
      if (tries > 3) t += `, ${ordinal(between(rand, 2, 6))} Edition`;
      if (!used.has(t.toLowerCase())) {
        used.add(t.toLowerCase());
        return t;
      }
    }
  };
  const extraTotal = TARGET_TITLES - books.length;
  const QP_TITLES = 50;
  const REF_EXTRA = 140;
  let seq = 0;
  const addGenerated = (subject: Subject, material: Material, dept: DepartmentCode | null, attach: boolean): Book => {
    const course = attach ? pick(rand, coursesBySubject.get(subject) ?? []) : undefined;
    const year = between(rand, 1996, 2024);
    const b: Book = {
      id: `x${String(++seq).padStart(4, "0")}`, isbn: "", title: makeTitle(subject), author: author(), genre: material === "reference" ? "Reference" : "Textbook",
      courseCodes: course ? [course.code] : [], publisher: pick(rand, PUBLISHERS), publicationYear: year, synopsis: "", pages: between(rand, 220, 980),
      language: "English", material, subject, coverUrl: "", totalCopies: 0, availableCopies: 0, shelfLocation: shelf(material, subject, dept, rand), createdAt: acquired(),
    };
    books.push(b);
    return b;
  };
  const deptOfSubject = (s: Subject): DepartmentCode | null => BRANCHES.find((d) => DEPT_SUBJECT[d] === s) ?? (s === "Information Technology" ? "CSE" : s === "Production Engineering" ? "ME" : null);

  // Question paper and syllabus sets: one per branch and semester, plus syllabus booklets
  for (const dept of BRANCHES) {
    for (let sem = 1; sem <= 8; sem++) {
      books.push({
        id: `x${String(++seq).padStart(4, "0")}`, isbn: "", title: `MAKAUT Question Papers: ${dept} Semester ${sem} (previous years)`, author: "MAKAUT", genre: "Reference", courseCodes: [], publisher: "Library compilation",
        publicationYear: 2024, synopsis: "", pages: 0, language: "English", material: "question_paper", subject: DEPT_SUBJECT[dept], coverUrl: "", totalCopies: 0, availableCopies: 0,
        shelfLocation: shelf("question_paper", DEPT_SUBJECT[dept], dept, rand), createdAt: acquired(),
      });
    }
    books.push({
      id: `x${String(++seq).padStart(4, "0")}`, isbn: "", title: `B.Tech ${dept} Syllabus (all semesters)`, author: "MAKAUT", genre: "Reference", courseCodes: [], publisher: "MAKAUT", publicationYear: 2022, synopsis: "", pages: 0,
      language: "English", material: "question_paper", subject: DEPT_SUBJECT[dept], coverUrl: "", totalCopies: 0, availableCopies: 0, shelfLocation: shelf("question_paper", DEPT_SUBJECT[dept], dept, rand), createdAt: acquired(),
    });
  }
  const qpMade = seq;
  void qpMade;
  const remaining = () => TARGET_TITLES - books.length;
  // Departmental library titles (read only)
  const subjectPool = SUBJECT_ORDER.flatMap((s) => Array(Math.round(EXTRA_SPLIT[s] * 100)).fill(s) as Subject[]);
  for (let i = 0; i < DEPARTMENTAL_TITLES && remaining() > 0; i++) {
    const subject = pick(rand, subjectPool);
    addGenerated(subject, "departmental", deptOfSubject(subject), false);
  }
  for (let i = 0; i < REF_EXTRA && remaining() > 0; i++) {
    const subject = pick(rand, subjectPool);
    addGenerated(subject, "reference", deptOfSubject(subject), false);
  }
  while (remaining() > 0) {
    const subject = pick(rand, subjectPool);
    addGenerated(subject, "text", deptOfSubject(subject), chance(rand, 0.55));
  }
  void QP_TITLES;
  void extraTotal;

  /* ---- reclassify: book bank and reference among the syllabus titles ---- */
  const hardSyllabus = books.filter((b) => b.id.startsWith("s") && b.courseCodes.some((c) => {
    const x = COURSES.find((k) => k.code === c);
    return x && x.semester >= 4 && !/open elective/i.test((x as { category?: string }).category ?? "");
  }));
  const bank = shuffle(rand, [...hardSyllabus]).slice(0, BOOK_BANK_TITLES);
  for (const b of bank) {
    b.material = "book_bank";
    b.shelfLocation = shelf("book_bank", b.subject, deptOfSubject(b.subject), rand);
  }
  const handbooks = books.filter((b) => b.material === "text" && b.id.startsWith("s") && /handbook|dictionary|encyclop|manual|tables|standard/i.test(b.title));
  for (const b of handbooks) {
    b.material = "reference";
    b.genre = "Reference";
    b.shelfLocation = shelf("reference", b.subject, null, rand);
  }

  /* ---- who needs what ---- */
  const bySemester = new Map<string, Book[]>();
  const demand = new Map<string, number>();
  for (const b of books) {
    for (const code of b.courseCodes) {
      const c = COURSES.find((x) => x.code === code);
      if (!c) continue;
      for (const d of c.departments as DepartmentCode[]) {
        const k = `${d}:${c.semester}`;
        const list = bySemester.get(k) ?? [];
        if (!list.includes(b)) list.push(b);
        bySemester.set(k, list);
        demand.set(b.id, (demand.get(b.id) ?? 0) + CURRENT_BY_YEAR[d][Math.ceil(c.semester / 2) - 1]);
      }
    }
  }
  // Each title is borrowed with its own popularity
  const weight = new Map<string, number>();
  for (const b of books) weight.set(b.id, logNormal(rand, 0.9) * (b.id.startsWith("x") ? 0.45 : 1));

  /* ---- copies ---- */
  const target = new Map<string, number>();
  const COPY_SCALE = 0.05;
  for (const b of books) {
    if (b.material === "text") {
      const d = demand.get(b.id) ?? 0;
      const n = d ? Math.round(d * COPY_SCALE * logNormal(rand, 0.5)) : b.courseCodes.length === 0 ? between(rand, 1, 4) : between(rand, 1, 2);
      target.set(b.id, Math.max(1, Math.min(14, n)));
    } else if (b.material === "reference") target.set(b.id, between(rand, 1, 3));
    else if (b.material === "question_paper") target.set(b.id, between(rand, 6, 10));
  }
  // A handful of popular general books are scarce: one copy, many readers
  for (const b of general) if (chance(rand, 0.35)) target.set(b.id, 1);
  // Book bank: 163 titles, 6,137 volumes
  const rawBank = bank.map(() => logNormal(rand, 0.35));
  const sum = rawBank.reduce((a, c) => a + c, 0);
  let left = BOOK_BANK_VOLUMES;
  bank.forEach((b, i) => {
    const n = i === bank.length - 1 ? left : Math.max(8, Math.round((rawBank[i] / sum) * BOOK_BANK_VOLUMES));
    target.set(b.id, n);
    left -= n;
  });
  // Departmental library: 850 volumes over 648 titles
  const dep = books.filter((b) => b.material === "departmental");
  const doubles = new Set(shuffle(rand, [...dep]).slice(0, DEPARTMENTAL_VOLUMES - dep.length).map((b) => b.id));
  for (const b of dep) target.set(b.id, doubles.has(b.id) ? 2 : 1);

  const copies: Copy[] = [];
  let n = 1;
  for (const b of [...books].sort((a, c) => a.createdAt.localeCompare(c.createdAt))) {
    const total = target.get(b.id) ?? 1;
    for (let i = 0; i < total; i++) {
      const roll = rand();
      // About 1% of copies have gone missing and 1.5% are too damaged to lend; the library has not replaced them yet
      const status: Copy["status"] = b.material === "departmental" || total < 3 ? "available" : roll < 0.01 ? "lost" : roll < 0.025 ? "damaged" : "available";
      copies.push({ id: `c${String(n).padStart(6, "0")}`, bookId: b.id, barcode: formatBarcode(n), status, acquiredAt: addDays(b.createdAt, between(rand, 0, 20)) });
      n++;
    }
  }
  return { books, copies, bySemester, weight, general };
}
