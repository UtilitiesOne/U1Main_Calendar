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
// The rule this suite holds: a post that is live and comes through a publish exactly as stored is
// not judged again. Anything the publish adds, or changes in any stored field, is judged, because a
// version restore has no other gate. And when the page has no live calendar to compare with, the
// whole state is judged, as before.
//
// "Exactly as stored" means the whole stored object, not the fields a writer types. The first
// version compared the writer's fields alone, so a restore that changed only a video's length, or
// only dropped an empty tagline, went live unjudged. The section "every stored field" holds that
// shut.
//
// Everything here runs the shipped code: the gate, the scope engine, the baseline, the review
// script with its publish wrapper, and the modal with its two buttons. Only Firestore and the
// document are stand-ins. Pure node. Run: node publish_judges_changes_test.mjs
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const here = dirname(fileURLToPath(import.meta.url));
// A Windows checkout can hand these files over with CRLF line ends. One form here, whatever git did.
const src = (f) => readFileSync(join(here, f), 'utf8').replace(/\r\n/g, '\n');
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
const OLD_EVENT = '2026-09-15', T6_DAY = '2026-11-10', WATER_DAY = '2026-11-12';
const WATER_BODY = 'Two crews relined the trunk main under the river crossing in one shutdown. ' + SIG + ' ';
const VIDEO_LONG = { kind: 'video', w: 1920, h: 1080, seconds: 9999 }, VIDEO_SMALL = { kind: 'video', w: 200, h: 200 };
function liveBoard() {
  const s = emptyBoard();
  s.slotOverrides[OLD_MAIN] = post(CONSULTING_MAIN);
  s.lanes.consulting.posts.push(lanePost('c1', OLD_LANE, CONSULTING_LANE));
  // An event from the same months, with the same retired tag.
  s.triggeredEvents.push(Object.assign({ id: 'ev1', date: OLD_EVENT }, post(CONSULTING_MAIN)));
  // Two posts the current rules pass. The first was published with an EMPTY tagline, which says
  // the artwork carries no line; that is not the same as no tagline field, where the theme's own
  // line applies.
  s.slotOverrides[T6_DAY] = Object.assign(post(CLEAN), { themeId: 't6', tagline: '' });
  s.lanes.water.posts.push(lanePost('w1', WATER_DAY, '#UtilitiesOne #Water', WATER_BODY));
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
// A case that expected a modal and got none fails on its own line; nothing here throws on a missing one.
const press = (modal, which) => { if (modal) modal.handlers.click({ target: { getAttribute: (n) => (n === 'data-x' ? which : null) } }); };
const html = (modal) => (modal ? modal.innerHTML : '');

// editor: when given, the page is an editor's own, with { state, base }: the draft being edited
// and the calendar that editor started from. The submit button is then real and can be pressed.
function makePage({ live, liveLoaded = true, whenNotLoaded, editor }) {
  const win = {};
  for (const f of ['u1_gate.js', 'u1_scope.js', 'u1_baseline.js']) new Function('window', src(f))(win);
  const LANES = [...app.matchAll(/\{ id: '(\w+)',\s+name: '([^']+)',\s+color: '[^']+', tag: '([^']+)' \}/g)].map((m) => ({ id: m[1], name: m[2], tag: m[3] }));
  const themes = [...app.matchAll(/\{ id: '(t\d)', num: \d, name: '([^']+)',[^}]*?tagline: '([^']*)'([^}]*)\}/g)]
    .map((m) => ({ id: m[1], name: m[2], tagline: m[3], bodyActivationRequired: /bodyActivationRequired: true/.test(m[4]) }));
  const store = { proposals: {}, reviews: {} }, overrides = [], published = [], asked = [], submitted = [];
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
  // The app's own submit, which the review script wraps: what it saw is recorded.
  win.submitForApproval = () => { submitted.push(clone(fbObj)); };
  const document = fakeDocument();
  const user = editor ? { uid: 'ed1', email: 'editor@example.com' } : { uid: 'owner', email: 'owner@example.com', isOwner: true };
  const fbObj = editor ? { user, isOwner: false, editing: true, baseState: clone(editor.base) } : { user, isOwner: true, editing: false };
  new Function('window', 'document', 'firebase', 'FIREBASE_ON', 'fb', 'LANES', 'BRAND_CONFIG', 'state', 'fbClone', 'guardedPublish', 'confirm',
    uiSrc)(win, document, { firestore }, true, fbObj, LANES, { themes }, clone(editor ? editor.state : live), clone,
    (...a) => win.guardedPublish(...a), (msg) => { asked.push(msg); return false; });
  return { win, published, overrides, asked, modals: document.modals, submitted, store, fb: fbObj };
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
t('fixture: judged as new work, the old event is refused for its Consulting tag', whole.includes(OLD_EVENT + ' Tag outside the taxonomy'));
t('fixture: the post published with an empty tagline passes the current rules as it stands', !whole.some((b) => b.startsWith(T6_DAY)));
t('fixture: the water lane post passes the current rules as it stands', !whole.some((b) => b.startsWith(WATER_DAY)));
t('fixture: a clean post alone raises no block', blocksIn(pg.win.U1GateUI.evaluate(Object.assign(emptyBoard(), { slotOverrides: { '2026-12-03': post(CLEAN) } }))).length === 0);

// ---- 3 December: a clean draft published over a board that holds old posts ----
const cleanDraft = liveBoard(); cleanDraft.slotOverrides['2026-12-03'] = post(CLEAN);
let res = await outcome(pg.win.U1GateUI.publishPerPost(cleanDraft, 'published from proposal by editor', null, 'editor@example.com', null)); await settle();
t('a clean draft publishes with no modal', res.ok && pg.modals.length === 0 && pg.published.length === 1);
t('the new post is live', !!pg.published[0] && !!pg.published[0].slotOverrides['2026-12-03']);
t('the old posts are still live, untouched', !!pg.published[0] && JSON.stringify(pg.published[0].slotOverrides[OLD_MAIN]) === JSON.stringify(liveBoard().slotOverrides[OLD_MAIN])
  && JSON.stringify(pg.published[0].lanes.consulting.posts) === JSON.stringify(liveBoard().lanes.consulting.posts)
  && JSON.stringify(pg.published[0].triggeredEvents) === JSON.stringify(liveBoard().triggeredEvents));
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
t('the modal names the post the restore brings in', html(pg.modals[0]).includes(shown('2026-12-05')) && /Banned tag/.test(html(pg.modals[0])));
t('the modal does not show the date of any old post', !html(pg.modals[0]).includes(shown(OLD_MAIN)) && !html(pg.modals[0]).includes(shown(OLD_LANE))
  && !html(pg.modals[0]).includes(shown(OLD_EVENT)));
t('the modal does not list the old posts the restore leaves alone', !/Division tag missing/.test(html(pg.modals[0])) && !/#Consulting/.test(html(pg.modals[0])));
t('the modal counts one thing to fix', /Not published\. 1 thing to fix first\./.test(html(pg.modals[0])));
press(pg.modals[0], 'close'); await settle();
t('Back closes the modal, publishes nothing and records no override', !!pg.modals[0] && pg.modals[0].removed === true && (await pending).e === UNANSWERED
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
t('an old U1 Main post that comes through edited is judged', pg.modals.length === 1 && /Tag outside the taxonomy/.test(html(pg.modals[0])));
t('and the untouched old lane post beside it is not', !/Division tag missing/.test(html(pg.modals[0])));
press(pg.modals[0], 'close');

pg = makePage({ live: liveBoard() });
const laneEdited = liveBoard(); laneEdited.lanes.consulting.posts[0].trustLine = 'Responsibility';
pending = outcome(pg.win.guardedPublish(laneEdited, 143, 'restored from v120')); await settle();
t('an old lane post that comes through edited is judged', pg.modals.length === 1 && /Division tag missing/.test(html(pg.modals[0])));
t('and the untouched old U1 Main post beside it is not', !/Tag outside the taxonomy/.test(html(pg.modals[0])));
press(pg.modals[0], 'close');

for (const [what, change] of [['its visual', (p) => { p.image = IMG.replace('a.png', 'b.png'); }], ['its declared tagline', (p) => { p.tagline = 'From paper to field.'; }]]) {
  pg = makePage({ live: liveBoard() });
  const st = liveBoard(); change(st.slotOverrides[OLD_MAIN]);
  pending = outcome(pg.win.guardedPublish(st, 143, 'restored from v120')); await settle();
  t('an old post that comes through with ' + what + ' changed is judged', pg.modals.length === 1 && /Tag outside the taxonomy/.test(html(pg.modals[0])));
  press(pg.modals[0], 'close');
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
  && /Tag outside the taxonomy/.test(html(pg.modals[0])) && /Division tag missing/.test(html(pg.modals[0])));
press(pg.modals[0], 'close'); await settle();
t('and Back still publishes nothing', (await pending).e === UNANSWERED && pg.published.length === 0);

// ---- a gate that cannot run still refuses, as before ----
pg = makePage({ live: liveBoard() });
pg.win.U1Gate.checkPost = () => { throw new Error('boom'); };
res = await outcome(Promise.resolve().then(() => pg.win.guardedPublish(restoreBad, 143, 'restored from v140'))); await settle();
t('a gate that throws asks before anything, and a no publishes nothing', pg.asked.length === 1 && /UNCHECKED/.test(pg.asked[0])
  && !res.ok && /gate error/.test(res.e) && pg.published.length === 0 && pg.modals.length === 0);

// ---- every stored field: a restore that differs from live anywhere is judged ----
const names = (modal, iso) => html(modal).includes(shown(iso));
const says = (modal, re) => re.test(html(modal));
const ALL_OLD = [OLD_MAIN, OLD_LANE, OLD_EVENT];
const noneOf = (modal, dates) => dates.every((d) => !names(modal, d));
async function restore(live, candidate) {
  const p = makePage({ live });
  const pend = outcome(p.win.guardedPublish(candidate, 143, 'restored from v120')); await settle();
  return { p, pend, modal: p.modals[0] || null };
}
const shut = async (r) => { press(r.modal, 'close'); await settle(); };
const changed = (fn) => { const c = liveBoard(); fn(c); return c; };

// The three restores a Second Reader got through the first version of this check. Each changes
// something the gate reads and a writer never types.
let r = await restore(liveBoard(), changed((c) => { c.slotOverrides[T6_DAY].imageMeta = VIDEO_LONG; }));
t('a restore that only swaps an over-long video onto a U1 Main post stops at the modal', r.p.published.length === 0
  && names(r.modal, T6_DAY) && says(r.modal, /Video is longer than we allow/) && noneOf(r.modal, ALL_OLD));
await shut(r);
r = await restore(liveBoard(), changed((c) => { c.lanes.water.posts[0].imageMeta = VIDEO_SMALL; }));
t('a restore that only swaps a too-small video onto a lane post stops at the modal', r.p.published.length === 0
  && names(r.modal, WATER_DAY) && says(r.modal, /Video is below the feed minimum/) && noneOf(r.modal, ALL_OLD));
await shut(r);
r = await restore(liveBoard(), changed((c) => { delete c.slotOverrides[T6_DAY].tagline; }));
t('a restore that only drops an empty tagline, so the theme line applies, stops at the modal', r.p.published.length === 0
  && names(r.modal, T6_DAY) && says(r.modal, /Body-activation missing/) && noneOf(r.modal, ALL_OLD));
await shut(r);

// Each stored field of an old post, changed alone. The retired tag stays in every one, so the post
// is refused the moment it is judged; the case fails if the change is not noticed.
const MAIN_FIELDS = [
  ['note', (o) => { o.note = 'A different body for the same slot, with the same tags. ' + SIG + ' ' + CONSULTING_MAIN; }],
  ['spacing in the note', (o) => { o.note = o.note.replace(SIG + ' ', SIG + '\n\n'); }],
  ['trustLine', (o) => { o.trustLine = 'Responsibility'; }],
  ['themeId', (o) => { o.themeId = 't1'; }],
  ['tagline', (o) => { o.tagline = 'From paper to field.'; }],
  ['image', (o) => { o.image = IMG.replace('a.png', 'b.png'); }],
  ['imageMeta', (o) => { o.imageMeta = { w: 1300, h: 800 }; }],
  ['altText, a field no rule reads today', (o) => { o.altText = 'Crew at the pole'; }]];
const LANE_FIELDS = [
  ['date', (o) => { o.date = '2026-08-27'; }, '2026-08-27'],
  ['note', (o) => { o.note = 'A different body for the same lane slot. ' + SIG + ' ' + CONSULTING_LANE; }],
  ['trustLine', (o) => { o.trustLine = 'Responsibility'; }],
  ['tagline', (o) => { o.tagline = 'From paper to field.'; }],
  ['image', (o) => { o.image = IMG.replace('a.png', 'b.png'); }],
  ['imageMeta', (o) => { o.imageMeta = { w: 1300, h: 800 }; }],
  ['category', (o) => { o.category = 'project'; }]];
for (const [unit, iso, pick, fields] of [
  ['U1 Main post', OLD_MAIN, (c) => c.slotOverrides[OLD_MAIN], MAIN_FIELDS],
  ['event', OLD_EVENT, (c) => c.triggeredEvents[0], MAIN_FIELDS],
  ['lane post', OLD_LANE, (c) => c.lanes.consulting.posts[0], LANE_FIELDS]]) {
  for (const [field, change, movedTo] of fields) {
    r = await restore(liveBoard(), changed((c) => { change(pick(c)); }));
    t('an old ' + unit + ' restored with only its ' + field + ' changed is judged, and the old posts beside it are not',
      r.p.published.length === 0 && names(r.modal, movedTo || iso) && noneOf(r.modal, ALL_OLD.filter((d) => d !== iso)));
    await shut(r);
  }
}

// A skipped slot is not a post. A restore that brings it back into play is adding one.
const parked = changed((c) => { c.slotOverrides['2026-12-08'] = Object.assign(post(BANNED), { skipped: true }); });
r = await restore(parked, (() => { const c = clone(parked); delete c.slotOverrides['2026-12-08'].skipped; return c; })());
t('a skipped slot that a restore un-skips is judged', r.p.published.length === 0 && names(r.modal, '2026-12-08')
  && says(r.modal, /Banned tag/) && noneOf(r.modal, ALL_OLD));
await shut(r);

// The same post on another lane is a different post: it is judged against that lane's rules.
r = await restore(liveBoard(), changed((c) => { c.lanes.water.posts.push(c.lanes.consulting.posts.pop()); }));
t('an old lane post that a restore moves to another lane is judged', r.p.published.length === 0 && names(r.modal, OLD_LANE)
  && noneOf(r.modal, [OLD_MAIN, OLD_EVENT]));
await shut(r);

// Untouched means the same content, in whatever order the store hands the fields back.
const reorder = (o) => Array.isArray(o) ? o.map(reorder)
  : (o && typeof o === 'object') ? Object.fromEntries(Object.keys(o).reverse().map((k) => [k, reorder(o[k])])) : o;
t('fixture: the reordered calendar is a different string and the same content', JSON.stringify(reorder(liveBoard())) !== JSON.stringify(liveBoard())
  && JSON.stringify(reorder(reorder(liveBoard()))) === JSON.stringify(liveBoard()));
r = await restore(liveBoard(), reorder(liveBoard()));
t('the live calendar with every field in another order publishes with no modal', r.modal === null && r.p.published.length === 1 && (await r.pend).ok);

// The old event, lane post and main post all come through a restore that adds one clean post.
r = await restore(liveBoard(), changed((c) => { c.slotOverrides['2026-12-03'] = post(CLEAN); }));
t('a restore that adds one clean post goes through with every old post untouched', r.modal === null && r.p.published.length === 1
  && (await r.pend).ok && r.p.overrides.length === 0);

// A lane post that cannot be matched to its live copy is judged every time.
const noId = changed((c) => { delete c.lanes.consulting.posts[0].id; });
r = await restore(noId, clone(noId));
t('a lane post with no id is judged even when the restore leaves it alone', r.p.published.length === 0 && names(r.modal, OLD_LANE)
  && noneOf(r.modal, [OLD_MAIN, OLD_EVENT]));
await shut(r);
const twin = changed((c) => { c.lanes.consulting.posts.push(lanePost('c1', '2026-08-28', CONSULTING_LANE, 'A second post saved under the same id. ' + SIG + ' ')); });
r = await restore(twin, clone(twin));
t('two lane posts under one id are both judged even when the restore leaves them alone', r.p.published.length === 0
  && names(r.modal, OLD_LANE) && names(r.modal, '2026-08-28') && noneOf(r.modal, [OLD_MAIN, OLD_EVENT]));
await shut(r);

// ---- the submit gate keeps its own rule ----
// An editor's submit skips a post that is identical to the calendar that editor started from, so
// a submit blocks only on that editor's own work (2026-08-18). That comparison is the writer's
// fields, and it is a different one from the publish check above on purpose. Until these cases no
// suite held it: every one of its fields could be dropped and nothing failed.
pg = makePage({ live: liveBoard() });
const atSubmit = (st) => blocksIn(pg.win.U1GateUI.evaluate(st, liveBoard()));
const about = (blocks, iso) => blocks.some((b) => b.startsWith(iso + ' '));
t('submit: a draft identical to where the editor started raises no block, old posts and all', atSubmit(liveBoard()).length === 0);
for (const [unit, iso, pick, fields] of [
  ['U1 Main post', OLD_MAIN, (c) => c.slotOverrides[OLD_MAIN], MAIN_FIELDS.slice(0, 1).concat(MAIN_FIELDS.slice(2, 6))],
  ['event', OLD_EVENT, (c) => c.triggeredEvents[0], MAIN_FIELDS.slice(0, 1).concat(MAIN_FIELDS.slice(2, 6))],
  ['lane post', OLD_LANE, (c) => c.lanes.consulting.posts[0], LANE_FIELDS.filter((f) => f[0] !== 'imageMeta')]]) {
  for (const [field, change, movedTo] of fields) {
    const got = atSubmit(changed((c) => { change(pick(c)); }));
    t('submit: an editor who changes only the ' + field + ' of an old ' + unit + ' is held on that post and no other',
      about(got, movedTo || iso) && ALL_OLD.filter((d) => d !== iso).every((d) => !about(got, d)));
  }
}
const movedAtSubmit = atSubmit(changed((c) => { c.lanes.water.posts.push(c.lanes.consulting.posts.pop()); }));
t('submit: an editor who moves an old lane post to another lane is held on it', about(movedAtSubmit, OLD_LANE)
  && !about(movedAtSubmit, OLD_MAIN) && !about(movedAtSubmit, OLD_EVENT));

// ---- the submit button ----
// The cases above call the gate's evaluate with a base, which holds the rule and not the wiring.
// A second review on 4 December changed the one line in the submit wrapper that hands the editor's
// starting calendar to the gate, and every suite still passed while a real unchanged draft came
// back "14 things to fix first". These press the button the editor presses.
{
  const withPost = (iso, tags) => { const s = liveBoard(); s.slotOverrides[iso] = post(tags); return s; };
  let ep = makePage({ live: liveBoard(), editor: { state: withPost('2026-12-03', CLEAN), base: liveBoard() } });
  ep.win.submitForApproval(); await settle();
  // The post raises a warning, so the editor gets the after-submit note. It must hold nothing back
  // and say nothing about the old posts.
  const note1 = html(ep.modals[0]);
  t('submit button: a clean post added beside the old posts goes in', ep.submitted.length === 1);
  t('submit button: the note after it blocks nothing and names only the new post', /Nothing here blocked it/.test(note1)
    && !/BLOCK/.test(note1) && note1.includes(shown('2026-12-03')) && ![OLD_MAIN, OLD_LANE, OLD_EVENT].some((d) => note1.includes(shown(d))));
  t('submit button: the draft is stamped clean before the app writes it', ep.submitted.length === 1 && ep.submitted[0].l1 === 'clean');
  t('submit button: the stage stamp on the draft says clean', !!ep.store.proposals.ed1 && ep.store.proposals.ed1.l1 === 'clean');
  t('submit button: the review list it writes holds no block', !!ep.store.reviews.auto_ed1 && ep.store.reviews.auto_ed1.counts && ep.store.reviews.auto_ed1.counts.block === 0);

  ep = makePage({ live: liveBoard(), editor: { state: liveBoard(), base: liveBoard() } });
  ep.win.submitForApproval(); await settle();
  t('submit button: a draft identical to where the editor started goes in, old posts and all', ep.modals.length === 0 && ep.submitted.length === 1 && ep.submitted[0].l1 === 'clean');

  ep = makePage({ live: liveBoard(), editor: { state: withPost('2026-12-04', BANNED), base: liveBoard() } });
  ep.win.submitForApproval(); await settle();
  const said = html(ep.modals[0]);
  t('submit button: a banned tag the editor added stops the submit', ep.modals.length === 1 && ep.submitted.length === 0);
  t('submit button: the modal names the editor\'s own post', said.includes(shown('2026-12-04')));
  t('submit button: the modal names none of the old posts', ![OLD_MAIN, OLD_LANE, OLD_EVENT].some((d) => said.includes(shown(d))));

  // The editor's starting calendar, not live, is what the gate skips against. An editor working
  // from an older start carries the old posts as they were; if the owner has since changed one of
  // them on live, that post is still not this editor's work and must not hold their submit.
  const liveNow = liveBoard(); liveNow.slotOverrides[OLD_MAIN] = post(CLEAN);
  ep = makePage({ live: liveNow, editor: { state: withPost('2026-12-05', CLEAN), base: liveBoard() } });
  ep.win.submitForApproval(); await settle();
  const said2 = html(ep.modals[0]);
  t('submit button: a post the owner changed on live since the editor started does not hold the editor', ep.submitted.length === 1
    && !/BLOCK/.test(said2) && !said2.includes(shown(OLD_MAIN)));
}

// ---- no edit is lost ----
// Until 4 December 2026 the per-post publish compared only what a writer types. A lane post's
// visual, date, tagline or category changed on its own, a slot's division, an event's type, or a
// visual's size read as no change. Nothing was published for it, and with nothing else held the
// draft was deleted, so the edit was gone and nobody was told. The rule now: every change an editor
// makes either goes live or stays in their draft. These run the owner's Publish on a submitted draft.
{
  const stable = (v) => Array.isArray(v) ? '[' + v.map(stable).join(',') + ']'
    : (v && typeof v === 'object') ? '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}' : JSON.stringify(v === undefined ? null : v);
  const IMG2 = IMG.replace('a.png', 'b.png');
  const slot = (iso) => (st) => st.slotOverrides[iso];
  const ev = (st) => st.triggeredEvents.find((e) => e.id === 'ev1');
  const lane = (laneId, id) => (st) => st.lanes[laneId].posts.find((p) => p.id === id);
  // [what, which post, the change, expected]: 'live' for a post the rules pass, 'held' for one
  // they refuse, 'kept' where either is right as long as the edit survives.
  const CASES = [
    ['a U1 Main post\'s visual size alone', slot(T6_DAY), (o) => { o.imageMeta = { w: 1300, h: 900 }; }, 'live'],
    ['a U1 Main post\'s division alone', slot(T6_DAY), (o) => { o.divisionId = 'water'; }, 'live'],
    ['a lane post\'s visual alone', lane('water', 'w1'), (o) => { o.image = IMG2; }, 'live'],
    ['a lane post\'s date alone', lane('water', 'w1'), (o) => { o.date = '2026-11-13'; }, 'live'],
    ['a lane post\'s category alone', lane('water', 'w1'), (o) => { o.category = 'project'; }, 'live'],
    ['a lane post\'s visual size alone', lane('water', 'w1'), (o) => { o.imageMeta = { w: 1300, h: 900 }; }, 'live'],
    ['a lane post\'s tagline alone', lane('water', 'w1'), (o) => { o.tagline = ''; }, 'kept'],
    ['an event\'s type alone', ev, (o) => { o.subtype = 'culture'; }, 'kept'],
    ['an old U1 Main post\'s visual size alone', slot(OLD_MAIN), (o) => { o.imageMeta = { w: 1300, h: 900 }; }, 'held'],
    ['an old event\'s visual size alone', ev, (o) => { o.imageMeta = { w: 1300, h: 900 }; }, 'held'],
    ['an old lane post\'s visual alone', lane('consulting', 'c1'), (o) => { o.image = IMG2; }, 'held'],
    ['an old lane post\'s date alone', lane('consulting', 'c1'), (o) => { o.date = '2026-08-27'; }, 'held'],
  ];
  for (const [what, pick, change, expected] of CASES) {
    const draft = liveBoard(); change(pick(draft));
    const pp = makePage({ live: liveBoard() });
    pp.store.proposals.ed1 = { state: clone(draft), baseState: liveBoard(), submitted: true, l1: 'clean' };
    const r = await outcome(pp.win.U1GateUI.publishPerPost(clone(draft), 'published from proposal by editor', 'ed1', 'editor@example.com', null)); await settle();
    const nowLive = pp.published.length ? pp.published[pp.published.length - 1] : liveBoard();
    const kept = pp.store.proposals.ed1;
    const reached = stable(pick(nowLive) || null) === stable(pick(draft));
    const inDraft = !!kept && !!kept.state && stable(pick(kept.state) || null) === stable(pick(draft));
    t('no edit is lost: ' + what + ' either goes live or stays in the draft', r.ok && (reached || inDraft));
    if (expected === 'live') t('no edit is lost: ' + what + ', on a post the rules pass, goes live and the draft closes', reached && !kept && pp.modals.length === 0);
    if (expected === 'held') t('no edit is lost: ' + what + ', on a post the rules refuse, is held in the draft and not published', !reached && inDraft && kept.l1 === 'blocked');
  }

  // The same at submit: the editor's own starting calendar is compared whole, so a change to a
  // post's visual size alone is that editor's work and is judged. The old submit comparison read
  // the visual itself but not its size, and on a U1 Main post not its division either.
  const withLane = (laneId, id, fn) => { const st = liveBoard(); fn(st.lanes[laneId].posts.find((p) => p.id === id)); return st; };
  let sp = makePage({ live: liveBoard(), editor: { state: withLane('consulting', 'c1', (o) => { o.imageMeta = { w: 1300, h: 900 }; }), base: liveBoard() } });
  sp.win.submitForApproval(); await settle();
  t('submit button: a new visual size on an old lane post the rules refuse is judged, and stops the submit on that post',
    sp.submitted.length === 0 && html(sp.modals[0]).includes(shown(OLD_LANE)) && !html(sp.modals[0]).includes(shown(OLD_MAIN)));
  const mainSize = liveBoard(); mainSize.slotOverrides[OLD_MAIN].imageMeta = { w: 1300, h: 900 };
  sp = makePage({ live: liveBoard(), editor: { state: mainSize, base: liveBoard() } });
  sp.win.submitForApproval(); await settle();
  t('submit button: a new visual size on an old U1 Main post the rules refuse is judged, and stops the submit on that post',
    sp.submitted.length === 0 && html(sp.modals[0]).includes(shown(OLD_MAIN)) && !html(sp.modals[0]).includes(shown(OLD_LANE)));
  const mainDiv = liveBoard(); mainDiv.slotOverrides[T6_DAY].divisionId = 'water';
  sp = makePage({ live: liveBoard(), editor: { state: mainDiv, base: liveBoard() } });
  sp.win.submitForApproval(); await settle();
  t('submit button: a new division on a U1 Main post the rules pass goes in', sp.submitted.length === 1 && sp.submitted[0].l1 === 'clean');
}

// ---- a held move stays where it was ----
// An event's key carries its date and a lane post's key carries its lane, so a move is a removal
// plus an addition under the same id. Until 8 December 2026 the removal always went through, so
// when the addition was held the post left live altogether: an event moved to a date with a
// problem on it vanished from the calendar. A review of 6018ad8 found it on 5 December; the page
// served before then did the same.
{
  const evAt = (st, id) => st.triggeredEvents.filter((e) => e.id === id).map((e) => e.date);
  const laneOf = (st, id) => Object.keys(st.lanes).filter((l) => (st.lanes[l].posts || []).some((p) => p.id === id));
  const publishDraft = async (live, draft) => {
    const pp = makePage({ live });
    pp.store.proposals.ed1 = { state: clone(draft), baseState: clone(live), submitted: true, l1: 'clean' };
    const r = await outcome(pp.win.U1GateUI.publishPerPost(clone(draft), 'published from proposal by editor', 'ed1', 'editor@example.com', null)); await settle();
    return { r, pp, now: pp.published.length ? pp.published[pp.published.length - 1] : clone(live) };
  };
  const withClean = () => { const s = liveBoard(); s.triggeredEvents.push(Object.assign({ id: 'ev2', date: '2026-11-20' }, post(CLEAN))); return s; };

  // An old event moved to a new date. At its new date the rules refuse it, so the move is held.
  let live = liveBoard(), draft = liveBoard();
  draft.triggeredEvents[0].date = '2026-12-15';
  let x = await publishDraft(live, draft);
  t('held move: an event moved to a date the rules refuse stays live on its old date', JSON.stringify(evAt(x.now, 'ev1')) === JSON.stringify([OLD_EVENT]));
  t('held move: the move is held in the editor\'s draft, at the new date', !!x.pp.store.proposals.ed1 && JSON.stringify(evAt(x.pp.store.proposals.ed1.state, 'ev1')) === JSON.stringify(['2026-12-15']));
  t('held move: nothing is counted as published', x.r.ok && x.r.v.publishedCount === 0 && x.r.v.held.length === 1);

  // A clean event moved. Both halves pass, so it moves.
  live = withClean(); draft = withClean();
  draft.triggeredEvents.find((e) => e.id === 'ev2').date = '2026-12-16';
  x = await publishDraft(live, draft);
  t('move: an event the rules pass moves to its new date, once', JSON.stringify(evAt(x.now, 'ev2')) === JSON.stringify(['2026-12-16']) && !x.pp.store.proposals.ed1);
  t('move: a move that goes through counts as one published change', x.r.ok && x.r.v.publishedCount === 1);

  // A held move next to a clean change: the clean change goes live and counts, the move counts nothing.
  live = liveBoard(); draft = liveBoard();
  draft.triggeredEvents[0].date = '2026-12-15';
  draft.slotOverrides['2026-12-03'] = post(CLEAN);
  x = await publishDraft(live, draft);
  t('held move beside a clean post: the clean post goes live, the event stays on its old date', !!x.now.slotOverrides['2026-12-03']
    && JSON.stringify(evAt(x.now, 'ev1')) === JSON.stringify([OLD_EVENT]));
  t('held move beside a clean post: one change is counted as published, one as held', x.r.ok && x.r.v.publishedCount === 1 && x.r.v.held.length === 1);

  // A deletion is still a deletion, even of a post the rules would refuse today.
  live = liveBoard(); draft = liveBoard();
  draft.triggeredEvents = draft.triggeredEvents.filter((e) => e.id !== 'ev1');
  x = await publishDraft(live, draft);
  t('deletion: an event the editor deleted leaves live', evAt(x.now, 'ev1').length === 0 && !x.pp.store.proposals.ed1);

  // A lane post moved to another lane, refused there: it stays where it was.
  live = liveBoard(); draft = liveBoard();
  draft.lanes.water.posts.push(draft.lanes.consulting.posts.pop());
  x = await publishDraft(live, draft);
  t('held move: a lane post moved to a lane where the rules refuse it stays in its old lane', JSON.stringify(laneOf(x.now, 'c1')) === JSON.stringify(['consulting']));
  t('held move: the lane move is held in the editor\'s draft', !!x.pp.store.proposals.ed1 && JSON.stringify(laneOf(x.pp.store.proposals.ed1.state, 'c1')) === JSON.stringify(['water']));

  // A lane post moved, with its tags made right for the new lane: it moves.
  live = liveBoard(); draft = liveBoard();
  const w = draft.lanes.water.posts.pop();
  w.note = WATER_BODY.replace('relined the trunk main under the river crossing', 'pulled new fiber under the river crossing') + '#UtilitiesOne #Wireline';
  draft.lanes.wireline.posts.push(w);
  x = await publishDraft(live, draft);
  t('move: a lane post the rules pass in its new lane moves there', JSON.stringify(laneOf(x.now, 'w1')) === JSON.stringify(['wireline']));

  // Only the same kind of post can be a move. An event deleted while a lane post that happens to
  // carry the same id is held is a deletion, and goes through.
  live = liveBoard(); draft = liveBoard();
  draft.triggeredEvents = draft.triggeredEvents.filter((e) => e.id !== 'ev1');
  draft.lanes.water.posts.push(lanePost('ev1', WATER_DAY, CONSULTING_LANE));
  x = await publishDraft(live, draft);
  t('a deleted event is not kept back by a held lane post that shares its id', evAt(x.now, 'ev1').length === 0);
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
