# Before the first real school

Until every box in part 1 is ticked, use **test data only**. No real child's name goes in.

The "Add your school" form already takes real names and phone numbers of adults. If you do not want that yet, set `SIGNUPS_OPEN=false` (DEPLOY.md, step 7).

## 1. Must be done

**Decisions and money (yours)**
- [ ] A paid API server. Render's free one sleeps after 15 minutes, and Render says [not to use it for real applications](https://render.com/docs/free). Then change `plan: free` in `render.yaml`.
- [ ] A database plan that makes its own backups every day.
- [ ] A Vercel plan that allows business use. The free one is for [personal or non-commercial use](https://vercel.com/terms) only.
- [ ] Who runs the weekly backup, and where the files and their password are kept (two different places).
- [ ] The support buttons open the right WhatsApp chats, and "free for now" is still true. That text is in `web/public/js/views/welcome.js` and `join.js`.
- [ ] Somebody looks at **Requests** every day.

**A qualified person**
- [ ] A Nigerian data protection professional has gone through [PRIVACY.md](PRIVACY.md), including the notice under "Add your school", storing data outside Nigeria, how long records are kept, and the agreement with each school.
- [ ] The consent wording is final, and its version no longer ends in `draft`. Consent given to a draft may not count.
- [ ] If the school will use fees: an accountant has checked the invoices, receipts and process.

**On the live server** ([DEPLOY.md](../DEPLOY.md))
- [ ] All GitHub checks are green on `main`, including the secret scan.
- [ ] `/health` answers `"demoMode":false`.
- [ ] The caller address check (step 5) gives both expected answers. If this is wrong, one school's mistakes can block everyone, or an attacker can avoid the limits.
- [ ] Atlas lets in only Render's addresses. Your own is removed.
- [ ] A backup of the live database was restored into an empty one, and the numbers matched. The restored copy is deleted afterwards.
- [ ] There are two super admins, and everyone else on the team has a smaller role.
- [ ] Each super admin's and schools admin's password is long, from a password manager, and used nowhere else. Those accounts can reach every school.
- [ ] Every super admin and schools admin has turned on two-step sign-in in YSS, and keeps the backup codes on paper.
- [ ] If email is on: it sends from your own domain, and a link for a new password arrived in Gmail and Outlook, not in spam.
- [ ] Two-step sign-in is on for GitHub, Render, Vercel, Atlas and the email behind them.
- [ ] Test records are gone: start with a new, empty database, give the database user access to it, and create the super admin again (DEPLOY.md, step 4).

**Try it with people**
- [ ] One school admin, one teacher and one parent did their daily work with invented data, on their own phones and computers. Include an iPhone if parents use them, and a poor connection.
- [ ] A file saved by real Excel was imported.

## 2. The first weeks

- Start with one school. Check **Security alerts** and Render's logs every day.
- Load classes, then students, then parents. Check a few parent links by hand: a wrong one shows a family another child's results.
- Save a backup before the import and after it.
- Write down who a school calls when something is wrong, and when that person answers.

## 3. Can come later

- Making two-step sign-in compulsory for the platform team.
- Deleting old records. It may move to part 1, depending on the privacy review.
- Moving Casmiah's data in. It needs your approval and the privacy review first.
- More than one API server. The limits on sign-ins are kept in one server's memory.

## Speed, measured 2026-12-27

5 invented schools with 1,000 students each and 60 days of registers, on a 4-core cloud machine with the database beside it. Times are in milliseconds, without the internet in between. A small paid server will be slower, so measure again on yours.

| Page | One person | 20 at once |
| --- | --- | --- |
| School admin's first page | 27 | 229 |
| Students, one page | 9 | 78 |
| Open a register | 7 | 79 |
| Save a register | 20 | not measured |
| Results overview | 43 | 629 |
| Report cards for a whole class | 240 | 1,582 |
| Fees overview | 56 | 1,009 |
| A parent opens a child | 10 | 92 |
| Take out all attendance | 338 | not measured |

These are middle values. Twenty people signing in at the same moment were all in after 1.7 seconds. The database held 81 MB of data. A backup took 20 seconds and made a file of 3.3 MB. Restoring it took 15 seconds.
