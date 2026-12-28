# decisions.md

Every new decision is added here with its date and reason.

## Already made (found in the project, original dates unknown)
- Database is MongoDB with Mongoose, replacing an earlier Postgres version. Reason given in the README: requested by the owner.
- API to be hosted on Render, with the database on MongoDB Atlas.
- Every record belongs to one school, and each query is filtered by that school.
- School creation uses a transaction, so MongoDB must run as a replica set.

- Plain JavaScript, with no TypeScript.

## 2026-12-27: approved by Frankiecode with the phase plan
- Build for Nigerian nursery, primary and secondary schools. Reason: matches the class levels and example schools.
- Convert to ES modules, Joi and the api/, web/, docs/ layout in phase 0. Reason: cheap now, expensive later.
- Anything outside someone's scope answers 404, not 403. Reason: a 403 confirms that the record exists.
- Phase order as in requirements.md. Online payments, uploads and the public website wait until after launch.
- Free plans with test data only. Paid hosting is approved separately before the first real school.
- Code goes in a new private GitHub repository. Zip files until GitHub is connected.
- Start without the product spec and architecture plan, and check them before phase 3.

## 2026-12-27: made while building phase 0 (tell me if you disagree)
- Express 4 to 5. Reason: current version, handles errors without an extra package, and reads addresses more safely.
- Sign-ins last 60 minutes instead of 8 hours. Reason: your rules ask for short ones. Replaced in phase 1.
- Five wrong passwords lock an account for 15 minutes. Reason: same as the Casmiah portal.
- Failed sign-ins are limited to 30 per address in 15 minutes, and successful ones do not count. Reason: a whole school often shares one address.
- Audit entries store a code for the caller's address, not the address. Reason: it still links events without keeping personal data.
- A student who changes class keeps their old register. The new class teacher cannot change or read it.
- Demo accounts stop working when demo mode is off, and demo data cannot be added to a database that holds a real school.

## 2026-12-27: made while building phase 1 (tell me if you disagree)
- Tokens last 15 minutes and renew for up to 12 hours. Reason: a lost phone is safe quickly, and nobody types a password twice in one school day.
- Admins reset passwords with a temporary one, shown once. Reason: it works today without an email provider, as in the Casmiah portal.
- A school admin cannot reset or suspend another school admin. Only the platform admin can. Reason: it stops one admin taking over another's account.
- When the platform resets a school admin's password, the school gets an alert. Reason: an unexpected reset should be noticed.
- The platform admin sees audit entries as ids, without names. Reason: collect and show the minimum.
- Routine token renewals are not written to the audit trail. Reason: they would bury the entries that matter.

## 2026-12-27: said by Frankiecode
- Web and API live in one project, side by side in `web/` and `api/`. They are still deployed separately.

## 2026-12-27: made while building phase 2 (tell me if you disagree)
- Class lists and unsent registers are kept on the phone. Reason: attendance must work without a connection. Class lists go at sign-out.
- The sign-in key is kept in the browser's storage, not a cookie. Reason: the web app and API are on different sites, and browsers block such cookies. A strict content policy and an alarm for copied keys protect it.
- When two registers clash, the person who saved last sees both and chooses. Reason: no attendance should disappear silently.
- A student's name never appears in the page title or address. Reason: both stay in the browser's history.
- No logo yet. The app shows the name in plain text until you send the YSS logo files.

## 2026-12-27: made while building phase 3 (tell me if you disagree)
- Every school year has exactly three terms. Reason: that is how Nigerian schools run.
- A year can start only after the last day of the one before. Reason: it closes the old registers, so it should not happen by accident.
- Suspended students move up with their class. Reason: they are still in the school.
- Class teachers stay with the class, not the students, when a year starts. Change them under Classes.
- Built without the product spec and architecture plan, which have not been sent yet.
- When a year closes, its saved registers cannot be changed by anyone. A missing one can still be added, by a school admin or by the teacher who took that class's registers that year. Reason: a phone may have been offline when the year closed.

## 2026-12-27: made while building phase 4 (tell me if you disagree)
- Each school sets its own score parts and grades. Reason: schools mark differently, and Casmiah's way can be one school's settings.
- New schools start with 20 + 20 + 60 and the WAEC grades. Reason: a common pattern in Nigeria, and easy to change.
- Marking cannot change once a term has scores. Reason: one report card must not mix two ways of marking. Old results keep the marking they were made with.
- Only an average of finished subjects is shown. A subject with a missing part has no total or grade.
- Only the current year's results can be changed. Older report cards can be read by school admins only.

## 2026-12-27: said by Frankiecode
- Use the logo for the software, with a simpler book and cap.

## 2026-12-27: made while building phase 5 (tell me if you disagree)
- Only a school admin links parents to children, one at a time. Reason: a wrong link shows one family's child to another. Import for many comes in phase 7.
- Parents see only final report cards, and never teachers' register notes. Reason: drafts can change, and notes are for staff.
- One account has one role. Staff who are parents need a second account with another email. Reason: it keeps each person's access easy to see.
- Consent is asked for once and does not block a parent who has not answered. Reason: the legal wording is still a draft.
- Announcements are written by school admins only. They are taken down, not deleted, and nothing is sent by SMS or email yet.
- A parent with no child left at the school no longer sees announcements.

## 2026-12-27: made while building phase 6 (tell me if you disagree)
- Money is kept in whole kobo. Reason: no amount is ever lost to rounding.
- One invoice for each student and term. An unpaid one from an earlier term stays separate. Reason: it is always clear which term a debt is for.
- Payments and invoices are cancelled with a reason, never changed or deleted. What an invoice or a class's fees said before is kept. Reason: it protects the school from fraud.
- Parents also see cancelled invoices and payments, and earlier versions of an invoice, without staff names. Reason: they are the best check that nothing is hidden.
- Only school admins handle fees. Reason: the plan has four roles. A bursar role can be added if you need it.
- A payment cannot be more than what is left, or dated more than a year ago.
- An accountant should check the invoices and receipts before real use. They are a draft.

## 2026-12-27: made while building phase 7 (tell me if you disagree)
- You asked for desktop screens. On a computer the menu stands at the side, and each role has its own first page. Phones keep their own layout.
- One command shows the whole app with invented data and a temporary database. Reason: you can see it without setting up Atlas.
- Spreadsheets are read as CSV, up to 500 rows at a time. Reason: Excel and Google Sheets both save it, and it needs no extra package.
- A file is saved completely or not at all. Every problem is shown with its line first.
- Dates like 5/1/2016 are read as 5 January. Reason: that is how Nigeria writes them.
- New teachers and parents get a temporary password each, in a file the admin downloads once. Reason: there is no email provider yet.
- Taking out every student or parent, or 100 rows in a day, raises a security alert.

## 2026-12-27: made while building phase 8 (tell me if you disagree)
- Backups are one file, locked with a password, made by our own command. Reason: it needs no extra program on Windows and no paid service. It works beside Atlas's own backups and does not replace them.
- A backup only goes into an empty database. Reason: nobody can write over live records by mistake.
- Signed-in sessions are left out of backups. Reason: bringing them back could sign in someone who had signed out.
- A newer version of the web app opens at the next link, not at once. Reason: a sudden reload could lose what someone is doing.
- Two-step sign-in is left for after launch, as in the approved plan. The security review advises it for the platform admin.

## 2026-12-27: the page for visitors
- You asked for a landing page that opens with the logo turning for five seconds and a welcome, and for the product to be free for now. The wider public website stays planned for after launch.
- The opening plays once for each visit and can be skipped (my choice). Reason: people who come back should not have to wait.
- The pictures are real screens of the app with an invented school. No schools, numbers or praise are made up. Reason: visitors should be able to trust the page.
- Headings on this page use Montserrat, the typeface of the letters in the logo. It is free to use, and its licence is in `web/public/welcome/`.

## 2026-12-27: how schools join, and new demo names
- You asked for schools to sign up and set themselves up. They send a form, you let them in under Requests, and they are shown five first steps. Your approval in between was our proposal. Reason: otherwise anyone could open a school in another school's name.
- No email is sent, because no provider is chosen. The school sees its answer on the same page, or with its code on another device. It chooses its own password at the start, so none has to be passed on.
- A request is removed 30 days after the answer, or after 90 days without one (my choice). The contact's name and phone number stay with a school that joined. Reason: you need to be able to call it.
- You asked for two WhatsApp support buttons without the numbers showing. The numbers are a setting on the API, and are not in the code, the page or its links. WhatsApp itself shows the number once a chat opens.
- Demo names from you: Mbawuar Sec. Sch., admin Muemue Vitalis, student Fadoon Ahile (a made-up name). The demo classes are now JSS and SS, because it is a secondary school.
- You asked for the turning logo while pages load and after signing in. It only shows when a page takes longer than a quarter of a second (my choice). Reason: a flash on every click would feel slower.

## 2026-12-27: roles for the platform team
- You asked for the super admin to create other admins with different roles. The first platform admin is the super admin.
- The roles are our suggestion: super admin (everything), schools admin (requests, schools and their admins) and support (only looks). Reason: each person should reach only what their work needs.
- Nobody can change, suspend or reset their own account here. Reason: the platform can never be left without a super admin.
- Only a super admin sees the security alerts, the audit log and the team. Every change to the team raises an alert. Reason: a stolen super admin account should be noticed.
- You asked for YSS to be a professional short name of the product. The page for visitors introduces it as "YourSmartSchool, or YSS for short". Afterwards YSS is used where space is small. Formal texts, such as the consent wording, keep the full name (our reading).

## 2026-12-28: logos, two-step sign-in, email and the password eye
- You asked for school logos, forgotten password and alerts by email, two-step sign-in starting with the super admin, and an eye on password fields. The other later features follow after these.
- You have no domain and no email service yet. Email is built and stays off until its settings are filled in. We suggest Brevo, because it works without a domain for now (DEPLOY.md, step 8). Opening the account is yours to do.
- Two-step sign-in is offered to the platform team and school admins, and is each person's choice (my choice). Super admins see a reminder until it is on. Teachers and parents do not have it, because many share a phone. Tell me if it should be compulsory for the platform team.
- A new password, also by email, never turns two-step sign-in off. Reason: someone who gets into a mailbox should still not get into the account.
- Logos are made small on the person's device. The API reads only the dots and writes a new picture from them, kept in the database. Reason: a file can hide other things, and this leaves no place for them. It stands in for the virus scan in your rules, for logos only. Other uploads will need a real scan and separate storage.
- A school can also save its address, phone and motto. Until there is a logo, its first letters stand on its papers.
- New package: `qrcode-generator` 2.0.4 (MIT licence, no other packages under it), to draw the code that the phone's app scans.
- You asked for a faint line at the foot saying that YSS is a product of Frankiecode Solutions. It is on every page of the app and never on printed papers (our reading). Reason: papers belong to the school.
