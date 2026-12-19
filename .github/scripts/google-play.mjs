// Google Play helper for the build workflows (Node 22, no packages).
//
//   node google-play.mjs status <package>
//   node google-play.mjs upload <package> <file.aab> <track> [releaseName]
//
// Env: PLAY_SERVICE_ACCOUNT_JSON (the service account's JSON key, with access
//      to the app in Play Console), RELEASE_NOTES (optional, en-US text).
// "upload" sends the AAB and puts it on the track (production, beta, alpha or
// internal) as a full release; Google reviews it before it is public. An app
// that was never published only accepts draft releases: those are uploaded as
// a draft, to be sent from Play Console.
import crypto from 'node:crypto';
import fs from 'node:fs';

const raw = process.env.PLAY_SERVICE_ACCOUNT_JSON;
if (!raw) {
  console.error('::error::PLAY_SERVICE_ACCOUNT_JSON secret is missing (Google Play service account key).');
  process.exit(1);
}
const sa = JSON.parse(raw);
const b64u = (b) => Buffer.from(b).toString('base64url');
const accessToken = async () => {
  const now = Math.floor(Date.now() / 1000);
  const head = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const body = b64u(JSON.stringify({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/androidpublisher', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }));
  const sig = crypto.sign('RSA-SHA256', Buffer.from(`${head}.${body}`), sa.private_key);
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${head}.${body}.${b64u(sig)}` }),
  });
  const j = await res.json();
  if (!res.ok) throw new Error(`Google sign-in failed: ${JSON.stringify(j)}`);
  return j.access_token;
};
let TOKEN;
const BASE = 'https://androidpublisher.googleapis.com';
const call = async (method, path, body, type = 'application/json') => {
  const res = await fetch(BASE + path, {
    method,
    headers: { Authorization: `Bearer ${TOKEN}`, ...(body ? { 'Content-Type': type } : {}) },
    body: body == null ? undefined : type === 'application/json' ? JSON.stringify(body) : body,
  });
  const text = await res.text();
  const json = text ? JSON.parse(text) : {};
  if (!res.ok) throw new Error(`${method} ${path.split('?')[0]} -> ${res.status}: ${json.error?.message || text}`);
  return json;
};
const app = (pkg) => `/androidpublisher/v3/applications/${pkg}`;

const status = async (pkg) => {
  const edit = await call('POST', `${app(pkg)}/edits`, {});
  try {
    const t = await call('GET', `${app(pkg)}/edits/${edit.id}/tracks`);
    console.log(`Google Play tracks for ${pkg}:`);
    for (const tr of t.tracks || []) {
      for (const r of tr.releases || []) console.log(`  ${tr.track}: ${r.name || ''} versionCodes ${JSON.stringify(r.versionCodes || [])} ${r.status}`);
    }
  } finally {
    await call('DELETE', `${app(pkg)}/edits/${edit.id}`).catch(() => {});
  }
};

const upload = async (pkg, file, track, name) => {
  const edit = await call('POST', `${app(pkg)}/edits`, {});
  const bundle = await call('POST', `/upload${app(pkg)}/edits/${edit.id}/bundles?uploadType=media`, fs.readFileSync(file), 'application/octet-stream');
  console.log(`Uploaded AAB, versionCode ${bundle.versionCode}.`);
  const notes = process.env.RELEASE_NOTES ? [{ language: 'en-US', text: process.env.RELEASE_NOTES.slice(0, 500) }] : undefined;
  const put = (st) => call('PUT', `${app(pkg)}/edits/${edit.id}/tracks/${track}`, {
    track, releases: [{ name: name || String(bundle.versionCode), versionCodes: [String(bundle.versionCode)], status: st, ...(notes ? { releaseNotes: notes } : {}) }],
  });
  let st = 'completed';
  try { await put(st); } catch (e) {
    if (!/draft/i.test(e.message)) throw e;
    st = 'draft';
    await put(st);
  }
  try {
    await call('POST', `${app(pkg)}/edits/${edit.id}:commit`);
  } catch (e) {
    // Apps whose Play Console setup is unfinished must have changes sent for review from Play Console.
    if (!/changesNotSentForReview|sent for review/i.test(e.message)) throw e;
    await call('POST', `${app(pkg)}/edits/${edit.id}:commit?changesNotSentForReview=true`);
    console.log('::warning::Play Console asked to send the changes for review by hand: open Publishing overview and press "Send for review".');
  }
  console.log(st === 'completed'
    ? `::notice::versionCode ${bundle.versionCode} released on the ${track} track (Google reviews it before it is public).`
    : `::warning::The app is not published yet, so versionCode ${bundle.versionCode} is a DRAFT on the ${track} track: finish the setup in Play Console and roll it out there.`);
};

const [cmd, ...args] = process.argv.slice(2);
try {
  TOKEN = await accessToken();
  if (cmd === 'status') await status(args[0]);
  else if (cmd === 'upload') await upload(args[0], args[1], args[2] || 'production', args[3]);
  else throw new Error('usage: google-play.mjs status|upload ...');
} catch (e) {
  console.error(`::error::${String(e.message).split('\n')[0]}`);
  process.exit(1);
}
