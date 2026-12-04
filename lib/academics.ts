/**
 * lib/academics.ts
 * Departments and courses of Mallabhum Institute of Technology (B.Tech only).
 * This is the single place to edit when the institute adds or renames a course.
 */
import syllabus from "@/data/syllabus.json";
import type { Book, Course, Department, DepartmentCode } from "@/types/library";

export const INSTITUTE = {
  name: "Mallabhum Institute of Technology",
  short: "MIT",
  library: "Central Library",
  degree: "B.Tech",
  semesters: 8,
} as const;

export const DEPARTMENTS: readonly Department[] = [
  { code: "CSE", name: "Computer Science & Engineering", short: "CSE" },
  { code: "ECE", name: "Electronics & Communication Engineering", short: "ECE" },
  { code: "EE", name: "Electrical Engineering", short: "EE" },
  { code: "ME", name: "Mechanical Engineering", short: "ME" },
  { code: "CE", name: "Civil Engineering", short: "CE" },
];

export const SEMESTERS = [1, 2, 3, 4, 5, 6, 7, 8] as const;

/**
 * Every paper that has at least one borrowable book, generated from the syllabus workbooks in data/sheets
 * (run `npm run syllabus` after adding a workbook).
 */
export const COURSES: readonly Course[] = (syllabus.courses as Course[]).map((x) => ({ code: x.code, title: x.title, departments: x.departments, semester: x.semester }));

export const getDepartment = (code: DepartmentCode | null | undefined) => DEPARTMENTS.find((d) => d.code === code);
const COURSE_BY_CODE = new Map(COURSES.map((x) => [x.code, x]));
export const getCourse = (code: string) => COURSE_BY_CODE.get(code);
export const coursesOf = (department: DepartmentCode | null, semester: number | null = null) =>
  COURSES.filter((x) => (!department || x.departments.includes(department)) && (semester === null || x.semester === semester));

/** Branches a paper is taught to, e.g. "CSE, ME, CE" */
export const courseBranches = (course: Pick<Course, "departments">) => course.departments.join(", ");

/** Courses a book is prescribed for, resolved from its codes. */
export const bookCourses = (book: Pick<Book, "courseCodes">): Course[] =>
  book.courseCodes.map(getCourse).filter((x): x is Course => !!x);

/** A book with no course codes is "out-of-course" (general reading). */
export const isCourseBook = (book: Pick<Book, "courseCodes">) => book.courseCodes.length > 0;

export const ordinal = (n: number) => `${n}${n === 1 ? "st" : n === 2 ? "nd" : n === 3 ? "rd" : "th"}`;
export const semesterLabel = (n: number) => `${ordinal(n)} semester`;
