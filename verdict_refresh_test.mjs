// A saved verdict follows the rulebook.
//
// On 2 December 2026 the ban on #Engineering was lifted and deployed, and the
// Review Feedback panel went on showing "BLOCK Banned tag" on the post it had
// been lifted for. The gate was right. The panel was reading a list saved 35
// minutes before the deploy, and nothing refreshed a saved list when the rules
// changed, so a reload showed the same block again. A second hole sat behind
// it: a publish that held nothing deleted the draft and left its old list on
// screen, for posts that were by then live.
//
// The fixtures are that day's real case: a U1 Main post tagged
// #UtilitiesOne #Engineering #Overdeliver, a saved list from rulebook
// 2026-11-23 holding one block, and a page running the rulebook that lifted it.
//
// The refresh takes every outside thing as an argument, so this suite runs the
// exact function the page runs, against a fake store. Pure node, no Firebase.
// Run: node verdict_refresh_test.mjs
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const here = dirname(fileURLToPath(import.meta.url));
const src = (f) => readFileSync(join(here, f), 'utf8');
const load = (f) => { const w = {}; new Function('window', src(f))(w); return w; };
const Gate = load('u1_gate.js').U1Gate, Scope = load('u1_scope.js').U1Scope;
// Loaded the way silent_failure_test loads it: no document, no firebase.
const ui = {};
new Function('window', 'document', 'firebase', src('u1_review_ui.js'))(ui, undefined, undefined);
const V = ui.U1Verdict;

let pass = 0, fail = 0;
function t(name, cond) { if (cond) { pass++; console.log('PASS  ' + name); } else { fail++; console.log('FAIL  ' + name); } }

const NOW = Gate.RULES_VERSION, BEFORE = '2026-11-23';
const SIG = "We don't overpromise. We overdeliver.";
const IMG = 'https://firebasestorage.googleapis.com/v0/b/u1-calendar.firebasestorage.app/o/post-images%2Ft%2Fa.png?alt=media';
const THEME = 'From Financed Paper to Delivered Field';
const post = (tags) => ({ note: 'Our engineers took the route from paper to a buildable plan. ' + SIG + ' ' + tags,
  trustLine: 'Teamwork', themeId: 't5', image: IMG, imageMeta: { w: 1200, h: 800 } });
const LIVE = { slotOverrides: {}, triggeredEvents: [], lanes: {} };
const draftOf = (tags, extra) => Object.assign({
  email: 'editor@example.com', l1: 'blocked', l1Rules: BEFORE, submitted: false, updatedAt: { seconds: 1000 },
  state: { slotOverrides: { '2026-12-02': post(tags) }, triggeredEvents: [], lanes: {} } }, extra || {});

// The draft judged change by change with the real gate, as the page does it.
function judge(d) {
  const changes = Scope.diffAgainstLive(d.state, LIVE);
  const verdicts = changes.map((c) => {
    if (c.removed) return { key: c.key, date: c.date, pass: true, removed: true, items: [] };
    const o = c.candidate.obj;
    const items = Gate.checkPost({ date: c.date, themeId: o.themeId, themeName: THEME, tagline: 'From paper to field.',
      bodyActivationRequired: false, text: o.note, trustLine: o.trustLine, image: o.image, imageMeta: o.imageMeta });
    return { key: c.key, date: c.date, pass: !items.some((i) => i.level === 'BLOCK'), removed: false, items };
  });
  return V.resultFromVerdicts(verdicts, changes.map(() => THEME));
}
// A saved list in the shape the page stores, built from a result.
const savedFrom = (res, over) => Object.assign({
  toUid: 'ed1', toEmail: 'editor@example.com', reviewer: 'auto', rulesVersion: BEFORE, read: true,
  items: res.groups.map((g) => ({ date: g.date, theme: g.theme, legacy: !!g.legacy,
    findings: g.items.map((i) => ({ level: i.level, rule: i.rule, why: i.why, change: i.change, quote: i.quote || '', done: false })) })) },
  over || {});
// What rulebook 2026-11-23 saved for the real post at 17:12Z on 2 December.
const OLD_LIST = { toUid: 'ed1', toEmail: 'editor@example.com', reviewer: 'auto', rulesVersion: BEFORE, read: true,
  items: [{ date: '2026-12-02', theme: THEME, legacy: false,
    findings: [{ level: 'BLOCK', rule: 'Banned tag', why: '#Engineering is a generic catch-all or a legacy-category tag.',
                 change: 'Replace with a work-type tag that actually fits.', quote: '#Engineering', done: false }] }] };

function world(opts) {
  const o = Object.assign({ current: NOW, liveReady: true, isOwner: true, myUid: 'owner', review: null, judge }, opts || {});
  const w = { lists: [], stamps: [], review: o.review, tried: {}, known: {} };
  w.io = { current: o.current, liveReady: o.liveReady, isOwner: o.isOwner, myUid: o.myUid, tried: w.tried, known: w.known,
    getReview: async () => w.review, judge: o.judge,
    writeReview: (uid, email, res, carry) => { w.lists.push({ uid, email, res, carry }); },
    stamp: (uid, patch) => { w.stamps.push({ uid, patch }); } };
  return w;
}
const ENG = '#UtilitiesOne #Engineering #Overdeliver';

// ---- the case that started this ----
t('fixture: today\'s rulebook passes the real post', judge(draftOf(ENG)).blocks === 0);
let w = world({ review: OLD_LIST });
let said = await V.refreshWith(w.io, 'ed1', draftOf(ENG));
t('a list saved under the old rulebook is judged again on load', /^refreshed: clean/.test(said));
t('the saved list is rewritten once', w.lists.length === 1);
t('the rewritten list holds no block', w.lists[0].res.blocks === 0 && w.lists[0].res.canSubmit === true);
t('and no Banned tag finding at all',
  !w.lists[0].res.groups.some((g) => g.items.some((i) => i.rule === 'Banned tag')));
t('it is addressed to the editor, not to whoever opened the page', w.lists[0].uid === 'ed1' && w.lists[0].email === 'editor@example.com');
t('a list that changed is unread, so its owner sees the block has gone', w.lists[0].carry.read === false);
t('a background re-check fails quietly', w.lists[0].carry.quiet === true);
t('the stamp follows: clean, under the rulebook the page runs',
  w.stamps.length === 1 && w.stamps[0].patch.l1 === 'clean' && w.stamps[0].patch.l1Rules === NOW);

// ---- it does this once, not on every render ----
said = await V.refreshWith(w.io, 'ed1', draftOf(ENG));
t('the same draft is not judged twice in one page load', /^skip/.test(said) && w.lists.length === 1 && w.stamps.length === 1);
w.review = savedFrom(judge(draftOf(ENG)), { rulesVersion: NOW });
said = await V.refreshWith(w.io, 'ed1', draftOf(ENG, { l1: 'clean', l1Rules: NOW }));
t('once the stamp carries today\'s rulebook nothing more is written', said === 'skip: already current' && w.lists.length === 1);

// ---- a verdict only moves forward ----
w = world({ current: BEFORE, review: savedFrom(judge(draftOf(ENG)), { rulesVersion: NOW }) });
said = await V.refreshWith(w.io, 'ed1', draftOf(ENG, { l1: 'clean', l1Rules: NOW }));
t('a tab on an older rulebook never rewrites a newer stamp', /newer rulebook/.test(said) && !w.lists.length && !w.stamps.length);
w = world({ current: BEFORE, review: savedFrom(judge(draftOf(ENG)), { rulesVersion: NOW }) });
said = await V.refreshWith(w.io, 'ed1', draftOf(ENG, { l1Rules: '2026-10-07' }));
t('nor a newer list, even where the stamp is older than both', /newer rulebook/.test(said) && !w.lists.length && !w.stamps.length);
// The stamp guard on its own: a stamp from a newer rulebook than the page, over a list from an older
// one. Without the guard the page would re-judge with its middle rulebook and move the stamp backward.
w = world({ current: '2026-12-02', review: OLD_LIST });
said = await V.refreshWith(w.io, 'ed1', draftOf(ENG, { l1: 'clean', l1Rules: '2026-12-05' }));
t('a stamp from a newer rulebook is never moved backward, even over an older list',
  /stamped by a newer rulebook/.test(said) && !w.lists.length && !w.stamps.length);
t('the version order is by date as text', V.rulesOlder('2026-11-23', '2026-12-02') && !V.rulesOlder('2026-12-02', '2026-12-02')
  && V.rulesNewer('2026-12-02', '2026-11-23') && !V.rulesOlder('', '2026-12-02') && !V.rulesOlder('2026-11-23', ''));

// ---- it never judges against a calendar that has not loaded ----
w = world({ liveReady: false, review: OLD_LIST });
said = await V.refreshWith(w.io, 'ed1', draftOf(ENG));
t('before live arrives nothing is judged or written', /live calendar not loaded/.test(said) && !w.lists.length && !w.stamps.length);
w.io.liveReady = true;
said = await V.refreshWith(w.io, 'ed1', draftOf(ENG));
t('and the next render after live lands does the work', /^refreshed/.test(said) && w.lists.length === 1);

// ---- a block that still stands stays a block ----
const BAD = '#UtilitiesOne #Construction #Overdeliver';
const badRes = judge(draftOf(BAD));
t('fixture: #Construction is still banned', badRes.blocks >= 1);
const ticked = savedFrom(badRes);
ticked.items.forEach((g) => g.findings.forEach((f) => { if (f.rule === 'Banned tag') f.done = true; }));
w = world({ review: ticked });
said = await V.refreshWith(w.io, 'ed1', draftOf(BAD));
t('a draft the new rules still block is restamped blocked', said === 'refreshed: blocked, same list'
  && w.stamps[0].patch.l1 === 'blocked' && w.stamps[0].patch.l1Rules === NOW);
t('a tick on a finding that still stands is carried over',
  w.lists[0].carry.done['2026-12-02|' + THEME + '|Banned tag'] === true);
t('a list that did not change keeps its read flag', w.lists[0].carry.read === true);

// ---- whose page may do what ----
w = world({ isOwner: false, myUid: 'ed1', review: ticked });
said = await V.refreshWith(w.io, 'ed1', draftOf(BAD, { submitted: true }));
t('an editor\'s page rewrites the editor\'s own list', w.lists.length === 1);
t('but leaves a submitted-and-blocked stamp to the owner, which the server would refuse', w.stamps.length === 0);
w = world({ isOwner: false, myUid: 'ed1', review: OLD_LIST });
said = await V.refreshWith(w.io, 'ed1', draftOf(ENG));
t('an editor\'s page may stamp its own draft clean', w.stamps.length === 1 && w.stamps[0].patch.l1 === 'clean');
w = world({ isOwner: false, myUid: 'someone-else', review: OLD_LIST });
said = await V.refreshWith(w.io, 'ed1', draftOf(ENG));
t('an editor\'s page never touches another editor\'s draft', /not this reader/.test(said) && !w.lists.length && !w.stamps.length);

// ---- what it leaves alone ----
w = world({ review: OLD_LIST });
said = await V.refreshWith(w.io, 'ed1', draftOf(ENG, { l1: 'unchecked', l1Rules: undefined }));
t('an old list is corrected even where the draft was never stamped', w.lists.length === 1 && w.lists[0].res.blocks === 0);
t('and a draft nobody submitted is not given a verdict stamp', w.stamps.length === 0);
w = world({ review: null });
said = await V.refreshWith(w.io, 'ed1', draftOf(ENG, { l1: 'unchecked', l1Rules: undefined }));
t('no saved list and no stamp means nothing to refresh', said === 'skip: already current' && !w.lists.length && !w.stamps.length);
w = world({ review: OLD_LIST, judge: () => { throw new Error('gate crashed'); } });
said = await V.refreshWith(w.io, 'ed1', draftOf(ENG));
t('a check that cannot run writes nothing, list or stamp', /could not run/.test(said) && !w.lists.length && !w.stamps.length);
w = world({ review: OLD_LIST });
t('no draft, no work', /no draft/.test(await V.refreshWith(w.io, 'ed1', null)) && /no draft/.test(await V.refreshWith(w.io, 'ed1', {})));

// ---- the result shape ----
const shaped = V.resultFromVerdicts([
  { key: 'sched|2026-12-03', date: '2026-12-03', items: [{ level: 'WARN', rule: 'w' }] },
  { key: 'sched|2026-12-01', date: '2026-12-01', removed: true, items: [] },
  { key: 'sched|2026-12-02', date: '2026-12-02', items: [{ level: 'BLOCK', rule: 'b' }, { level: 'ADVISE', rule: 'a', legacyNote: 'x' }] },
  { key: 'sched|2026-12-04', date: '2026-12-04', items: [] }
], ['A', 'B', 'C', 'D']);
t('result: counts each level', shaped.blocks === 1 && shaped.advise === 1 && shaped.warns === 1 && shaped.canSubmit === false);
t('result: removals and clean changes make no group', shaped.groups.length === 2);
t('result: groups come out in date order with their labels', shaped.groups[0].date === '2026-12-02' && shaped.groups[0].theme === 'C' && shaped.groups[1].theme === 'A');
t('result: a pre-gate post is marked as one', shaped.groups[0].legacy === true && shaped.groups[1].legacy === false);

// ---- the page wiring, read from the source that ships ----
const uiSrc = src('u1_review_ui.js'), app = src('u1_calendar_interactive.html'), panelSrc = src('u1_review_panel.js');
const cleanBranch = uiSrc.slice(uiSrc.indexOf('if (!held.length) {'), uiSrc.indexOf('writeHeldReview(proposalId, proposerEmail, held);'));
t('a publish that holds nothing clears the list before it deletes the draft',
  /writeReviewFor\(proposalId, proposerEmail,\s*\{ canSubmit: true, blocks: 0, advise: 0, warns: 0, groups: \[\] \}/.test(cleanBranch)
  && cleanBranch.indexOf('writeReviewFor(') < cleanBranch.indexOf('.delete()'));
t('the stamp is written with update(), so a deleted draft stays deleted',
  /collection\('proposals'\)\.doc\(u\)\.update\(patch\)/.test(uiSrc));
t('the Review list asks for a refresh of every draft it renders',
  /window\.U1GateUI\.refreshVerdict\(doc\.id, d\)/.test(app));
t('and stops calling an old-rulebook block a block',
  /verdictIsOlder\(d\.l1Rules\)\) \{\s*status = 'checked under an older rulebook, checking again';/.test(app));
t('a submit still writes ticks open and the list unread, as before',
  /writeReviewFor\(fb\.user\.uid, fb\.user\.email \|\| '', res\);/.test(uiSrc));

// ---- the page's own code, end to end, against a fake store ----
// Everything above ran the decision with a stand-in judge. This runs what ships: the real
// refresh, the real per-change judge, the app's own merge cut from the page, the real writer
// and the real publish path. Only Firestore is fake, and it records every write.
function makePage({ live, proposals, reviews, user }) {
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const win = {};
  for (const f of ['u1_gate.js', 'u1_scope.js', 'u1_baseline.js']) new Function('window', src(f))(win);
  const from = app.indexOf('var MERGE_VIEW_KEYS'), to = app.indexOf('function subscribeVersions');
  win.mergeOntoLive = new Function('fbClone', app.slice(from, to) + '\nreturn mergeOntoLive;')(clone);
  const LANES = [...app.matchAll(/\{ id: '(\w+)',\s+name: '([^']+)',\s+color: '[^']+', tag: '([^']+)' \}/g)]
    .map((m) => ({ id: m[1], name: m[2], tag: m[3] }));
  const themes = [...app.matchAll(/\{ id: '(t\d)', num: \d, name: '([^']+)',[^}]*?tagline: '([^']*)'([^}]*)\}/g)]
    .map((m) => ({ id: m[1], name: m[2], tagline: m[3], bodyActivationRequired: /bodyActivationRequired: true/.test(m[4]) }));
  const store = { proposals: clone(proposals || {}), reviews: clone(reviews || {}) };
  const writes = [];
  const docRef = (coll, id) => ({
    get: async () => ({ exists: !!(store[coll] && id in store[coll]), data: () => clone(store[coll][id]) }),
    set: async (data, opts) => {
      writes.push({ op: 'set', coll, id });
      store[coll][id] = (opts && opts.merge) ? Object.assign({}, store[coll][id] || {}, clone(data)) : clone(data);
    },
    update: async (data) => {
      if (!(id in store[coll])) throw new Error('No document to update');
      writes.push({ op: 'update', coll, id }); Object.assign(store[coll][id], clone(data));
    },
    delete: async () => { writes.push({ op: 'delete', coll, id }); delete store[coll][id]; }
  });
  const firestore = () => ({ collection: (coll) => ({ doc: (id) => docRef(coll, id), add: async () => {} }) });
  firestore.FieldValue = { serverTimestamp: () => ({ seconds: 9999999999 }) };
  win.__liveState = clone(live); win.__liveVersion = 7;
  win.liveOrDefault = () => win.__liveState;
  const published = [];
  win.guardedPublish = async (stateObj) => { published.push(clone(stateObj)); win.__liveState = clone(stateObj); win.__liveVersion += 1; };
  win.submitForApproval = () => {};
  const fb = { user, isOwner: !!user.isOwner, editing: false };
  new Function('window', 'document', 'firebase', 'FIREBASE_ON', 'fb', 'LANES', 'BRAND_CONFIG', 'state', 'fbClone', 'guardedPublish',
    src('u1_review_ui.js'))(win, undefined, { firestore }, true, fb, LANES, { themes }, clone(live), clone, (...a) => win.guardedPublish(...a));
  return { win, store, writes, published };
}
const settle = () => new Promise((r) => setTimeout(r, 15));
const lanes = () => ({ powerdelivery: { posts: [] }, water: { posts: [] }, wireline: { posts: [] }, wireless: { posts: [] },
  renewable: { posts: [] }, datacenters: { posts: [] }, fulfillment: { posts: [] }, consulting: { posts: [] } });
const baseState = () => ({ view: 'grid', activeLane: 'parent', currentMonth: '2026-12', themes: {}, slotOverrides: {},
  triggeredEvents: [], spotlightOverrides: {}, lanes: lanes() });
const withPost = (date, tags) => { const s = baseState(); s.slotOverrides[date] = post(tags); return s; };
const OWNER = { uid: 'owner', email: 'owner@example.com', isOwner: true };
const draftDoc = (state, over) => Object.assign({ email: 'editor@example.com', state, baseState: baseState(), baseVersion: 7,
  submitted: false, l1: 'blocked', l1Rules: BEFORE, updatedAt: { seconds: 1000 } }, over || {});

// The 2 December case through the real code: an owner opens the page.
let pg = makePage({ live: baseState(), user: OWNER,
  proposals: { ed1: draftDoc(withPost('2026-12-02', ENG)) }, reviews: { auto_ed1: OLD_LIST } });
t('page: the gate UI offers the refresh', typeof pg.win.U1GateUI.refreshVerdict === 'function' && pg.win.U1GateUI.verdictIsOlder(BEFORE) === true
  && pg.win.U1GateUI.verdictIsOlder(NOW) === false);
const stateBefore = JSON.stringify(pg.store.proposals.ed1.state);
said = await pg.win.U1GateUI.refreshVerdict('ed1', pg.store.proposals.ed1); await settle();
t('page: the real refresh clears the old block', /^refreshed: clean/.test(said));
t('page: the saved list now carries today\'s rulebook and no block', pg.store.reviews.auto_ed1.rulesVersion === NOW
  && pg.store.reviews.auto_ed1.counts.block === 0
  && !pg.store.reviews.auto_ed1.items.some((g) => g.findings.some((f) => f.level === 'BLOCK')));
t('page: the list names the post by its theme, as a submit does', pg.store.reviews.auto_ed1.items.every((g) => g.theme === THEME));
t('page: the draft is restamped clean under today\'s rulebook', pg.store.proposals.ed1.l1 === 'clean' && pg.store.proposals.ed1.l1Rules === NOW);
t('page: the draft\'s content and its saved time are not touched', JSON.stringify(pg.store.proposals.ed1.state) === stateBefore
  && pg.store.proposals.ed1.updatedAt.seconds === 1000 && pg.store.proposals.ed1.submitted === false);
const writesAfterFirst = pg.writes.length;
await pg.win.U1GateUI.refreshVerdict('ed1', pg.store.proposals.ed1); await settle();
t('page: rendering the list again writes nothing more', pg.writes.length === writesAfterFirst);

// The other direction, which is the one that would do damage: a block that the current rules still
// make must survive the refresh. A judge that saw no changes would call every draft clean, and the
// case above would not notice, because clean is what it expects.
pg = makePage({ live: baseState(), user: OWNER, proposals: { ed1: draftDoc(withPost('2026-12-02', BAD)) },
  reviews: { auto_ed1: savedFrom(judge(draftOf(BAD))) } });
said = await pg.win.U1GateUI.refreshVerdict('ed1', pg.store.proposals.ed1); await settle();
t('page: a block the current rules still make is still a block after the refresh', /^refreshed: blocked/.test(said)
  && pg.store.reviews.auto_ed1.counts.block >= 1
  && pg.store.reviews.auto_ed1.items.some((g) => g.findings.some((f) => f.level === 'BLOCK' && f.rule === 'Banned tag')));
t('page: and the draft is restamped blocked, under the current rulebook', pg.store.proposals.ed1.l1 === 'blocked' && pg.store.proposals.ed1.l1Rules === NOW);

// A draft whose base is behind live is merged onto live first, as a publish does: what went live
// since is not the editor's change and is not judged as one, and the editor's own post still is.
const liveMoved = withPost('2026-12-01', BAD);              // published by someone else after this draft was started
pg = makePage({ live: liveMoved, user: OWNER, proposals: { ed1: draftDoc(withPost('2026-12-02', BAD)) },   // base is still the empty board
  reviews: { auto_ed1: OLD_LIST } });
said = await pg.win.U1GateUI.refreshVerdict('ed1', pg.store.proposals.ed1); await settle();
const dates = pg.store.reviews.auto_ed1.items.map((g) => g.date);
t('page: a draft behind live is judged on its own change only', /^refreshed: blocked/.test(said)
  && dates.length === 1 && dates[0] === '2026-12-02');

// And the reverse: a post that was broken when the editor started and that somebody else has fixed on
// live since. The draft still holds the old version, untouched. A publish would keep the live one, so
// the editor must not be handed a block for a post they never changed. Judging the raw draft would.
const startedFrom = withPost('2026-12-01', BAD);            // the board as the editor found it
const fixedSince = withPost('2026-12-01', '#UtilitiesOne #Water #WaterInfrastructure');           // the same post, fixed on live by someone else
const theirDraft = withPost('2026-12-01', BAD); theirDraft.slotOverrides['2026-12-02'] = post(ENG);
pg = makePage({ live: fixedSince, user: OWNER, reviews: { auto_ed1: OLD_LIST },
  proposals: { ed1: draftDoc(theirDraft, { baseState: startedFrom }) } });
said = await pg.win.U1GateUI.refreshVerdict('ed1', pg.store.proposals.ed1); await settle();
t('page: a post somebody else fixed on live is not held against this editor', /^refreshed: clean/.test(said)
  && !pg.store.reviews.auto_ed1.items.some((g) => g.date === '2026-12-01')
  && pg.store.reviews.auto_ed1.counts.block === 0);

// A draft published and deleted while the refresh is in flight stays deleted.
pg = makePage({ live: baseState(), user: OWNER, proposals: {}, reviews: { auto_ed1: OLD_LIST } });
await pg.win.U1GateUI.refreshVerdict('ed1', draftDoc(withPost('2026-12-02', ENG))); await settle();
t('page: a stamp never brings a deleted draft back', !('ed1' in pg.store.proposals));

// A publish that holds nothing clears the list it leaves behind.
const CLEAN = '#UtilitiesOne #Water #WaterInfrastructure';
pg = makePage({ live: baseState(), user: OWNER,
  proposals: { ed1: draftDoc(withPost('2026-12-02', CLEAN)) }, reviews: { auto_ed1: OLD_LIST } });
let outcome = await pg.win.U1GateUI.publishPerPost(withPost('2026-12-02', CLEAN), 'test', 'ed1', 'editor@example.com', null); await settle();
t('page: the clean post goes live', pg.published.length === 1 && outcome.held.length === 0 && !!pg.published[0].slotOverrides['2026-12-02']);
t('page: the draft is deleted, as before', !('ed1' in pg.store.proposals));
t('page: and its old list no longer shows a block', pg.store.reviews.auto_ed1.items.length === 0
  && pg.store.reviews.auto_ed1.counts.block === 0 && pg.store.reviews.auto_ed1.rulesVersion === NOW);

// A publish that holds something still explains itself, as it did before this change.
const mixed = withPost('2026-12-02', CLEAN); mixed.slotOverrides['2026-12-04'] = post(BAD);
pg = makePage({ live: baseState(), user: OWNER, proposals: { ed1: draftDoc(mixed) }, reviews: {} });
outcome = await pg.win.U1GateUI.publishPerPost(mixed, 'test', 'ed1', 'editor@example.com', null); await settle();
t('page: the clean post publishes and the broken one is held', pg.published.length === 1 && outcome.held.length === 1
  && !pg.published[0].slotOverrides['2026-12-04']);
t('page: the held post\'s reason is written to its editor', pg.store.reviews.auto_ed1.counts.block >= 1
  && pg.store.reviews.auto_ed1.items.some((g) => g.date === '2026-12-04'));
t('page: the draft stays, stamped blocked under today\'s rulebook', pg.store.proposals.ed1.l1 === 'blocked' && pg.store.proposals.ed1.l1Rules === NOW);

// ---- what the panel tells the reader ----
const p = { U1Gate: { RULES_VERSION: NOW } };
new Function('window', panelSrc)(p);
const P = p.U1ReviewPanel;
t('panel: an older list reads as older, a newer one as newer', P.rulesOrder(BEFORE) === -1 && P.rulesOrder('2099-01-01') === 1 && P.rulesOrder(NOW) === 0 && P.rulesOrder('') === 0);
t('panel: an old automatic list with a draft says it is being checked again and blocks nothing meanwhile',
  /being checked again/.test(P.oldBookNote('auto', -1, true, true)) && /nothing below is a current block/.test(P.oldBookNote('auto', -1, true, true)));
t('panel: with the draft gone it says nothing is being held', /Nothing below is holding a post/.test(P.oldBookNote('auto', -1, false, true)));
t('panel: it does not claim the draft is gone before drafts have loaded', !/no longer there/.test(P.oldBookNote('auto', -1, false, false)));
t('panel: a page behind the rulebook is told to reload', /Reload the page/.test(P.oldBookNote('auto', 1, true, true)));
t('panel: nobody is told to submit again for a list the page refreshes itself', !/Submit again for a current list/.test(panelSrc.slice(panelSrc.indexOf('function oldBookNote'), panelSrc.indexOf('function isStale'))));
t('panel: an old automatic list is dimmed rather than printed as live', /var dim = \(order < 0 && r\.reviewer === 'auto'\);/.test(panelSrc) && /u1rp-old/.test(panelSrc));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
