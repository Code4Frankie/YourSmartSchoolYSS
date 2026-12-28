# Running YourSmartSchool

For the person looking after the system. No programming needed except where a command is shown.

## Is it working?

- `/health` answers `ok`: the API is running. `demoMode` must be `false` on any server with real people in it.
- `/health/ready` answers `ok`: it can also reach the database.

| What you see | What it usually means | What to do |
| --- | --- | --- |
| First request takes a minute | A free server was asleep | Normal on the free plan |
| `/health` fails | The API did not start | Render > Logs. It names the setting to fix |
| `/health/ready` says `unavailable` | The database cannot be reached | Check Atlas is not paused and allows Render's addresses |
| Someone cannot sign in | Wrong details, five wrong tries, or a suspended account or school | Check the school's short name and the email. An admin can reset the password, which also unlocks the account |
| "Too many tries" for a whole school | Many failed sign-ins from one shared address | Wait 15 minutes. If it repeats, look at the failed sign-ins below |

The sign-in message is the same for every failure on purpose. It stops strangers finding out who has an account.

## Finding out what happened

Every answer carries an `X-Request-Id`. Search for that id in Render's logs. The same id is on the audit entry.

Open **Audit log** in the web app. School admins see their own school, with names. The super admin sees every school, but only the platform team is named. Filter by what happened and by date. To see every change to one student, use the API: `GET /api/v1/school/audit?entityId=` and the student's id.

Entries hold ids and field names, never names or phone numbers. A person's name is looked up only when a school admin opens the log. The place code stands for the caller's internet address: the same code means the same address.

## Alerts

Open **Security alerts** in the web app, and mark each one as seen. They also appear in Render's logs as `security alert`. With email on (DEPLOY.md, step 8), the admins who can see an alert get an email, at most one an hour for each kind. It holds no names.

| Alert | Meaning | What to do |
| --- | --- | --- |
| `failed_sign_ins` | Ten or more failures from one address in 15 minutes | Someone may be guessing passwords. Check which accounts are involved |
| `accounts_locked` | Three or more accounts locked in one school | Ask the school whether staff are struggling. If not, treat it as an attack |
| `admin_locked` | An admin account was locked | Call that person on a number you already have |
| `session_reused` | Two devices used the same sign-in, so it was ended | Ask the person to sign in again and change their password. Check for a lost or shared device |
| `bulk_export` | One person took out every student or parent, or 100 rows or more in a day | Look in the audit log for who it was. Ask them if you do not know why |
| `team_changed` | Someone was added to the platform team, suspended, or got another role or a new password | If you did not expect it, look in the audit log and suspend the account under **Team** |
| `many_signups` | 50 or more schools are waiting for an answer. Raised once a day | Look at **Requests**. If they are not real, set `SIGNUPS_OPEN=false` for a while |
| `two_step_off` | The platform turned off a school admin's two-step sign-in | If the school did not ask for it, suspend the account and investigate |
| `admin_password_reset` | The platform reset a school admin's password | If the school did not ask for it, suspend the account and investigate |

## The platform team

A super admin opens **Team** to add people, change their role, reset a password or suspend someone.

| Role | May do |
| --- | --- |
| Super admin | Everything, including the team, security alerts and the audit log |
| Schools admin | Answer requests, add and suspend schools, reset and suspend school admins |
| Support | See schools, their admins and requests, with phone numbers. Change nothing |

A person signs in with their email, ticking "I manage the YourSmartSchool platform". The first password is shown once: read it out to them. They choose their own at the first sign-in.

Give each person the smallest role that is enough. A schools admin can reset a school admin's password, and could so get into that school. The school sees an alert when that happens. Suspend people on the day they leave. Then look in the audit log for passwords they reset and schools they added, and reset those passwords again if in doubt. Nobody can change or suspend their own account, so one super admin always stays.

## Schools that ask to join

1. A school fills in "Add your school" on the web. It gets a request code, and its answer appears on that same page.
2. You see it under **Requests**. With email on, super admins and schools admins get an email, usually at most one an hour. Without it **no message is sent to you**, so look there often.
3. Call the school. Find its number yourself, from its signboard or another school, and do not rely only on the one in the request. Anyone can type a school's name.
4. Choose the short name it will sign in with, then **Let this school in**. Or turn it down.
5. Tell the person the short name. They sign in with the email and password they chose, and a list shows the five first steps: school year, teachers, classes, students, and the first register.

Until part 1 of [LAUNCH.md](LAUNCH.md) is done, let in only schools that you test with, and only with invented children.

You can still add a school yourself under **Schools**. To stop requests, set `SIGNUPS_OPEN=false` (DEPLOY.md, step 7).

## Forgotten passwords

With email on, people use "Forgotten your password?" on the sign-in page. The link works once, for an hour, and at most three are sent an hour. Otherwise:

1. Confirm who is asking, by phone or in person. Do not rely on an email or a text.
2. A school admin resets teachers. A schools admin or super admin resets school admins.
3. Read out or hand over the temporary password. It is shown once and must be changed at first sign-in.
4. A super admin resets the platform team, under **Team**.

If the only super admin forgets their password, a developer must help. Have two.

## Two-step sign-in

The platform team and school admins can turn it on under **Your account**. It is their choice for now. After the password, YSS asks for a code from an app on their phone. They also get eight backup codes, shown once. Each works once.

- **Lost phone:** sign in with a backup code, turn two-step off with a second one, and set it up on the new phone.
- **Lost phone and backup codes:** call the person on a number you already have. Then a super admin turns it off under **Team**, or a schools admin or super admin on the page of the school. The school sees an alert.
- **The only super admin has lost both:** make a second super admin with another email (DEPLOY.md, step 4), and use it to turn two-step off for the first.
- A new password does not turn it off.

## School logo and details

A school admin opens **School details** to add a logo, address, phone and motto. They stand at the top of report cards, invoices and receipts. Until there is a logo, the school's first letters stand there.

## Suspending a school or account

Teachers: **Teachers** > Suspend. School admins and whole schools: **Schools** > the school. Access ends at the next request, and an audit entry is written. A phone with no connection still shows the class lists already on it until it reconnects. Do not change `status` in Atlas, because that leaves no audit entry.

## Attendance without a connection

- A teacher must open a class once with a connection. After that, its register works without one.
- "Not sent" at the top of the screen means registers are saved only on that phone. They go by themselves once the app is open with a connection.
- "Needs you to look" means the school already had a different register, or the class changed. Open it and choose which marks to keep.
- Signing out with unsent registers loses them. The app warns first.
- If a phone is lost, reset the teacher's password. That signs the phone out.

## The end of a school year

A school admin does this under **School year**.

1. Add the next year with its three terms. Dates can change later, until the year closes.
2. After the last day of the old year, press **Start**. If the year finished early, change its last day first.
3. Choose where each class goes, and tick students who repeat.
4. Change class teachers under **Classes**.

It all happens together or not at all. There is no undo, so check with a second person. A student in the wrong class is corrected on their own page.

If a teacher sees "That day is not in a school term", check the term dates.

## Results and report cards

1. Add subjects under **Subjects**, and check **Scores and grades** before the first scores of a term.
2. Under **Classes**, open each class and choose its subjects and teachers.
3. Teachers enter scores under **Results**.
4. Lock each class when its results are final. Report cards then stop saying Draft.
5. Open **Report cards** and print, or save as PDF.

Unlocking is written to the audit log. If a parent questions a result, look there for who saved scores and when. The log does not name the class, the subject or the old score, so ask that teacher.

## Parents

1. Open the student and use **Link a parent**. A new parent gets a temporary password, shown once.
2. If the email is already used by a parent, you see whose account it is before you link. Check it is the right person, because linking shows them the child's attendance and report cards.
3. For a second child, open that student and enter the same email.
4. **Unlink** stops access straight away. To stop the whole account, use **Suspend** under **Parents**.

- Parents see report cards only when every subject is locked. If you unlock results, the card disappears until you lock them again.
- They never see the notes teachers write on a register.
- A member of staff who is also a parent needs a second account with a different email.

**Consent:** parents are asked when they sign in. Record a signed paper form on the student's page. To find withdrawals, open the **Audit log** and choose **Consent withdrawn**. Nothing is removed by itself, so speak to the parent.

**Changing the consent wording:** edit the text and its version in `web/public/js/views/family.js`, and the same version in `api/src/services/parentService.js`. Deploy both together. Earlier decisions keep the version they were made with. Nobody is asked again by itself. A parent who still has the older app open when they agree gets the new wording first.

## Fees

An accountant should check this process, and what must be on an invoice or receipt, before a school relies on it.

1. Under **Fees**, choose the term, open each class with **Set fees** and list what every student pays.
2. **Make invoices**. Doing it again only adds students who joined since. Changing the fees later does not change invoices already made.
3. For a discount or an extra, open the student's invoice and use **Change this invoice**.
4. When money arrives, open the invoice and **Record a payment**. The parent sees the receipt straight away.
5. **Who still owes** lists unpaid invoices. Choose **All years** to see old debts.

- **A mistake** is cancelled with a reason, never deleted. Everyone who can see the invoice can see the cancelled payment too.
- **If the connection drops** while you record a payment, send the same form again. It is recorded once.
- **An overpayment** is refused. Record the rest on the student's next invoice.
- **Watching for fraud:** the software cannot know about cash that was never recorded. Link parents to their children, because they can compare what they paid with their invoice. Compare bank statements with the payments, and look at **Payment cancelled** and **Invoice cancelled** in the audit log.

## Bringing lists in and taking them out

**Bringing in:** open **Import and export**, choose the kind of list, and download the sample file. Add classes first, then students, then parents.

1. Fill in the sample and save it as CSV. In Excel choose "CSV UTF-8". At most 500 rows in one file.
2. Choose the file. Problems are listed with their line, and nothing is saved until all are corrected.
3. Look at what was read. For parents, check that each one has the right child, because they will see that child's results and fees.
4. For teachers and parents, download the temporary passwords. They are shown once. Give each person only their own, then delete the file.

- **If the connection drops while saving:** look at the list first. If the people are there, use **Lost the passwords?** on the same page. It works for people added in the last day who have not signed in.
- **Taking out:** each download is in the audit log. The file is no longer protected by the app, so keep it safe and delete it afterwards.
- Reading the student list on the screen, page by page, is not logged as a download.

## Backups

- Once real schools use it, the database plan must take its own backups every day. Atlas's Flex plan [takes one a day and keeps eight](https://www.mongodb.com/docs/atlas/backup/cloud-backup/flex-cluster-backup/).
- As well as those, save your own file every week and before each update: [DEPLOY.md](../DEPLOY.md#backups). It protects you if the Atlas account itself is lost.
- Keep the newest four weekly files and the newest one of each term, and delete older ones. How long you may keep them is a question for your privacy adviser.
- Restore one every term into an empty database, to be sure it works. A backup nobody has ever opened is only a hope.

## If a secret leaks

1. **`JWT_SECRET`:** change it in Render. Everyone is signed out and signs in again. Codes from two-step apps stop working: each person signs in with a backup code, turns two-step off with a second one, and sets it up again. Make sure you have two backup codes of your own first.
2. **Database password:** change it in Atlas, then update `MONGODB_URI` in Render.
3. **`EMAIL_API_KEY`:** delete the key at the email provider, make a new one, and change it in Render.
4. **A person's password:** reset it. That signs them out everywhere.

## If personal data may have been exposed

Write down the time you found out. Suspend the account or school involved. Keep the logs and audit entries. Contact your privacy adviser the same day, because Nigerian law sets a short deadline for reporting. See [PRIVACY.md](PRIVACY.md).

## Not in place yet

- Making two-step sign-in compulsory for the platform team. Until you decide, each person turns it on
- Backups that run by themselves, unless the database plan includes them
- Deleting a student's records for good, or removing old ones after some years
- Changing or removing a school's contact name and phone number in the app
- Rate limits are kept in memory. They reset on restart and assume one API server
