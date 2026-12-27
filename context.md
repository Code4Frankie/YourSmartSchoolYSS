# context.md (DRAFT v0.2, please correct)

Lines marked [CONFIRM] are my reading of the code, the README and the earlier chat history you shared. Lines marked [FILL IN] are not in the project, so I have left them blank.

## Who I am
- [FILL IN] Your name or company, and your role.
- [FILL IN] Who runs the product day to day once schools are using it.

## Product
- YourSmartSchool (YSS): one system that many schools share, with each school's data kept separate. [CONFIRM]
- Domain used in the code: yoursmartschool.com, with one subdomain per school (for example lafia.yoursmartschool.com). [CONFIRM you own it]

## First school
- Casmiah Academy. Its live PHP/MySQL site and portals are the reference for features and look, and it is due to move into YSS as school number one. [CONFIRM]
- The Casmiah site itself is separate work and is paused.

## Users
- Platform team: super admin (everything), schools admin (lets schools in and looks after them), support (only looks).
- School admin: manages students, classes and teachers in one school.
- Teacher: takes attendance for the class they are the class teacher of.
- Parent: sees their own children's attendance and final report cards, reads announcements, and gives or withdraws consent.
- [FILL IN] Will students sign in themselves?

## The problem
- [FILL IN] What schools do today, and what goes wrong.

## Links and samples
- [FILL IN] The product spec. The README refers to its "acceptance scenario #10".
- [FILL IN] The Phase 1 audit and architecture plan. It still says Postgres, so it is out of date on the database.
- The YSS logo, in a simpler drawing, is in `web/public/icons/` since v1.5.
- [FILL IN] Casmiah's database/schema.sql. It would make the results, fees and data-move work more accurate.
- [FILL IN] A sample report card, class register and fee schedule from a real school, with the names removed.
