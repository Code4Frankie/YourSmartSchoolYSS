# Changelog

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

