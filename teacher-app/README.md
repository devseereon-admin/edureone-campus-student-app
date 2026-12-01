# Edureone Teacher (staff app)

The staff app of Edureone Campus, for teachers, admins, accounts, reception and
super admins. Expo SDK 58 / React Native 0.88 / Expo Router, the same hybrid
shell as the student app in the repository root, but its own app:
bundle id `com.seereon.edureon.teacher`, name "Edureone Teacher", navy icon.

It opens the **User (staff) side** of each school's portal (`/login`). Schools
and branches come from the Seereon Control Centre feed (`staff_login_path` per
school, default `/login`), so a new school needs no store update.

## How it differs from the student app

| | Student app | Teacher app |
|---|---|---|
| Login | `/login/student` (mobile OTP) | `/login` (email + password, then e-mail OTP; staff mobile OTP when the portal adds it) |
| Tabs | Home, Attendance, Fees, Notices, More | Home, **Modules**, Alerts, More |
| Modules | fixed student list | read from the portal's side menu, which the portal filters by the person's roles and permissions (roles are dynamic) |
| Home | Academic / Non-academic cards | **Quick access**: the person's own modules, then the dashboard |
| Branches | display only | portal's "Choose your institute" page; the branch picked in the app is marked there; **More → Switch branch** |

Everything else is shared behaviour from the student app's bridge: logo-only
top bar, three-line menu button (no left-edge swipe to open it), profile menu
as a top-right dropdown, wide tables as tappable cards, no sideways scrolling,
timetable day view, native print / share for receipts and files, dark mode,
own back list (no login loops), push, Face ID / fingerprint lock.

## Builds

`.github/workflows/teacher-build.yml` ("Build Teacher app"): pushes touching
`teacher-app/` make verification builds; **Run workflow** makes store builds
(signed APK/AAB as artifacts + TestFlight upload). It reuses the repository's
signing secrets. Firebase push needs the staff app's own files as secrets
`TEACHER_GOOGLE_SERVICES_JSON` and `TEACHER_GOOGLE_SERVICE_INFO_PLIST`.

One-time iPhone setup: run "Teacher app - register iPhone app ID", then create
the app in App Store Connect with that ID.

```bash
npm ci
npx tsc --noEmit && npx eslint src app.config.ts plugins
```
