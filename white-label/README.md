# School apps (white label)

One codebase, many apps. The shared **Edureone Campus** app (repository root,
`build.yml`) lets parents pick their school. A **school app** is the same app
built with one school's name, logo, colours, store ids and portal address,
and **no school picker**: it opens that school's login straight away (or its
branch list, when the school has several branches).

Everything web-side still comes from the school's portal, so portal updates
reach every school app without a store update, same as Edureone Campus.

## What a school needs

```
white-label/brands/<brand>/
  brand.json        name, ids, colours, staging + live addresses
  assets/logo.png   the school's logo (PNG, transparent background, 1024 px+)
```

Optional pictures in `assets/` (`icon.png`, `adaptive-foreground.png`,
`monochrome.png`, `splash-logo.png`) are used as they are; anything missing is
generated from `logo.png` and the colours by `apply-brand.py`. Copy
`brands/_template` to start a new school.

| brand.json field | Meaning |
|---|---|
| `code` | School code in capitals (TSG). Also the Control Centre feed code (used to find branches) and the secret prefix `WL_<CODE>_` |
| `schoolName` | Full school name shown in the app |
| `student`, `staff` | One block per app: `appName` (name under the icon; long names get cut off on the home screen), `storeName` (max 30 characters), `bundleId` (`com.seereon.<school>`, **never changes** after the first upload), `scheme` (deep links, lower case), `loginPath` (`/login/student` or `/login`) |
| `colors` | `primary` (buttons, tab bar), `accent` (links), `splashBackground`, `iconBackground` |
| `staging`, `live` | `web` = portal address, `api` = API base ending in `/api/v1` |
| `branches` | Leave `[]`: the school's login and branch switch work inside the portal as usual. Listing `{code, name, city}` adds a branch screen before login |
| `apple.account` | `seereon` (publish from Seereon's Apple account) or `school` (school's own account; also set `apple.teamId` and add secrets `WL_<CODE>_ASC_KEY_ID`, `_ASC_ISSUER_ID`, `_ASC_KEY_P8`) |
| `supportEmail` | Seereon address only (default `sales@seereon.co.in`) |
| `privacyPolicyUrl` | Privacy policy that names this app |

`brands/demo` is a test brand (MPS portal, other name and colour) used to check
the white-label build on pull requests. Never submit it to a store.

## Building (no command line)

GitHub → **Actions** → **Build school app** → **Run workflow**: Brand `tsg`,
App `student` or `staff`, Target `staging` or `live`, Store version, Build number (starts at 1 for each
school's app), Sign for the stores, Also build iOS.

Results are the same as Edureone Campus: Android `.aab` (Play) and `.apk`
(install on a phone) under **Artifacts**, iOS uploaded to TestFlight. The run
also registers the iPhone app id with push, and warns if the app hasn't been
created in App Store Connect yet.

## Push notifications (optional, per school)

Add the school's Android and iOS apps to the **same Firebase project** as
Edureone Campus (so the school's server needs no new Firebase key), then save
secrets `WL_<CODE>_GOOGLE_SERVICES_JSON` and `WL_<CODE>_GOOGLE_SERVICE_INFO_PLIST`
(student app) and `WL_<CODE>_STAFF_GOOGLE_SERVICES_JSON` /
`WL_<CODE>_STAFF_GOOGLE_SERVICE_INFO_PLIST` (staff app).

## Do not commit generated pictures

`apply-brand.py` overwrites `assets/brand/` while building. Locally, run
`git checkout assets/brand teacher-app/assets/brand` afterwards so Edureone Campus keeps its own icons.
