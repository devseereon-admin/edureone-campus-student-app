"""School social links for the Edureone Campus apps (Facebook, Instagram, X, YouTube, website).

Drop this file into   app/api/v1/endpoints/app_links_api.py
and register it in main.py (see INSTALL.md):

    from app.api.v1.endpoints.app_links_api import router as app_links_router
    app.include_router(app_links_router, prefix="/api/v1")

GET  /api/v1/branding/app-links?institute_uuid=<branch>
     Public (like /branding): the links are the school's public pages. The
     student app shows them as buttons on its home page.

PUT  /api/v1/branding/app-links          (header X-Institute-UUID: <branch>)
     School admins change the links from the Edureone Campus (Teacher) app.
     Allowed: Super Admin (any branch, and "all branches"), and Admin /
     Institute Admin / Principal of that branch.

The table app_social_links is created on first use (CREATE TABLE IF NOT
EXISTS), so no SQL import is needed; 56_app_social_links.sql has the same
statement for anyone who prefers to import it.
"""
from __future__ import annotations

import re
from datetime import datetime
from typing import Optional
from urllib.parse import urlparse

from fastapi import APIRouter, Depends, Header, HTTPException, Query
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user
from app.database.database import get_db

router = APIRouter(prefix="/branding/app-links", tags=["App social links"])

ALL_BRANCHES = "*"
FIELDS = ("facebook", "instagram", "x", "youtube", "website")
# Which sites each button may point to (the website button takes any site).
HOSTS = {
    "facebook": ("facebook.com", "fb.com", "fb.me"),
    "instagram": ("instagram.com", "instagr.am"),
    "x": ("x.com", "twitter.com"),
    "youtube": ("youtube.com", "youtu.be"),
}
SUPER_ROLES = {"SUPER_ADMIN", "SUPERADMIN", "SUPER ADMIN"}
ADMIN_ROLES = {"ADMIN", "INSTITUTE_ADMIN", "SCHOOL_ADMIN", "PRINCIPAL"}
UUID_RE = re.compile(r"^[A-Za-z0-9-]{8,64}$")

_CREATE = """
CREATE TABLE IF NOT EXISTS app_social_links (
  scope_key     VARCHAR(64)  NOT NULL PRIMARY KEY,
  facebook_url  VARCHAR(500) NULL,
  instagram_url VARCHAR(500) NULL,
  x_url         VARCHAR(500) NULL,
  youtube_url   VARCHAR(500) NULL,
  website_url   VARCHAR(500) NULL,
  updated_by    BIGINT       NULL,
  updated_at    DATETIME     NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
"""
_table_ready = False


def _ensure_table(db: Session) -> None:
    global _table_ready
    if _table_ready:
        return
    db.execute(text(_CREATE))
    # Tables made by the first version of this add-on have no X column yet.
    if not db.execute(text("SHOW COLUMNS FROM app_social_links LIKE 'x_url'")).first():
        db.execute(text("ALTER TABLE app_social_links ADD COLUMN x_url VARCHAR(500) NULL AFTER instagram_url"))
    db.commit()
    _table_ready = True


def _row(db: Session, key: str) -> Optional[dict]:
    r = db.execute(
        text("SELECT facebook_url, instagram_url, x_url, youtube_url, website_url, updated_at FROM app_social_links WHERE scope_key = :k"),
        {"k": key},
    ).mappings().first()
    return dict(r) if r else None


def _clean(field: str, value: Optional[str]) -> Optional[str]:
    value = (value or "").strip()
    if not value:
        return None
    if not re.match(r"^https?://", value, re.I):
        value = "https://" + value
    try:
        u = urlparse(value)
    except ValueError:
        u = None
    if not u or u.scheme.lower() not in ("http", "https") or not u.hostname or u.username or u.password or len(value) > 500:
        raise HTTPException(422, {"message": f"Enter a full web address for {field.title()}", "error_code": "INVALID_URL", "field": field})
    host = u.hostname.lower()
    allowed = HOSTS.get(field)
    if allowed and not any(host == h or host.endswith("." + h) for h in allowed):
        raise HTTPException(422, {"message": f"The {field.title()} link must be a {allowed[0]} address", "error_code": "INVALID_URL", "field": field})
    return value


def _role_code(user) -> str:
    role = getattr(user, "role", None)
    return str(getattr(role, "role_code", "") or getattr(user, "role_code", "") or "").upper()


def _is_super(user) -> bool:
    role = getattr(user, "role", None)
    scope = str(getattr(getattr(role, "scope", None), "value", getattr(role, "scope", "")) or "").upper()
    return _role_code(user) in SUPER_ROLES or scope == "PLATFORM" or bool(getattr(user, "is_super_admin", False))


def _member_of(db: Session, user, institute_uuid: str) -> bool:
    user_id = getattr(user, "id", None)
    if user_id is None:
        return False
    try:
        hit = db.execute(
            text("SELECT 1 FROM user_institute_memberships WHERE user_id = :u AND institute_uuid = :i AND UPPER(status) = 'ACTIVE' LIMIT 1"),
            {"u": user_id, "i": institute_uuid},
        ).first()
        return hit is not None
    except Exception:  # older schools: one institute per user
        db.rollback()
        return str(getattr(user, "institute_uuid", "") or "") == institute_uuid


class LinksIn(BaseModel):
    facebook: Optional[str] = Field(None, max_length=500)
    instagram: Optional[str] = Field(None, max_length=500)
    x: Optional[str] = Field(None, max_length=500)
    youtube: Optional[str] = Field(None, max_length=500)
    website: Optional[str] = Field(None, max_length=500)
    # Super Admin only: save as the links of every branch (branches without their own links).
    all_branches: bool = False


def _answer(row: Optional[dict], scope: str, fallback_website: Optional[str] = None) -> dict:
    row = row or {}
    data = {f: row.get(f + "_url") for f in FIELDS}
    if not data["website"] and fallback_website:
        data["website"] = fallback_website
    updated = row.get("updated_at")
    data["scope"] = scope
    data["updated_at"] = updated.isoformat() if isinstance(updated, datetime) else updated
    return data


@router.get("")
def get_links(institute_uuid: str = Query(..., max_length=64), db: Session = Depends(get_db)):
    """Public: the school's social links for one branch (its own, else the all-branches ones)."""
    if not UUID_RE.match(institute_uuid):
        raise HTTPException(422, "Invalid institute")
    _ensure_table(db)
    row, scope = _row(db, institute_uuid), "branch"
    if not row:
        row, scope = _row(db, ALL_BRANCHES), "all"
    website = None
    try:
        website = db.execute(text("SELECT website_url FROM institutes WHERE institute_uuid = :i"), {"i": institute_uuid}).scalar()
    except Exception:
        db.rollback()
    body = {"success": True, "data": _answer(row, scope if row else "none", website or None)}
    return JSONResponse(body, headers={"Cache-Control": "public, max-age=300"})


@router.put("")
def save_links(
    body: LinksIn,
    x_institute_uuid: str = Header(..., alias="X-Institute-UUID"),
    db: Session = Depends(get_db),
    user=Depends(get_current_user),
):
    if not UUID_RE.match(x_institute_uuid or ""):
        raise HTTPException(422, "Invalid institute")
    is_super = _is_super(user)
    if body.all_branches and not is_super:
        raise HTTPException(403, {"message": "Only the Super Admin can set links for all branches", "error_code": "PERMISSION_DENIED"})
    if not is_super and not (_role_code(user) in ADMIN_ROLES and _member_of(db, user, x_institute_uuid)):
        raise HTTPException(403, {"message": "Only school admins can change these links", "error_code": "PERMISSION_DENIED"})
    values = {f: _clean(f, getattr(body, f)) for f in FIELDS}
    _ensure_table(db)
    key = ALL_BRANCHES if body.all_branches else x_institute_uuid
    params = {"k": key, "by": getattr(user, "id", None), "at": datetime.utcnow(), **values}
    if all(v is None for v in values.values()):
        db.execute(text("DELETE FROM app_social_links WHERE scope_key = :k"), params)
    else:
        db.execute(
            text(
                "INSERT INTO app_social_links (scope_key, facebook_url, instagram_url, x_url, youtube_url, website_url, updated_by, updated_at) "
                "VALUES (:k, :facebook, :instagram, :x, :youtube, :website, :by, :at) "
                "ON DUPLICATE KEY UPDATE facebook_url = VALUES(facebook_url), instagram_url = VALUES(instagram_url), x_url = VALUES(x_url), "
                "youtube_url = VALUES(youtube_url), website_url = VALUES(website_url), updated_by = VALUES(updated_by), updated_at = VALUES(updated_at)"
            ),
            params,
        )
    db.commit()
    return {"success": True, "data": _answer(_row(db, key), "all" if body.all_branches else "branch")}
