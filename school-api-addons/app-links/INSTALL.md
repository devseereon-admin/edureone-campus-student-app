# Social links add-on for a school's API

Adds the school's **Facebook, Instagram, X, YouTube and website** links. The
Edureone Campus student app shows them in "School Updates" on its home page:
one tab per network, with that network's latest posts inside the widget. School admins
change them in the Edureone Campus (Teacher) app: **More → School social links**.

Until it is installed, the student app simply hides the "School Updates" section.

## 1. Add the file

Copy `app_links_api.py` to:

```
app/api/v1/endpoints/app_links_api.py
```

## 2. Register it in `main.py`

Next to the other router imports:

```python
from app.api.v1.endpoints.app_links_api import router as app_links_router
```

Next to the other `app.include_router(...)` lines:

```python
app.include_router(app_links_router, prefix="/api/v1")
```

Restart the API. No new packages. The table `app_social_links` is created by
itself the first time the links are read (or import `56_app_social_links.sql`
in phpMyAdmin if you prefer).

Do this for each school API (MPS staging, MPS live, SAMET, TSG...).

## What it answers

- `GET /api/v1/branding/app-links?institute_uuid=<branch uuid>`: public, like
  `/api/v1/branding` (these are public pages anyway). Returns the branch's own
  links, else the "all branches" links. Website falls back to the branch's
  website in its institute profile.
- `PUT /api/v1/branding/app-links` with `X-Institute-UUID`: body
  `{"facebook": "...", "instagram": "...", "x": "...", "youtube": "...", "website": "...", "all_branches": false}`.
  Allowed for Super Admin, and for Admin / Institute Admin / Principal of that
  branch. Only the Super Admin can use `all_branches: true`. Empty fields remove
  a link. Facebook / Instagram / YouTube links must point to those sites.

## Quick test from the server

```bash
curl "https://api-v2.edureone.com/api/v1/branding/app-links?institute_uuid=PASTE_BRANCH_UUID"
```

## If your team stores the links in its own admin screen instead

The student app only needs this one public answer, with these field names
(any missing field just hides that tab):

`GET /api/v1/branding/app-links?institute_uuid=<branch uuid>`
→ `{"success": true, "data": {"facebook": "https://...", "instagram": "https://...", "x": "https://...", "youtube": "https://...", "website": "https://..."}}`
