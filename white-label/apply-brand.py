#!/usr/bin/env python3
"""
Turns the Edureone Campus student app into one school's own app (white label).

    python3 white-label/apply-brand.py <brand> <staging|live> [--app student|staff] [--env-file FILE]

Reads white-label/brands/<brand>/brand.json, checks it, and writes the school's
icon, splash and in-app logo into assets/brand/ (student app, the default) or
teacher-app/assets/brand/ (staff app). The build then picks them up.
Any picture in brands/<brand>/assets/ is used as it is; anything missing is
made from brands/<brand>/assets/logo.png and the brand colours:

    logo.png                 REQUIRED. The school's logo, PNG with transparent
                             background, ideally 1024 px or more on its longest side.
    icon.png                 1024x1024 app icon, no transparency (optional)
    adaptive-foreground.png  1024x1024 Android icon foreground (optional)
    monochrome.png           1024x1024 Android themed icon (optional)
    splash-logo.png          logo on the splash screen (optional)

With --env-file (GitHub Actions: $GITHUB_ENV) it also writes the values the
build needs: APP_BRAND, APP_TARGET, APP_DIR, APP_BUNDLE_ID, EXPO_PUBLIC_WEB_URL,
EXPO_PUBLIC_API_URL, BRAND_KEY (push secret prefix: WL_TSG for the student app,
WL_TSG_STAFF for the staff app), SCHOOL_KEY (Apple secret prefix, WL_TSG) and
APPLE_TEAM_ID when the school's own Apple account is used.
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BRANDS = ROOT / "white-label" / "brands"
APP_DIRS = {"student": ".", "staff": "teacher-app"}

HEX = re.compile(r"^#[0-9A-Fa-f]{6}$")
BUNDLE = re.compile(r"^[a-z][a-z0-9]*(\.[a-z][a-z0-9]*){2,}$")
SCHEME = re.compile(r"^[a-z][a-z0-9]{2,}$")
CODE = re.compile(r"^[A-Z0-9][A-Z0-9_-]*$")


def fail(msg: str) -> None:
    print(f"::error::{msg}")
    sys.exit(1)


def load(brand: str, target: str, app: str) -> dict:
    folder = BRANDS / brand.lower()
    path = folder / "brand.json"
    if brand.startswith("_") or not path.is_file():
        known = sorted(p.name for p in BRANDS.iterdir() if p.is_dir() and not p.name.startswith("_"))
        fail(f"No brand '{brand}'. Known brands: {', '.join(known) or 'none'}.")
    b = json.loads(path.read_text())
    problems = []
    if not CODE.match(b.get("code", "")):
        problems.append("code must be capitals/digits, e.g. TSG")
    if not (b.get("schoolName") or "").strip():
        problems.append("schoolName is empty")
    sid = b.get(app) or {}
    if not sid:
        problems.append(f"the '{app}' section is missing")
    for k, limit in (("appName", 30), ("storeName", 30)):
        v = (sid.get(k) or "").strip()
        if not v:
            problems.append(f"{app}.{k} is empty")
        elif len(v) > limit:
            problems.append(f"{app}.{k} is longer than {limit} characters")
    bundle = sid.get("bundleId", "")
    if not BUNDLE.match(bundle):
        problems.append(f"{app}.bundleId must look like com.seereon.schoolname (lower case)")
    if bundle == "com.seereon.edureon" or bundle.startswith("com.seereon.edureon."):
        problems.append(f"{app}.bundleId must not reuse the Edureone Campus ids")
    if not SCHEME.match(sid.get("scheme", "")):
        problems.append(f"{app}.scheme must be lower-case letters/digits, e.g. tsgapp")
    for k, v in (b.get("colors") or {}).items():
        if not HEX.match(v or ""):
            problems.append(f"colors.{k} must be a #RRGGBB colour")
    urls = b.get(target) or {}
    for k in ("web", "api"):
        if not str(urls.get(k, "")).startswith("https://"):
            problems.append(f"{target}.{k} must be an https:// address")
    if not (folder / "assets" / "logo.png").is_file():
        problems.append(f"white-label/brands/{brand.lower()}/assets/logo.png is missing")
    if problems:
        fail(f"Brand {brand} is not ready: " + "; ".join(problems))
    return b


def make_assets(brand: str, b: dict, out: Path) -> None:
    from PIL import Image

    src = BRANDS / brand.lower() / "assets"
    colors = b.get("colors") or {}
    icon_bg = colors.get("iconBackground", "#FFFFFF")
    logo = Image.open(src / "logo.png").convert("RGBA")
    bbox = logo.getbbox()
    if bbox:
        logo = logo.crop(bbox)

    def fit(img, box):
        r = box / max(img.size)
        return img.resize((max(1, round(img.width * r)), max(1, round(img.height * r))), Image.LANCZOS)

    def centred(img, size, bg, scale):
        canvas = Image.new("RGBA", (size, size), bg)
        im = fit(img, round(size * scale))
        canvas.alpha_composite(im, ((size - im.width) // 2, (size - im.height) // 2))
        return canvas

    def have(name):
        p = src / name
        return Image.open(p).convert("RGBA") if p.is_file() else None

    out.mkdir(parents=True, exist_ok=True)
    # App icon (iOS refuses transparency): the logo on the icon colour.
    icon = have("icon.png") or centred(logo, 1024, icon_bg, 0.78)
    flat = Image.new("RGBA", icon.size, icon_bg)
    flat.alpha_composite(icon)
    flat.convert("RGB").resize((1024, 1024), Image.LANCZOS).save(out / "icon.png")
    # Android adaptive icon: launchers crop to a circle, so keep the logo in
    # the central safe zone.
    fg = have("adaptive-foreground.png") or centred(logo, 1024, (0, 0, 0, 0), 0.58)
    fg.resize((1024, 1024), Image.LANCZOS).save(out / "adaptive-foreground.png")
    # Android 13+ themed icon: a one-colour silhouette of the logo.
    mono = have("monochrome.png")
    if mono is None:
        alpha = centred(logo, 1024, (0, 0, 0, 0), 0.58).getchannel("A")
        mono = Image.new("RGBA", (1024, 1024), (255, 255, 255, 0))
        mono.putalpha(alpha)
    mono.resize((1024, 1024), Image.LANCZOS).save(out / "monochrome.png")
    # Splash logo, and the logo on the app's own loading, lock and offline screens.
    (have("splash-logo.png") or fit(logo, 1200)).save(out / "splash-logo.png")
    fit(logo, 900).save(out / "edureone-logo.png")
    flat.convert("RGB").resize((48, 48), Image.LANCZOS).save(out / "favicon.png")
    print(f"Brand pictures for {b['code']} written to {out.relative_to(ROOT)}/.")


def main() -> None:
    argv = sys.argv[1:]
    opts = {}
    for flag in ("--env-file", "--app"):
        if flag in argv:
            i = argv.index(flag)
            opts[flag] = argv[i + 1] if i + 1 < len(argv) else ""
            argv = argv[:i] + argv[i + 2:]
    app = opts.get("--app", "student")
    if len(argv) != 2 or argv[1] not in ("staging", "live") or app not in APP_DIRS:
        fail("Usage: apply-brand.py <brand> <staging|live> [--app student|staff] [--env-file FILE]")
    brand, target = argv[0].strip().lower(), argv[1]
    b = load(brand, target, app)
    make_assets(brand, b, ROOT / APP_DIRS[app] / "assets" / "brand")
    urls = b[target]
    school_key = "WL_" + re.sub(r"[^A-Z0-9]", "_", b["code"].upper())
    env = {
        "APP_BRAND": brand,
        "APP_TARGET": target,
        "APP_KIND": app,
        "APP_DIR": APP_DIRS[app],
        "APP_BUNDLE_ID": b[app]["bundleId"],
        "EXPO_PUBLIC_WEB_URL": urls["web"].rstrip("/"),
        "EXPO_PUBLIC_API_URL": urls["api"].rstrip("/"),
        "SCHOOL_KEY": school_key,
        "BRAND_KEY": school_key + ("_STAFF" if app == "staff" else ""),
        "BRAND_APP_NAME": b[app]["appName"],
    }
    apple = b.get("apple") or {}
    if apple.get("account") == "school":
        if not re.match(r"^[A-Z0-9]{10}$", apple.get("teamId", "")):
            fail("apple.account is 'school' but apple.teamId (10 characters) is missing.")
        env["APPLE_TEAM_ID"] = apple["teamId"]
        env["BRAND_APPLE_OWN"] = "1"
    for k, v in env.items():
        print(f"{k}={v}")
    if opts.get("--env-file"):
        with open(opts["--env-file"], "a") as f:
            for k, v in env.items():
                f.write(f"{k}={v}\n")


if __name__ == "__main__":
    main()
