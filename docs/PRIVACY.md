# Privacy brief: DRAFT for a qualified person

**This is not legal advice. A qualified Nigerian data protection professional must review it before any real student is added.**

## What the system holds today

| About | Details | Why |
| --- | --- | --- |
| Students | Name, admission number, date of birth, gender, class, status | To run the register |
| Guardians | Name and phone number on the student's record | To contact the family |
| Class history | Which class a student was in each school year | To understand old registers and results |
| Results | Scores, grades, and remarks by the class teacher and the head | Report cards |
| Attendance | Present, absent, late or excused, with an optional note | Daily register |
| Parent accounts | Name, email, scrambled password, last sign-in, and which students they are linked to | To show parents their own children |
| Consent | Given or withdrawn, when, by whom, online or on paper, and which wording | To prove what was agreed |
| Fees | What each student was billed, discounts, payments with amount, day and method, and who recorded them. Never card or account numbers | To collect school fees |
| Announcements | What the school wrote, and for whom | To keep families and staff informed |
| Schools asking to join | School name, and the person's name, email, phone number, scrambled password, and a code for the internet address. Removed 30 days after the answer, or after 90 days without one | To check the school and call back |
| School contact | Name and phone number of the person who asked, once the school is let in | To reach the school |
| Platform team | Name, email, role, scrambled password, time of last sign-in. All of them, also support, see the contact details of schools and of people asking to join | To run the platform |
| Staff | Name, email, scrambled password, time of last sign-in | To sign in |
| Two-step sign-in | For those who turn it on: the app's key, scrambled, and backup codes as fingerprints only | To keep their account safe |
| Links for a new password | Which account, and a fingerprint of the link. Removed soon after its hour is over | To let the person choose a new password |
| School details | Logo, address, phone and motto. The school's own, not a person's | To stand on its papers |
| Sessions | Which account, start and end times. Removed when they run out | To stay signed in safely |
| Audit trail | Ids, field names, counts, a code for the caller's address | To show who changed what |

`constraints.md` lists what is never collected. The API refuses fields it does not know, and a test checks this for the main items. Free-text attendance notes could still be misused, so schools must tell staff not to write health details there.

## What is kept on a phone or computer

| What | Why | Removed |
| --- | --- | --- |
| Class lists with student names and admission numbers, for classes opened in Attendance | To take a register without a connection | At sign-out, or when the app is next opened after the session ends (12 hours at most) |
| Registers not yet sent: ids, marks and notes, without names | So that no attendance is lost | When sent, or at sign-out after a warning |
| The person's name, email, school and a sign-in key | To stay signed in | At sign-out |
| The school's logo, address, phone and motto | To show them without waiting | At sign-out |
| A code for a school's request to join | To show the answer | When the person signs in to that school, starts again, or clears the browser |
| Files a school admin downloads: lists of students, parents, staff, results or fees, and temporary passwords | The admin asked for them | Only when the admin deletes them. The app says so |

The person looking after the platform may also keep **backup files**. They hold everything above except sessions and links for a new password, may keep a request to join for longer than its 30 or 90 days, are locked with a password, and must be kept off shared computers.

Files on phones and computers are not scrambled beyond the phone's own protection, so staff phones should have a screen lock.

If email is turned on, the email provider receives the email address of the person, the school's name in an email about a forgotten password, and the text. Emails never hold anything about a student. The provider is another company, so a qualified person should check its terms and where it keeps data.

A logo is written again from its dots alone, so a photo's hidden details, such as where it was taken, are not kept.

The support buttons open WhatsApp, which is run by another company and handles the chat under its own terms.

## Points to settle

The notice under the "Add your school" form (`web/public/js/views/join.js`) is also a **draft** to check, with the 30 and 90 days, and keeping the contact of a school that joined.

From a [summary of the Nigeria Data Protection Act 2023](https://fpf.org/blog/nigerias-new-data-protection-act-explained/), which should be checked against the Act and current guidance:

1. Under-18s count as children, and parental consent is generally needed. Consent can now be recorded, online by a linked parent or from a signed form. Please check:
   - The wording, which is a **draft** (`consentText` in `web/public/js/views/family.js`).
   - Whether consent is the right legal basis for school records at all, or only for some uses.
   - Who may consent when parents disagree. Today the newest decision counts, and all are kept.
   - What must happen after a withdrawal. Today it is recorded and shown, and nothing is removed.
   - Whether parents must be asked again when the wording changes. Today they are not.
2. Is each school the controller and YourSmartSchool the processor? What agreement is needed with each school?
3. Does YourSmartSchool have to register with the Commission?
4. Data would be stored outside Nigeria (Render in Frankfurt, and the chosen Atlas region). What is needed for that transfer?
5. Breaches must be reported to the Commission within 72 hours. Who does this?
6. How long are records kept after a student leaves, and how are they deleted? There is no deletion feature yet, and older backup files would still hold the records.
