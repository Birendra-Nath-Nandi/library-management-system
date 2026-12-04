/**
 * data/general-books.ts
 * Out-of-course reading kept in the demo library: novels, popular science and self-help. These are not on any syllabus.
 * ISBNs are sample values; the librarian can correct them with the ISBN lookup when editing a book.
 */
import type { Genre } from "@/types/library";

export interface GeneralBook {
  id: string;
  isbn: string;
  title: string;
  author: string;
  genre: Genre;
  publisher: string;
  year: number;
  pages: number;
  copies: number;
  synopsis: string;
  shelf: [aisle: string, shelf: number, section: string];
}

export const GENERAL_BOOKS: GeneralBook[] = [
  {
    id: "b1",
    isbn: "9780061120084",
    title: "To Kill a Mockingbird",
    author: "Harper Lee",
    genre: "Classic",
    publisher: "Harper Perennial",
    year: 1960,
    pages: 336,
    copies: 4,
    synopsis:
      "Seen through the eyes of a young girl in a small Alabama town, a lawyer's defence of a wrongly accused man exposes the prejudice running beneath everyday life.",
    shelf: ["A-01", 2, "Classics"],
  },
  {
    id: "b2",
    isbn: "9780451524935",
    title: "1984",
    author: "George Orwell",
    genre: "Classic",
    publisher: "Signet Classics",
    year: 1949,
    pages: 328,
    copies: 3,
    synopsis:
      "In a surveillance state that rewrites history and polices thought, one clerk's quiet rebellion becomes a dangerous act of hope.",
    shelf: ["A-01", 3, "Classics"],
  },
  {
    id: "b3",
    isbn: "9780743273565",
    title: "The Great Gatsby",
    author: "F. Scott Fitzgerald",
    genre: "Classic",
    publisher: "Scribner",
    year: 1925,
    pages: 180,
    copies: 2,
    synopsis:
      "A mysterious millionaire throws lavish parties on Long Island in pursuit of a lost love, and the Jazz Age glitter begins to crack.",
    shelf: ["A-01", 4, "Classics"],
  },
  {
    id: "b4",
    isbn: "9780141439518",
    title: "Pride and Prejudice",
    author: "Jane Austen",
    genre: "Romance",
    publisher: "Penguin Classics",
    year: 1813,
    pages: 480,
    copies: 1,
    synopsis:
      "Elizabeth Bennet and the proud Mr Darcy trade barbed wit and hasty judgements in a sharp comedy of manners, money and marriage.",
    shelf: ["A-02", 1, "Romance"],
  },
  {
    id: "b5",
    isbn: "9780062316097",
    title: "Sapiens: A Brief History of Humankind",
    author: "Yuval Noah Harari",
    genre: "History",
    publisher: "Harper",
    year: 2015,
    pages: 464,
    copies: 3,
    synopsis:
      "A sweeping account of how Homo sapiens came to dominate the planet, from the cognitive revolution to modern capitalism and technology.",
    shelf: ["B-02", 1, "History"],
  },
  {
    id: "b6",
    isbn: "9780441172719",
    title: "Dune",
    author: "Frank Herbert",
    genre: "Science Fiction",
    publisher: "Ace",
    year: 1965,
    pages: 688,
    copies: 1,
    synopsis:
      "On a desert planet that holds the galaxy's most precious resource, a noble family's heir is drawn into politics, prophecy and war.",
    shelf: ["C-01", 1, "Science Fiction"],
  },
  {
    id: "b7",
    isbn: "9780547928227",
    title: "The Hobbit",
    author: "J.R.R. Tolkien",
    genre: "Fantasy",
    publisher: "Houghton Mifflin Harcourt",
    year: 1937,
    pages: 300,
    copies: 3,
    synopsis:
      "A comfort-loving hobbit is swept into a quest with thirteen dwarves to reclaim a mountain kingdom from a dragon.",
    shelf: ["C-02", 1, "Fantasy"],
  },
  {
    id: "b10",
    isbn: "9780735211292",
    title: "Atomic Habits",
    author: "James Clear",
    genre: "Self-Help",
    publisher: "Avery",
    year: 2018,
    pages: 320,
    copies: 3,
    synopsis:
      "A framework for building good habits and breaking bad ones through tiny, compounding changes to cues, cravings, responses and rewards.",
    shelf: ["E-01", 1, "Self-Help"],
  },
  {
    id: "b11",
    isbn: "9780593135204",
    title: "Project Hail Mary",
    author: "Andy Weir",
    genre: "Science Fiction",
    publisher: "Ballantine Books",
    year: 2021,
    pages: 496,
    copies: 2,
    synopsis:
      "A lone astronaut wakes with no memory aboard a ship far from Earth and must solve an interstellar problem threatening humanity's survival.",
    shelf: ["C-01", 2, "Science Fiction"],
  },
  {
    id: "b12",
    isbn: "9780525559474",
    title: "The Midnight Library",
    author: "Matt Haig",
    genre: "Fiction",
    publisher: "Viking",
    year: 2020,
    pages: 304,
    copies: 2,
    synopsis:
      "Between life and death sits a library of every life she could have lived; one woman tries them on in search of the one worth keeping.",
    shelf: ["A-03", 2, "Contemporary Fiction"],
  },
  {
    id: "b13",
    isbn: "9780307474278",
    title: "The Da Vinci Code",
    author: "Dan Brown",
    genre: "Mystery & Thriller",
    publisher: "Anchor",
    year: 2003,
    pages: 597,
    copies: 2,
    synopsis:
      "A murder in the Louvre sends a symbologist and a cryptologist racing across Europe through puzzles hidden in art and history.",
    shelf: ["B-01", 1, "Mystery & Thriller"],
  },
  {
    id: "b14",
    isbn: "9780553380163",
    title: "A Brief History of Time",
    author: "Stephen Hawking",
    genre: "Science",
    publisher: "Bantam",
    year: 1988,
    pages: 256,
    copies: 3,
    synopsis:
      "An accessible journey through black holes, the Big Bang and the nature of time, written for readers without a physics background.",
    shelf: ["F-01", 1, "Physics & Cosmology"],
  },
  {
    id: "b15",
    isbn: "9780316769488",
    title: "The Catcher in the Rye",
    author: "J.D. Salinger",
    genre: "Fiction",
    publisher: "Little, Brown and Company",
    year: 1951,
    pages: 234,
    copies: 2,
    synopsis:
      "Expelled from prep school, sixteen-year-old Holden Caulfield wanders New York for a weekend, restless, funny and quietly grieving.",
    shelf: ["A-03", 1, "Contemporary Fiction"],
  },
  {
    id: "b16",
    isbn: "9780062315007",
    title: "The Alchemist",
    author: "Paulo Coelho",
    genre: "Fiction",
    publisher: "HarperOne",
    year: 1988,
    pages: 208,
    copies: 3,
    synopsis:
      "A Spanish shepherd boy follows a recurring dream to Egypt, learning from every stranger that the journey matters as much as the treasure.",
    shelf: ["A-03", 3, "Contemporary Fiction"],
  },
  {
    id: "b17",
    isbn: "9780553418026",
    title: "The Martian",
    author: "Andy Weir",
    genre: "Science Fiction",
    publisher: "Crown",
    year: 2011,
    pages: 369,
    copies: 2,
    synopsis:
      "Stranded alone on Mars after a mission goes wrong, an astronaut must science his way through a seemingly impossible survival.",
    shelf: ["C-01", 3, "Science Fiction"],
  },
  {
    id: "b18",
    isbn: "9780399590504",
    title: "Educated",
    author: "Tara Westover",
    genre: "Biography",
    publisher: "Random House",
    year: 2018,
    pages: 352,
    copies: 2,
    synopsis:
      "A memoir of growing up in a survivalist family in rural Idaho and the hard-won path from no schooling to a doctorate.",
    shelf: ["B-03", 1, "Biography"],
  },
];
