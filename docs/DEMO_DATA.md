# What is real and what is generated

This system is a working library, but the demo database is filled with made-up records so the screens have
something to show. Use this page to answer "is that real?" at the presentation.

## Real (taken from the college or its public rules)
- **The college**: Mallabhum Institute of Technology, Bishnupur (college code 158), affiliated to MAKAUT, West Bengal.
- **Library staff names and e-mail addresses**: Ms. Archana Dey (librarian) and Ms. Puja Barik (library assistant).
- **Roll and registration number format**: follows the MAKAUT pattern (college code, department code, year, serial).
  The number *formats* are real; the individual numbers belong to no one.
- **Departments and semesters**: CSE, ECE, EE, ME, CE, semesters 1 to 8, with the intake year working out the current semester.
- **Opening hours**: Monday to Saturday, 10:00 to 17:00, closed Sundays.
- **Holidays**: West Bengal public holidays (Puja, Eid, Republic Day and so on). The dates are approximate for past years.
- **Library rules**: borrowing limits by member type, loan periods, renewals, holds and a fine of Rs 2 per day.
- **The reading room**: 150 seats.

## Generated (invented for the demo)
- **Every student and faculty member**: about 1,050 current students plus students who have already left, with invented names, phone numbers
  and e-mail addresses ending in `.demo`. No real student is in the database.
- **Books**: 3,636 titles. Titles, authors and publishers are generated to look like the textbooks an engineering
  college stocks. Because they are invented, most have no ISBN and no cover; a generated cover is drawn instead.
  A real deployment would load the library's own catalogue instead.
- **Three years of borrowing history**: simulated day by day with the same issue, return and fine rules the live
  system uses. Busy and quiet seasons follow the academic year (exam weeks, summer break, holidays).
- **The top-up**: each time the server starts (or when "Bring demo data up to today" is pressed), the days since the
  last record are simulated the same way, so the library never looks abandoned.
- **Reading-room visits, reviews, wishlists, waiting-list requests and notifications**: simulated.
- **E-mails**: in demo mode nothing is sent. Messages that would go out are kept in the outbox so you can show them.
- **Profile pictures**: illustrated avatars chosen by gender, generated from the person's name.

## Handled the same way as real data
Everything the demo does after it is running (issuing a book, taking a fine, answering a request) goes through the
real rules and is stored in the database exactly as it would be in use. The analytics are calculated from those
records; none of the chart numbers are typed in.

## Before using it for real
1. Keep the demo for the presentation; for real use, start from a fresh database (see SETUP.md).
2. Load the real student list (Members > Import CSV) and the catalogue.
3. Change both staff passwords.
4. Configure an e-mail service so notifications are actually delivered.
