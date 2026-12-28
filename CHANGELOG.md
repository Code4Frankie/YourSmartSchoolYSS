# Changelog

## v1.12.1 (2026-12-28): Who makes YSS

### Added
- A small line at the foot of every page: "YSS is a product of Frankiecode Solutions", with a link to www.frankiecode.org.ng. It is never printed, so it does not stand on a school's report cards, invoices or receipts.

### Checked
- 984 API tests and 68 browser tests pass, including the accessibility check of every screen.

## v1.12 (2026-12-28): Logos, safer sign-in and email

### Added
- **School details**: a school admin adds a logo, address, phone and motto. They stand on report cards, invoices and receipts, and the logo in the header. Until there is a logo, the school's first letters stand there.
- **Two-step sign-in** for the platform team and school admins, under Your account: a code from an authenticator app after the password, with eight backup codes. An admin above them can turn it off for someone who lost their phone, which raises an alert.
- **Forgotten password by email**, and emails about security alerts and schools that ask to join. All of it stays off until `EMAIL_PROVIDER`, `EMAIL_API_KEY` and `EMAIL_FROM` are set (DEPLOY.md, step 8).
- An eye on every password field, to show or hide what was typed.

### Changed
- The sign-in page contacts the API as soon as it opens, so a server that was asleep starts waking up earlier.

### Known
- No email has been sent through a real provider yet, because there is no account to test with. The tests use a stand-in.
- Two-step sign-in is not compulsory for anyone.

### Checked
- Independent security review: nothing serious. It found five points, two of medium weight, such as a new password giving extra tries at the second step. All were fixed, and a recheck confirmed them. The recheck found one more small one, which is fixed and tested; the reviewer has not looked at that again.
- 984 API tests on real MongoDB 8.0 and 66 browser tests in Chrome pass, including an accessibility check of the new screens on a phone and a computer.

## v1.11 (2026-12-27): A team with roles

### Added
- **Team**, for the super admin: add people, change their role, reset a password, suspend.
- Three roles. Super admin: everything. Schools admin: requests, schools and their admins. Support: sees schools and requests, and changes nothing.
- A security alert for every change to the team.

### Changed
- YSS is now the short name of YourSmartSchool: under the app icon, in the browser tab, in the menu and on the page for visitors. Receipts, report cards and the consent wording are as they were.
- The demo student was renamed, also in the pictures on the page for visitors. A demo school you already have gets the new name when you run `seed-demo` again.
- The platform admin is now called the super admin. Existing accounts keep working and need no change.
- The audit log shows who a change to an account was about. The platform's own log names only its team. People at schools stay without names there.

### Checked
- Independent security review: nothing serious. No smaller role could gain rights, and a super admin always remained. The points it found were fixed.
- 886 API tests on real MongoDB 8.0 and 57 browser tests in Chrome pass, including an accessibility check of the new page on a phone and a computer. Three browser tests failed at first because of their own timing. They were corrected and then passed three times each; the app was not changed for it.

## v1.10 (2026-12-27): Schools can join

### Added
- "Add your school" on the page for visitors. The school sends a form and gets a code. The answer appears on the same page.
- **Requests** for the platform admin: let a school in with a short name, or turn it down.
- Five first steps on the home page of a new school's admin, ticked off as they are done.
- Two WhatsApp support buttons at the end of the form. They need the new setting `SUPPORT_WHATSAPP` (DEPLOY.md, step 7). The numbers are not on the page or in its links.
- The logo turns while a page loads, and after signing in.

### Changed
- Demo: Mbawuar Sec. Sch., admin Muemue Vitalis, and JSS and SS classes. A demo school you already have gets the new names when you run `seed-demo` again.
- The pictures on the page for visitors show the new names.

### Known
- A school's contact name and phone number cannot be changed in the app yet.
- Nobody is told by email. Look at **Requests** yourself.
- The notice under the form is a draft for a qualified person.

### Checked
- Independent security review: no way into another school's records, and nothing serious. The points it found were fixed, except one listed under Known. A recheck confirmed most of the fixes and asked for three more small changes. Those were made and tested; the reviewer has not looked at them again.
- 675 API tests on real MongoDB 8.0 and 55 browser tests in Chrome pass, including an accessibility check of the new screens on a phone and a computer.
- Not checked: the WhatsApp chats themselves, because WhatsApp cannot be reached from where this was built. Press both buttons once.

## v1.9 (2026-12-27): A page for visitors

### Added
- The web address now opens on a page about YourSmartSchool: what it does, with real pictures of it, and that it is free for now.
- It starts with the logo turning for five seconds and a welcome. It plays once for each visit and can be skipped. For people whose device asks for less movement, the logo stands still.
- People who are signed in, or use the app from their home screen, never see it.

### Changed
- Signing in has its own address, `/#/sign-in`.

### Checked
- Independent security review: no security problem. It found one sentence on the page that promised too much, and three small points. All were changed and covered by a last run of the page's browser tests; the reviewer has not looked at them again.
- 626 API tests on real MongoDB 8.0 and 48 browser tests in Chrome pass, including an accessibility check of the new page at three widths.

## v1.8.1 (2026-12-27): Safer restore steps

### Changed
- DEPLOY.md: going back to a backup now stops the live app first, and suspended people are suspended again before anyone can sign in.
- DEPLOY.md and LAUNCH.md: clear the secrets after a backup, and delete rehearsal copies.

### Checked
- The security reviewer rechecked the three v1.8 changes: they hold. The restore steps above come from that recheck. No program code changed since v1.8.

### Known
- If an admin leaves the page while a password reset is still on its way, just after an update, the new password may not be shown. Reset it once more.

## v1.8 (2026-12-27): Phase 8, hardening

### Added
- Backup and restore with one command. The file is locked with a password and only goes into an empty database.
- `docs/LAUNCH.md`: what must be true before the first real school, and who decides it.
- `npm --prefix api run speed` measures the app with 5 invented schools of 1,000 students each.
- A newer version of the web app now opens at the next link. Before, people saw the old one once more after each update.

### Changed
- The results overview is about four times faster.
- A parent who sees an older consent wording gets the new one straight away. This closes the point left open in v1.5.
- DEPLOY.md now has the database, API and web app in the order you need them. If the web build stops because `API_URL` is missing, it says where to set it.

### Checked
- Every screen of every role at three widths (small phone, tablet, computer) with an automatic accessibility checker: no problems found. A person using a real screen reader has not tried it.
- A backup made and restored on test data, record for record the same.
- Independent security review of the whole app: no high or medium findings in the code, 3 low ones, all changed. The changes are covered by tests, but the reviewer has not looked at them again.
- 626 API tests on real MongoDB 8.0 and 43 browser tests in Chrome pass.
- Not run yet: the Docker image. iPhone, Firefox and files saved by real Excel have not been tried.

### Next
The approved plan is finished. What is left is in `docs/LAUNCH.md`.

## v1.7 (2026-12-27): Phase 7, import and export, and desktop screens

### Added
- Screens made for a computer, for every role: a menu at the side, wide tables, forms in two columns, and a sign-in page with the logo. Phones keep their own layout, with icons in the menu.
- The school admin's first page shows today's registers for each class, the term's fees, shortcuts and announcements. Teachers see the subjects they mark. Parents see each child's attendance and newest report card. The platform admin sees how many schools are active, on trial or suspended.
- `npm --prefix api run demo` shows the whole app with invented data. It needs no settings and no database account.
- Students, teachers and parents can be brought in from a spreadsheet (CSV). Everything is checked and shown first, and saved together or not at all.
- Lists of students, parents, teachers, results, attendance, invoices and payments can be taken out. Each is in the audit log, and taking out a lot raises an alert.

### Checked
- Independent security review and a recheck: 4 medium and 9 low findings, all changed. The recheck's own findings were fixed afterwards and covered by tests where possible.
- 623 API tests on real MongoDB 8.0 and 37 browser tests in Chrome pass.
- Not run yet: the Docker image, GitHub Actions, Render and Vercel. iPhone, Firefox and files saved by real Excel have not been tried.

### Next: phase 8, hardening and launch
Accessibility and speed checks with real numbers, a backup and restore drill, and the launch checklist.

## v1.6 (2026-12-27): Phase 6, fees

### Added
- Fees for each class and term, and invoices for a whole class at once. A discount or an extra can be added to one invoice.
- Recorded payments: cash, bank transfer, POS or cheque, each with a numbered receipt to print. Nothing is paid online.
- Totals for the term (billed, received, still owed) and a list of who still owes.
- Mistakes are cancelled with a reason and stay on record. Earlier versions of fees and invoices are kept.
- Parents see their children's invoices, payments and receipts.
- After adding a school, the platform admin goes straight to its page.
- On a computer, the menu now wraps to a second line and no longer runs off the screen.

### Checked
- Independent security review: 3 medium and 4 low findings, all fixed. Sums stayed right when many payments and changes were sent at the same moment.
- 583 API tests on real MongoDB 8.0 and 32 browser tests in Chrome pass.
- Not run yet: the Docker image, GitHub Actions, Render and Vercel. iPhone and Firefox have not been tried.

### Before real use
- An accountant should check the invoices, receipts and process. They are a draft.

### Next: phase 7, import and export
Bring in students, parents and staff from a spreadsheet (CSV), and take lists out.

## v1.5 (2026-12-27): Phase 5, parents

### Added
- Parent accounts. A school admin links a parent on the student's page. If the email is already used, they see whose account it is before linking. Unlinking works straight away.
- A parents' area: attendance this term, final report cards to read or print, and a list to switch between children.
- Announcements for everyone, teachers, all parents, or the parents of one class. A school admin can take one down.
- Consent records: parents agree or withdraw online, and admins record signed forms. Every decision is kept. The wording is a draft for a qualified person.
- The new, simpler YSS logo on the sign-in page, in the header, and as the phone icon.

### Checked
- Independent security review: 1 medium and 4 low findings, all fixed. No way was found to see another family's child or another school's data.
- 519 API tests on real MongoDB 8.0 and 29 browser tests in Chrome pass.
- Not run yet: the Docker image, GitHub Actions, Render and Vercel. iPhone and Firefox have not been tried.

### Known, to fix in phase 8
- When the consent wording changes one day, a parent with the app open may have to reopen it twice before the new wording shows. Nothing wrong is recorded meanwhile.

### Not included
- Messages by SMS or email. They need a provider, which is your choice to make.

### Next: phase 6, fees
Invoices and recorded payments. No online payment.

## v1.4 (2026-12-27): Phase 4, grades and report cards

### Added
- Subjects, chosen for each class, with the teacher who enters the scores.
- Each school sets how a score is made up and its grade boundaries. New schools start with two tests of 20, an exam of 60, and the WAEC grades A1 to F9.
- Scores for each class, subject and term. Half marks are allowed, and an empty score is not a zero. If two people change the same scores, the second is told and nothing is overwritten.
- Report cards with totals, grades, average, position (optional), attendance, and remarks from the class teacher and the head. They print one to a page and say Draft until every subject is locked.
- Locking by a school admin, for one subject or a whole class. Once every subject is locked, the cards are kept exactly as they are, even if a student moves, leaves or a new year starts. Only an admin can unlock them.

### Checked
- Independent security review, with two rounds of rechecks: 1 high, 6 medium and 10 low findings, all fixed. The high one was that locked report cards could change when a student moved class. No way was found to reach another school's data.
- 448 API tests on real MongoDB 8.0 and 27 browser tests in Chrome pass.
- Not run yet: the Docker image, GitHub Actions, Render and Vercel. iPhone and Firefox have not been tried.

### Not included
- A yearly average across the three terms, and grades for behaviour. Tell me if your schools need them.
- Parents seeing results. That is phase 5.

### Next: phase 5, parents
Parent accounts linked to their children, switching between children, results and attendance for parents, announcements, consent records.

## v1.3 (2026-12-27): Phase 3, academic years, terms and sections

### Added
- School years, such as 2026/2027, each with three terms. One year is current at a time.
- Sections: JSS 2A and JSS 2B, or Primary 4 Gold. Classes can be renamed.
- Starting a new year moves every class at once: to the next class, staying, or leaving the school. The app suggests the next class when it is clear, and students who repeat can be ticked.
- Each student's page shows their class in every year.

### Changed
- Once a school year has started, registers can be taken only on days in term. Schools without a year work as before.
- Registers from before the current year can be read by school admins, not changed. A phone that was offline when the year closed can still send a register that is missing. Teachers can no longer open them, because the class held different children then.

### Checked
- Independent security review: no high, 3 medium and 3 low findings, all fixed and checked again by the reviewer. No way was found to read or move another school's data.
- 360 API tests on real MongoDB 8.0 and 24 browser tests in Chrome pass.
- Not run yet: the Docker image, GitHub Actions, Render and Vercel. iPhone and Firefox have not been tried.

### Not included
- Undoing the start of a year. Mistakes are corrected student by student.

### Next: phase 4, grades and report cards
Subjects, scores, report cards, and locking of results by an admin.

## v1.2 (2026-12-27): Phase 2, school web portal

### Added
- Web app in `web/`, made for phones first: sign-in, first password change, sign-out on one or all devices.
- School admin: dashboard, students, classes and class teachers, teachers (add, reset password, suspend), attendance, audit log, security alerts.
- Teacher: registers for their own classes, with or without a connection. Unsent registers are kept on the phone and go by themselves later.
- Platform admin: add schools, open and close them, manage their admins, audit log, alerts.
- If two people save different registers for the same class and day, the app shows both and asks. Nothing is replaced unseen.
- API: a class's student list, one school's details, and temporary passwords made by the server for new teachers and school admins.
- Browser tests in `e2e/`, run on a phone-sized and a computer-sized screen, with accessibility checks on each screen.

### Changed
- Renewing a sign-in now takes `{ renewalToken, nextSecret }`, so a lost answer on a poor connection no longer signs anyone out. Everyone must sign in again after this update.
- Changing `JWT_SECRET` now ends every session.
- The first `npm test` downloads MongoDB before any test starts, so a slow connection no longer fails the tests.

### Checked
- Independent security review of phase 2, and a recheck of phase 1: 1 high, 3 medium and 7 low findings, all fixed and checked again by the reviewer except the last, a small one fixed afterwards. The high one was a way to use a stolen sign-in without setting off the alarm. No way was found to reach another school's data.
- 317 API tests on real MongoDB 8.0 and 20 browser tests in Chrome pass.
- Not run yet: the Docker image, GitHub Actions, Render and Vercel. iPhone and Firefox have not been tried.

### Not included
- Password reset by email, which needs an email provider.
- The parents' area (phase 5). A parent who signs in sees a short note.

### Next: phase 3, academic years, terms and sections

## v1.1 (2026-12-27): Phase 1, accounts and security

### Added
- Sessions: tokens last 15 minutes and renew quietly for up to 12 hours. Signing out works at once, on one device or all of them. If a copied renewal token is used, the session ends for everyone holding it.
- Password change, which ends every earlier session and starts a new one.
- Password reset by an admin: school admins for teachers and parents, the platform admin for school admins. It gives a temporary password, shown once.
- Anyone whose password was chosen by someone else must change it before doing anything else.
- Suspend and reactivate accounts and schools. Both sign people out.
- Platform admin can list and search schools and see their admins.
- Audit log for each school (with names) and for the platform (ids only).
- Alerts: ten failed sign-ins from one address, three locked accounts in one school, a locked admin, a copied session, or a school admin password reset by the platform.

### Changed
- Sign-in also returns `renewalToken` and `sessionEndsAt`. Everyone must sign in again after this update.
- `TRUST_PROXY_HOPS` must be set in production. `render.yaml` already does.
- `JWT_MINUTES` now means one token's life (15 by default, 60 at most). `SESSION_HOURS` sets how long someone stays signed in.

### Checked
- Independent security review: 1 high, 2 medium and 5 low findings, all fixed. It found no way to reach another school's data.
- 300 tests pass on real MongoDB 8.0.

### Not included
- Resetting a forgotten password by email. It needs an email provider, which is a decision for you.
- Alerts for bulk exports, role changes and one-time codes. Those features do not exist yet.

### Next: phase 2, school web portal
Sign-in, dashboard, students, classes, teachers and attendance on a phone, with attendance that works offline.

## v1.0 (2026-12-27): Phase 0, foundations and repair

### Changed
- Converted the API to ES modules, Joi and the `api/`, `web/`, `docs/` layout. Upgraded Express 4 to 5 and Mongoose, which clears all known advisories in live packages.
- Errors now have one shape: `{ errorCode, message }`.
- Anything outside someone's scope now answers 404, the same as a missing record. It was 403.
- Responses use `id` instead of `_id`, and leave out `schoolId`.
- Unknown fields are refused instead of ignored.
- Sign-ins last 60 minutes instead of 8 hours.
- The dashboard is for school admins only, and shows active students, teachers and classes.

### Fixed
- The platform admin no longer has a published default password.
- Suspending an account or school takes effect at once.
- Sign-in gives one answer for every failure, locks after five wrong passwords and is rate limited.
- Student names no longer reach the logs through search addresses.
- A limit of 0 no longer returns every student, and crafted filters are refused.
- Only listed web addresses may call the API from a browser.
- School creation no longer returns raw database errors.
- A new class teacher can no longer overwrite, or read the note on, attendance taken by a student's old class.
- Dates that do not exist, or are in the future, are refused.

### Added
- Audit trail, saved together with each change.
- Settings check at start-up, health checks, migrations, demo mode, structured logs.
- Independent security review: no critical or high findings. All 4 medium and 7 low findings fixed.
- 177 tests, run against real MongoDB 8.0, covering every route as every role, privacy, sign-in, rate limits, seeds and settings.
- CI, Docker, `render.yaml`, API description, runbook, privacy draft.

