// App Store Connect helper for the build workflows (Node 22, no packages).
//
//   node app-store.mjs status <bundleId>
//   node app-store.mjs submit <bundleId> <version> <buildNumber>
//
// Env: ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_P8 (the .p8 text),
//      RELEASE_TYPE (MANUAL | AFTER_APPROVAL, default MANUAL),
//      WHATS_NEW (text for "What's New in This Version"),
//      WAIT_MINUTES (how long to wait for Apple to process the build, default 75).
//
// "submit" waits until the uploaded build is processed, puts it on the App
// Store version (creating or renaming the editable version), fills "What's New"
// where empty and sends the version to App Review.
import crypto from 'node:crypto';

const API = 'https://api.appstoreconnect.apple.com';
const { ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_P8 } = process.env;
if (!ASC_KEY_ID || !ASC_ISSUER_ID || !ASC_KEY_P8) {
  console.error('::error::ASC_KEY_ID, ASC_ISSUER_ID and ASC_KEY_P8 secrets are needed.');
  process.exit(1);
}
const b64u = (b) => Buffer.from(b).toString('base64url');
const token = () => {
  const now = Math.floor(Date.now() / 1000);
  const head = b64u(JSON.stringify({ alg: 'ES256', kid: ASC_KEY_ID, typ: 'JWT' }));
  const body = b64u(JSON.stringify({ iss: ASC_ISSUER_ID, iat: now, exp: now + 15 * 60, aud: 'appstoreconnect-v1' }));
  const sig = crypto.sign('sha256', Buffer.from(`${head}.${body}`), { key: ASC_KEY_P8, dsaEncoding: 'ieee-p1363' });
  return `${head}.${body}.${b64u(sig)}`;
};
const call = async (method, path, data) => {
  const res = await fetch(API + path, {
    method,
    headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' },
    body: data ? JSON.stringify({ data }) : undefined,
  });
  const text = await res.text();
  const json = text ? JSON.parse(text) : {};
  if (!res.ok) {
    const errs = (json.errors || []).map((e) => `${e.title}: ${e.detail}${e.meta?.associatedErrors ? ' ' + JSON.stringify(e.meta.associatedErrors) : ''}`);
    throw new Error(`${method} ${path} -> ${res.status}\n  ${errs.join('\n  ') || text}`);
  }
  return json;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const EDITABLE = ['PREPARE_FOR_SUBMISSION', 'DEVELOPER_REJECTED', 'REJECTED', 'METADATA_REJECTED', 'INVALID_BINARY'];

const findApp = async (bundleId) => {
  const r = await call('GET', `/v1/apps?filter[bundleId]=${encodeURIComponent(bundleId)}`);
  const app = r.data?.[0];
  if (!app) throw new Error(`No App Store Connect app with bundle id ${bundleId}.`);
  return app;
};
const versionsOf = async (appId) =>
  (await call('GET', `/v1/apps/${appId}/appStoreVersions?filter[platform]=IOS&limit=20`)).data || [];

const status = async (bundleId) => {
  const app = await findApp(bundleId);
  console.log(`App: ${app.attributes.name} (${bundleId}) id ${app.id}`);
  console.log('App Store versions:');
  for (const v of await versionsOf(app.id)) {
    const a = v.attributes;
    console.log(`  ${a.versionString}  ${a.appStoreState}  release ${a.releaseType}  created ${a.createdDate}`);
  }
  const b = await call('GET', `/v1/builds?filter[app]=${app.id}&sort=-uploadedDate&limit=15&include=preReleaseVersion`);
  const pre = Object.fromEntries((b.included || []).map((i) => [i.id, i.attributes.version]));
  console.log('Latest builds:');
  for (const x of b.data || []) {
    console.log(`  ${pre[x.relationships?.preReleaseVersion?.data?.id] || '?'} (${x.attributes.version})  ${x.attributes.processingState}  uploaded ${x.attributes.uploadedDate}${x.attributes.expired ? '  expired' : ''}`);
  }
  try {
    const s = await call('GET', `/v1/reviewSubmissions?filter[app]=${app.id}&limit=5`);
    console.log('Review submissions:');
    for (const x of s.data || []) console.log(`  ${x.attributes.platform}  ${x.attributes.state}  ${x.attributes.submittedDate || ''}`);
  } catch (e) { console.log(String(e.message)); }
};

const submit = async (bundleId, version, buildNumber) => {
  const app = await findApp(bundleId);
  // 1. Wait for Apple to finish processing the uploaded build.
  const deadline = Date.now() + (+process.env.WAIT_MINUTES || 75) * 60000;
  let build;
  for (;;) {
    const r = await call('GET', `/v1/builds?filter[app]=${app.id}&filter[version]=${buildNumber}&filter[preReleaseVersion.version]=${version}&limit=1`);
    build = r.data?.[0];
    const st = build?.attributes?.processingState;
    if (st === 'VALID') break;
    if (st === 'FAILED' || st === 'INVALID') throw new Error(`Build ${version} (${buildNumber}) is ${st} in App Store Connect.`);
    if (Date.now() > deadline) throw new Error(`Build ${version} (${buildNumber}) is not processed yet (${st || 'not found'}). Run the "Teacher app store status" workflow later, or submit in App Store Connect.`);
    console.log(`Waiting for Apple to process ${version} (${buildNumber}): ${st || 'not visible yet'}`);
    await sleep(60000);
  }
  console.log(`Build ${version} (${buildNumber}) is processed.`);
  if (build.attributes.usesNonExemptEncryption == null) {
    await call('PATCH', `/v1/builds/${build.id}`, { type: 'builds', id: build.id, attributes: { usesNonExemptEncryption: false } });
    console.log('Export compliance: no non-exempt encryption.');
  }
  // 2. The App Store version to put it on.
  const versions = await versionsOf(app.id);
  if (versions.some((v) => v.attributes.versionString === version && !EDITABLE.includes(v.attributes.appStoreState))) {
    const v = versions.find((x) => x.attributes.versionString === version);
    if (v.attributes.appStoreState === 'WAITING_FOR_REVIEW' || v.attributes.appStoreState === 'IN_REVIEW')
      throw new Error(`Version ${version} is already ${v.attributes.appStoreState}. Remove it from review in App Store Connect first, or use a new version number.`);
    throw new Error(`Version ${version} is already ${v.attributes.appStoreState} on the App Store. Use a higher version number (e.g. bump the last digit).`);
  }
  let ver = versions.find((v) => EDITABLE.includes(v.attributes.appStoreState));
  const releaseType = process.env.RELEASE_TYPE === 'AFTER_APPROVAL' ? 'AFTER_APPROVAL' : 'MANUAL';
  if (ver) {
    await call('PATCH', `/v1/appStoreVersions/${ver.id}`, { type: 'appStoreVersions', id: ver.id, attributes: { versionString: version, releaseType } });
    console.log(`Using the editable App Store version (now ${version}).`);
  } else {
    ver = (await call('POST', '/v1/appStoreVersions', {
      type: 'appStoreVersions',
      attributes: { platform: 'IOS', versionString: version, releaseType },
      relationships: { app: { data: { type: 'apps', id: app.id } } },
    })).data;
    console.log(`Created App Store version ${version}.`);
  }
  await call('PATCH', `/v1/appStoreVersions/${ver.id}/relationships/build`, { type: 'builds', id: build.id });
  console.log(`Build ${buildNumber} attached to version ${version}.`);
  // 3. "What's New" (needed for every update after the first release).
  const isUpdate = versions.some((v) => ['READY_FOR_SALE', 'REPLACED_WITH_NEW_VERSION', 'REMOVED_FROM_SALE', 'DEVELOPER_REMOVED_FROM_SALE'].includes(v.attributes.appStoreState));
  if (isUpdate) {
    const text = process.env.WHATS_NEW || 'Cleaner screens for phones and general improvements.';
    const locs = (await call('GET', `/v1/appStoreVersions/${ver.id}/appStoreVersionLocalizations`)).data || [];
    for (const l of locs) {
      if (!l.attributes.whatsNew) {
        await call('PATCH', `/v1/appStoreVersionLocalizations/${l.id}`, { type: 'appStoreVersionLocalizations', id: l.id, attributes: { whatsNew: text } });
        console.log(`What's New filled (${l.attributes.locale}).`);
      }
    }
  }
  // 4. Send to App Review.
  const open = (await call('GET', `/v1/reviewSubmissions?filter[app]=${app.id}&filter[platform]=IOS&filter[state]=READY_FOR_REVIEW,UNRESOLVED_ISSUES&limit=5`)).data || [];
  let sub = open[0];
  if (!sub) {
    sub = (await call('POST', '/v1/reviewSubmissions', {
      type: 'reviewSubmissions', attributes: { platform: 'IOS' },
      relationships: { app: { data: { type: 'apps', id: app.id } } },
    })).data;
  }
  try {
    await call('POST', '/v1/reviewSubmissionItems', {
      type: 'reviewSubmissionItems',
      relationships: {
        reviewSubmission: { data: { type: 'reviewSubmissions', id: sub.id } },
        appStoreVersion: { data: { type: 'appStoreVersions', id: ver.id } },
      },
    });
  } catch (e) {
    // Apple lists here what the version still lacks (screenshots, age rating, ...).
    console.log(e.message);
    if (!/already/i.test(e.message)) throw e;
  }
  await call('PATCH', `/v1/reviewSubmissions/${sub.id}`, { type: 'reviewSubmissions', id: sub.id, attributes: { submitted: true } });
  console.log(`::notice::Version ${version} (${buildNumber}) sent to App Review (${releaseType === 'MANUAL' ? 'you press Release after approval' : 'released automatically after approval'}).`);
};

const [cmd, ...args] = process.argv.slice(2);
try {
  if (cmd === 'status') await status(args[0]);
  else if (cmd === 'submit') await submit(args[0], args[1], args[2]);
  else throw new Error('usage: app-store.mjs status|submit ...');
} catch (e) {
  console.error(`::error::${String(e.message).split('\n')[0]}`);
  console.error(e.message);
  process.exit(1);
}
