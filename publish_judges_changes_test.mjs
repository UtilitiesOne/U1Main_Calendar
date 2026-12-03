// A publish is judged on what it changes, never on what is already live.
//
// On 3 December 2026 the owner pressed publish on a clean draft and got "Not published. 14 things
// to fix first." None of the fourteen was in the draft. They were posts published between August and
// November with the Consulting tags of the day, and Engineering had replaced Consulting in the
// rulebook on 23 November. The per-post publish had already judged the draft's own changes and
// passed them. A second check behind it, on the one function every write to live goes through,
// judged the whole calendar with no idea what was already published, so every rule change put
// published work back on trial and held up whoever published next. The override log shows the same
// fourteen pushed through by hand on 27 November and on 1 December.
//
// The rule this suite holds: a post that is live and comes through a publish untouched is not
// judged again. Anything the publish adds or changes is judged in full, because a version restore
// has no other gate. And when the page has no live calendar to compare with, the whole state is
// judged, as before.
//
// Everything here runs the shipped code: the gate, the scope engine, the baseline, the review
// script with its publish wrapper, and the modal with its two buttons. Only Firestore and the
// document are stand-ins. Pure node. Run: node publish_judges_changes_test.mjs
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const here = dirname(fileURLToPath(import.meta.url));
const src = (f) => readFileSync(join(here, f), 'utf8');
const app = src('u1_calendar_interactive.html'), uiSrc = src('u1_review_ui.js');
const clone = (o) => JSON.parse(JSON.stringify(o));

let pass = 0, fail = 0;
function t(name, cond) { if (cond) { pass++; console.log('PASS  ' + name); } else { fail++; console.log('FAIL  ' + name); } }

const SIG = "We don't overpromise. We overdeliver.";
const IMG = 'https://firebasestorage.googleapis.com/v0/b/u1-calendar.firebasestorage.app/o/post-images%2Ft%2Fa.png?alt=media';
const BODY = 'Our engineers took the route from paper to a buildable plan. ' + SIG + ' ';
const post = (tags, body) => ({ note: (body || BODY) + tags, trustLine: 'Teamwork', themeId: 't5', image: IMG, imageMeta: { w: 1200, h: 800 } });
const lanePost = (id, date, tags, body) => ({ id, date, note: (body || BODY) + tags, trustLine: 'Teamwork', image: IMG, imageMeta: { w: 1200, h: 800 } });
const lanes = () => ({ powerdelivery: { posts: [] }, water: { posts: [] }, wireline: { posts: [] }, wireless: { posts: [] },
  renewable: { posts: [] }, datacenters: { posts: [] }, fulfillment: { posts: [] }, consulting: { posts: [] } });
const emptyBoard = () => ({ view: 'grid', activeLane: 'parent', currentMonth: '2026-12', themes: {}, slotOverrides: {},
  triggeredEvents: [], spotlightOverrides: {}, lanes: lanes() });

// The board as it stood on 3 December, in small: two posts published while Consulting was a
// division, which the current rulebook would refuse if they were written today.
const OLD_MAIN = '2026-09-02', OLD_LANE = '2026-08-26';
const CONSULTING_MAIN = '#UtilitiesOne #Consulting #Overdeliver';
const CONSULTING_LANE = '#UtilitiesOne #UtilitiesOneConsulting';
const CLEAN = '#UtilitiesOne #Water #WaterInfrastructure';
const BANNED = '#UtilitiesOne #Construction #Overdeliver';
function liveBoard() {
  const s = emptyBoard();
  s.slotOverrides[OLD_MAIN] = post(CONSULTING_MAIN);
  s.lanes.consulting.posts.push(lanePost('c1', OLD_LANE, CONSULTING_LANE));
  return s;
}

function fakeDocument() {
  const modals = [];
  const el = () => ({ style: {}, className: '', innerHTML: '', textContent: '', id: '', kids: [], removed: false, handlers: {},
    appendChild(c) { this.kids.push(c); }, addEventListener(type, fn) { this.handlers[type] = fn; },
    remove() { this.removed = true; }, getAttribute() { return null; } });
  const doc = { modals, createElement: () => el(), getElementById: () => null, head: el(),
    body: { appendChild(c) { if (/u1g-back/.test(c.className)) modals.push(c); } } };
  return doc;
}
// Presses a button in the gate's modal the way a click does: the handler reads data-x off the target.
const press = (modal, which) => modal.handlers.click({ target: { getAttribute: (n) => (n === 'data-x' ? which : null) } });

function makePage({ live, liveLoaded = true, whenNotLoaded }) {
  const win = {};
  for (const f of ['u1_gate.js', 'u1_scope.js', 'u1_baseline.js']) new Function('window', src(f))(win);
  const LANES = [...app.matchAll(/\{ id: '(\w+)',\s+name: '([^']+)',\s+color: '[^']+', tag: '([^']+)' \}/g)].map((m) => ({ id: m[1], name: m[2], tag: m[3] }));
  const themes = [...app.matchAll(/\{ id: '(t\d)', num: \d, name: '([^']+)',[^}]*?tagline: '([^']*)'([^}]*)\}/g)]
    .map((m) => ({ id: m[1], name: m[2], tagline: m[3], bodyActivationRequired: /bodyActivationRequired: true/.test(m[4]) }));
  const store = { proposals: {}, reviews: {} }, overrides = [], published = [], asked = [];
  const docRef = (coll, id) => ({
    get: async () => ({ exists: !!(store[coll] && id in store[coll]), data: () => clone(store[coll][id]) }),
    set: async (data) => { store[coll][id] = clone(data); }, update: async (data) => { Object.assign(store[coll][id] || {}, clone(data)); },
    delete: async () => { delete store[coll][id]; } });
  const db = { collection: (coll) => ({ doc: (id) => docRef(coll, id), add: async (data) => { if (coll === 'overrides') overrides.push(clone(data)); } }),
    runTransaction: async (fn) => fn({ get: (r) => r.get(), set: (r, d) => r.set(d), update: (r, d) => r.update(d) }) };
  const firestore = () => db; firestore.FieldValue = { serverTimestamp: () => ({ seconds: 9999 }) };
  win.__liveState = liveLoaded ? clone(live) : null; win.__liveVersion = 143;
  // The page's own liveOrDefault falls back to a default calendar while live is missing.
  win.liveOrDefault = () => win.__liveState || clone(whenNotLoaded || emptyBoard());
  // The page's publish, which the review script wraps: the write to live itself.
  win.guardedPublish = async (stateObj) => { published.push(clone(stateObj)); win.__liveState = clone(stateObj); win.__liveVersion += 1; return win.__liveVersion; };
  win.submitForApproval = () => {};
  const document = fakeDocument();
  const user = { uid: 'owner', email: 'owner@example.com', isOwner: true };
  new Function('window', 'document', 'firebase', 'FIREBASE_ON', 'fb', 'LANES', 'BRAND_CONFIG', 'state', 'fbClone', 'guardedPublish', 'confirm',
    uiSrc)(win, document, { firestore }, true, { user, isOwner: true, editing: false }, LANES, { themes }, clone(live), clone,
    (...a) => win.guardedPublish(...a), (msg) => { asked.push(msg); return false; });
  return { win, published, overrides, asked, modals: document.modals };
}
const settle = () => new Promise((r) => setTimeout(r, 15));
const blocksIn = (res) => res.groups.flatMap((g) => g.items.filter((i) => i.level === 'BLOCK').map((i) => g.date + ' ' + i.rule)).sort();
// A publish that stops at the modal stays unanswered until a button is pressed, and Back leaves it
// unanswered for good: the page's promise neither resolves nor rejects. So every outcome here has a
// time limit, and a publish nobody answered reads as that instead of hanging the suite.
const UNANSWERED = 'never answered';
const outcome = (p) => Promise.race([p.then((v) => ({ ok: true, v }), (e) => ({ ok: false, e: String(e && e.message || e) })),
  new Promise((r) => setTimeout(() => r({ ok: false, e: UNANSWERED }), 400))]);
const shown = (iso) => { const d = iso.split('-'); return new Date(+d[0], +d[1] - 1, +d[2]).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }); };

// ---- the fixture is the real fault ----
let pg = makePage({ live: liveBoard() });
t('fixture: the publish wrapper is installed on the page', pg.win.__u1gPublishInstalled === true);
const whole = blocksIn(pg.win.U1GateUI.evaluate(liveBoard()));
t('fixture: judged as new work, the old U1 Main post is refused for its Consulting tag', whole.includes(OLD_MAIN + ' Tag outside the taxonomy'));
t('fixture: judged as new work, the old Engineering lane post is refused for its division tag', whole.includes(OLD_LANE + ' Division tag missing'));
t('fixture: a clean post alone raises no block', blocksIn(pg.win.U1GateUI.evaluate(Object.assign(emptyBoard(), { slotOverrides: { '2026-12-03': post(CLEAN) } }))).length === 0);

// ---- 3 December: a clean draft published over a board that holds old posts ----
const cleanDraft = liveBoard(); cleanDraft.slotOverrides['2026-12-03'] = post(CLEAN);
let res = await outcome(pg.win.U1GateUI.publishPerPost(cleanDraft, 'published from proposal by editor', null, 'editor@example.com', null)); await settle();
t('a clean draft publishes with no modal', res.ok && pg.modals.length === 0 && pg.published.length === 1);
t('the new post is live', !!pg.published[0] && !!pg.published[0].slotOverrides['2026-12-03']);
t('the old posts are still live, untouched', JSON.stringify(pg.published[0].slotOverrides[OLD_MAIN]) === JSON.stringify(liveBoard().slotOverrides[OLD_MAIN])
  && JSON.stringify(pg.published[0].lanes.consulting.posts) === JSON.stringify(liveBoard().lanes.consulting.posts));
t('no override goes on the record for a publish that broke no rule', pg.overrides.length === 0);

// A second publish straight after, on the calendar the first one left.
const second = clone(pg.win.__liveState); second.lanes.water.posts.push(lanePost('w9', '2026-12-04', '#UtilitiesOne #Water',
  'The crew finished the main replacement two days ahead of the plan. ' + SIG + ' '));
res = await outcome(pg.win.U1GateUI.publishPerPost(second, 'published from proposal by editor', null, 'editor@example.com', null)); await settle();
t('the next clean publish goes through as well', res.ok && pg.modals.length === 0 && pg.published.length === 2);

// ---- a version restore has no other gate, so what it changes is judged in full ----
pg = makePage({ live: liveBoard() });
res = await outcome(pg.win.guardedPublish(liveBoard(), 143, 'restored from v143')); await settle();
t('restoring a calendar identical to live publishes with no modal', res.ok && pg.modals.length === 0 && pg.published.length === 1);

pg = makePage({ live: liveBoard() });
const restoreBad = liveBoard(); restoreBad.slotOverrides['2026-12-05'] = post(BANNED);
let pending = outcome(pg.win.guardedPublish(restoreBad, 143, 'restored from v140')); await settle();
t('a restore that brings in a post the rules refuse stops at the modal', pg.modals.length === 1 && pg.published.length === 0);
t('the modal names the post the restore brings in', pg.modals[0].innerHTML.includes(shown('2026-12-05')) && /Banned tag/.test(pg.modals[0].innerHTML));
t('the modal does not show the date of either old post', !pg.modals[0].innerHTML.includes(shown(OLD_MAIN)) && !pg.modals[0].innerHTML.includes(shown(OLD_LANE)));
t('the modal does not list the old posts the restore leaves alone', !/Division tag missing/.test(pg.modals[0].innerHTML) && !/#Consulting/.test(pg.modals[0].innerHTML));
t('the modal counts one thing to fix', /Not published\. 1 thing to fix first\./.test(pg.modals[0].innerHTML));
press(pg.modals[0], 'close'); await settle();
t('Back closes the modal, publishes nothing and records no override', pg.modals[0].removed === true && (await pending).e === UNANSWERED
  && pg.published.length === 0 && pg.overrides.length === 0);

pg = makePage({ live: liveBoard() });
pending = outcome(pg.win.guardedPublish(restoreBad, 143, 'restored from v140')); await settle();
press(pg.modals[0], 'force'); res = await pending; await settle();
t('Override and publish puts it live', res.ok && pg.published.length === 1 && !!pg.published[0].slotOverrides['2026-12-05']);
t('the override on the record names that post and nothing else', pg.overrides.length === 1 && pg.overrides[0].kind === 'publish'
  && pg.overrides[0].blocks === 1 && pg.overrides[0].rules.length === 1 && /^2026-12-05 /.test(pg.overrides[0].rules[0]));

// ---- an old post that the publish CHANGES is this publish's work, and is judged ----
pg = makePage({ live: liveBoard() });
const editedOld = liveBoard(); editedOld.slotOverrides[OLD_MAIN] = post(CONSULTING_MAIN, 'A rewritten body for the same day, still carrying the tag of the old division. ' + SIG + ' ');
pending = outcome(pg.win.guardedPublish(editedOld, 143, 'restored from v120')); await settle();
t('an old U1 Main post that comes through edited is judged', pg.modals.length === 1 && /Tag outside the taxonomy/.test(pg.modals[0].innerHTML));
t('and the untouched old lane post beside it is not', !/Division tag missing/.test(pg.modals[0].innerHTML));
press(pg.modals[0], 'close');

pg = makePage({ live: liveBoard() });
const laneEdited = liveBoard(); laneEdited.lanes.consulting.posts[0].trustLine = 'Responsibility';
pending = outcome(pg.win.guardedPublish(laneEdited, 143, 'restored from v120')); await settle();
t('an old lane post that comes through edited is judged', pg.modals.length === 1 && /Division tag missing/.test(pg.modals[0].innerHTML));
t('and the untouched old U1 Main post beside it is not', !/Tag outside the taxonomy/.test(pg.modals[0].innerHTML));
press(pg.modals[0], 'close');

for (const [what, change] of [['its visual', (p) => { p.image = IMG.replace('a.png', 'b.png'); }], ['its declared tagline', (p) => { p.tagline = 'From paper to field.'; }]]) {
  pg = makePage({ live: liveBoard() });
  const st = liveBoard(); change(st.slotOverrides[OLD_MAIN]);
  pending = outcome(pg.win.guardedPublish(st, 143, 'restored from v120')); await settle();
  t('an old post that comes through with ' + what + ' changed is judged', pg.modals.length === 1 && /Tag outside the taxonomy/.test(pg.modals[0].innerHTML));
  if (pg.modals[0]) press(pg.modals[0], 'close');
}

// A publish that removes an old post raises nothing: the gate does not judge removals.
pg = makePage({ live: liveBoard() });
const removed = liveBoard(); delete removed.slotOverrides[OLD_MAIN]; removed.lanes.consulting.posts = [];
res = await outcome(pg.win.guardedPublish(removed, 143, 'restored from v100')); await settle();
t('a publish that removes the old posts goes through with no modal', res.ok && pg.modals.length === 0 && pg.published.length === 1);

// ---- the per-post publish still holds a broken change, exactly as before ----
pg = makePage({ live: liveBoard() });
const mixed = liveBoard(); mixed.slotOverrides['2026-12-03'] = post(CLEAN); mixed.slotOverrides['2026-12-05'] = post(BANNED);
res = await outcome(pg.win.U1GateUI.publishPerPost(mixed, 'published from proposal by editor', null, 'editor@example.com', null)); await settle();
t('a draft with one clean and one broken post publishes the clean one and holds the other', res.ok && res.v.held.length === 1
  && pg.published.length === 1 && !!pg.published[0].slotOverrides['2026-12-03'] && !pg.published[0].slotOverrides['2026-12-05']);
t('and the publish check agrees with the per-post check: no modal', pg.modals.length === 0 && pg.overrides.length === 0);

// ---- with no live calendar loaded there is nothing to compare with: judge everything ----
// The fallback calendar here holds the same old posts on purpose. A check that compared against
// the fallback would find nothing changed and let the whole state through unjudged.
pg = makePage({ live: liveBoard(), liveLoaded: false, whenNotLoaded: liveBoard() });
pending = outcome(pg.win.guardedPublish(liveBoard(), 0, 'restored from v143')); await settle();
t('with live not loaded, the whole state is judged and the publish stops', pg.modals.length === 1 && pg.published.length === 0
  && /Tag outside the taxonomy/.test(pg.modals[0].innerHTML) && /Division tag missing/.test(pg.modals[0].innerHTML));
if (pg.modals[0]) press(pg.modals[0], 'close'); await settle();
t('and Back still publishes nothing', (await pending).e === UNANSWERED && pg.published.length === 0);

// ---- a gate that cannot run still refuses, as before ----
pg = makePage({ live: liveBoard() });
pg.win.U1Gate.checkPost = () => { throw new Error('boom'); };
res = await outcome(Promise.resolve().then(() => pg.win.guardedPublish(restoreBad, 143, 'restored from v140'))); await settle();
t('a gate that throws asks before anything, and a no publishes nothing', pg.asked.length === 1 && /UNCHECKED/.test(pg.asked[0])
  && !res.ok && /gate error/.test(res.e) && pg.published.length === 0 && pg.modals.length === 0);

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
