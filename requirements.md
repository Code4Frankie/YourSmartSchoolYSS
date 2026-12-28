# requirements.md (DRAFT v0.2, please reorder or cut)

The phase order is the one approved on 2026-12-27. Items marked (Casmiah) copy something the live Casmiah portal already does.

## Already working (tested against real MongoDB)
- Platform admin creates a school and its first admin.
- Sign-in, and separation between schools.
- Students: create, list, search, update.
- Classes, teacher accounts, class teacher assignment.
- Daily attendance.
- Sessions, password change, admin password reset, suspending accounts and schools (v1.1).
- Audit log and alerts (v1.1), with screens (v1.2).
- Web app for platform admins, school admins and teachers, with attendance that works offline (v1.2).
- School years with three terms, class sections, and moving students up at the end of a year (v1.3).
- Subjects, scores, report cards, and locking of results by an admin (v1.4).
- Parent accounts linked to their children, announcements, and consent records (v1.5).
- Fees, invoices, recorded payments and receipts (v1.6). No online payment.
- Lists of students, teachers and parents from a spreadsheet (CSV), and lists taken out (v1.7).
- Screens made for a computer, for every role (v1.7).
- Backup and restore, speed and accessibility checks, and a launch checklist (v1.8).
- A page for visitors, with the logo turning as a welcome (v1.9).
- Schools ask to join, the platform admin lets them in, and the new school is shown its first steps (v1.10).
- WhatsApp support buttons, without showing the numbers (v1.10).
- The logo turns while a page loads and after signing in (v1.10).
- A platform team with three roles, managed by the super admin (v1.11).
- A school's logo, address, phone and motto on its papers (v1.12).
- Two-step sign-in for the platform team and school admins (v1.12).
- Forgotten password, security alerts and new requests by email, once a provider is set up (v1.12).
- An eye that shows or hides a password (v1.12).

## Proposed order
0. Foundations and repair: done in v1.0
1. Accounts and security: done in v1.1, and password reset by email in v1.12
2. School web portal for what exists today, including the audit log (Casmiah) and alerts screens
3. Academic years, terms and sections
4. Grades and report cards, with admin locking of results per class, subject, term and session (Casmiah)
5. Parents and guardians: link and unlink parents to existing students, switch between children, announcements (Casmiah)
6. Fees: invoices and recorded payments (Casmiah). No online payment
7. CSV import and export
8. Hardening: done in v1.8. Launch waits for `docs/LAUNCH.md`

## Out of scope for launch [CONFIRM]
- Online payments
- Photo and document uploads, other than the school logo (v1.12)
- Public website CMS
- Custom roles beyond the four that exist
- Native mobile apps
- Parent and teacher messaging, timetable, library, transport

## Next, as you asked on 2026-12-28
Online fee payment, photo and document uploads, timetable, messaging, and moving Casmiah in. Online payment and Casmiah each start with your word, because of real money and real children's records.

## To decide later
- Moving Casmiah's data in as school number one. This touches real children's data, so it needs your approval and a privacy review first.
- Secure file uploads, and an access-control training lab. Both came up in the earlier chat but are not in the approved plan.
