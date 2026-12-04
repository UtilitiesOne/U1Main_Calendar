// A saved verdict follows the rulebook, and never says less than the gate.
//
// On 2 December 2026 the ban on #Engineering was lifted and deployed, and the Review Feedback panel
// went on showing "BLOCK Banned tag" on the post it had been lifted for. The gate was right. The
// panel was reading a list saved 35 minutes before the deploy, and nothing refreshed a saved list
// when the rules changed. A second hole sat behind it: a publish that held nothing deleted the draft
// and left its old list on screen.
//
// The first fix for that went live the same evening and a Second Reader found it wanting, by running
// it. Its re-check was narrower than the gate's own (no duplicate check), so it called a draft clean
// that submit blocks. It judged the draft as it was at render time and saved without looking again,
// so it could write an old block over a submit that landed in between. Its label trusted a stamp that
// the app's own save overwrites. And this suite read the wiring instead of running it: of 19
// deliberate breaks, 8 got past it. Every one of those is a case here now, and so are the reviewer's
// four experiments.
//
// The fixtures are that day's real case: a U1 Main post tagged #UtilitiesOne #Engineering
// #Overdeliver and a saved list from rulebook 2026-11-23 holding one block.
// Pure node, no Firebase. Run: node verdict_refresh_test.mjs
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const here = dirname(fileURLToPath(import.meta.url));
// A Windows checkout can hand these files over with CRLF line ends, and the cuts made from the page
// below look for a bare line feed. One form here, whatever git did.
const src = (f) => readFileSync(join(here, f), 'utf8').replace(/\r\n/g, '\n');
const load = (f) => { const w = {}; new Function('window', src(f))(w); return w; };
const Gate = load('u1_gate.js').U1Gate, Scope = load('u1_scope.js').U1Scope;
const app = src('u1_calendar_interactive.html'), uiSrc = src('u1_review_ui.js'), panelSrc = src('u1_review_panel.js');
const ui = {};
new Function('window', 'document', 'firebase', uiSrc)(ui, undefined, undefined);   // as silent_failure_test loads it
const V = ui.U1Verdict;
const clone = (o) => JSON.parse(JSON.stringify(o));

let pass = 0, fail = 0;
function t(name, cond) { if (cond) { pass++; console.log('PASS  ' + name); } else { fail++; console.log('FAIL  ' + name); } }

const NOW = Gate.RULES_VERSION, BEFORE = '2026-11-23';
const SIG = "We don't overpromise. We overdeliver.";
const IMG = 'https://firebasestorage.googleapis.com/v0/b/u1-calendar.firebasestorage.app/o/post-images%2Ft%2Fa.png?alt=media';
const THEME = 'From Financed Paper to Delivered Field';
const ENG = '#UtilitiesOne #Engineering #Overdeliver', BAD = '#UtilitiesOne #Construction #Overdeliver',
      CLEAN = '#UtilitiesOne #Water #WaterInfrastructure';
const post = (tags) => ({ note: 'Our engineers took the route from paper to a buildable plan. ' + SIG + ' ' + tags,
  trustLine: 'Teamwork', themeId: 't5', image: IMG, imageMeta: { w: 1200, h: 800 } });
const lanes = () => ({ powerdelivery: { posts: [] }, water: { posts: [] }, wireline: { posts: [] }, wireless: { posts: [] },
  renewable: { posts: [] }, datacenters: { posts: [] }, fulfillment: { posts: [] }, consulting: { posts: [] } });
const baseState = () => ({ view: 'grid', activeLane: 'parent', currentMonth: '2026-12', themes: {}, slotOverrides: {},
  triggeredEvents: [], spotlightOverrides: {}, lanes: lanes() });
const withPost = (date, tags) => { const s = baseState(); s.slotOverrides[date] = post(tags); return s; };
const draftDoc = (state, over) => Object.assign({ email: 'editor@example.com', state, baseState: baseState(), baseVersion: 7,
  submitted: false, l1: 'blocked', l1Rules: BEFORE, updatedAt: { seconds: 1000 } }, over || {});

// A stand-in judge for the decision cases: the real gate, change by change, against an empty board.
function judge(d) {
  const changes = Scope.diffAgainstLive(d.state, baseState());
  return V.resultFromVerdicts(changes.map((c) => {
    if (c.removed) return { key: c.key, date: c.date, removed: true, items: [] };
    const o = c.candidate.obj;
    return { key: c.key, date: c.date, items: Gate.checkPost({ date: c.date, themeId: o.themeId, themeName: THEME,
      tagline: 'From paper to field.', bodyActivationRequired: false, text: o.note, trustLine: o.trustLine,
      image: o.image, imageMeta: o.imageMeta }) };
  }), changes.map(() => THEME));
}
const savedFrom = (res, over) => Object.assign({ toUid: 'ed1', toEmail: 'editor@example.com', reviewer: 'auto',
  rulesVersion: BEFORE, read: true, at: { seconds: 1001 },
  items: res.groups.map((g) => ({ date: g.date, theme: g.theme, legacy: !!g.legacy,
    findings: g.items.map((i) => ({ level: i.level, rule: i.rule, why: i.why, change: i.change, quote: i.quote || '', done: false })) })) }, over || {});
// What rulebook 2026-11-23 saved for the real post on 2 December.
const OLD_LIST = { toUid: 'ed1', toEmail: 'editor@example.com', reviewer: 'auto', rulesVersion: BEFORE, read: true, at: { seconds: 1001 },
  items: [{ date: '2026-12-02', theme: THEME, legacy: false, findings: [{ level: 'BLOCK', rule: 'Banned tag',
    why: '#Engineering is a generic catch-all or a legacy-category tag.', change: 'Replace with a work-type tag that actually fits.',
    quote: '#Engineering', done: false }] }] };

// ================= the decision, against a fake store =================
function world(opts) {
  const o = Object.assign({ current: NOW, liveReady: true, isOwner: true, myUid: 'owner', review: null, judge }, opts || {});
  const w = { lists: [], stamps: [], review: o.review, tried: {}, known: {}, reads: 0, draftNow: null, commits: 0 };
  w.io = { current: o.current, liveReady: o.liveReady, isOwner: o.isOwner, myUid: o.myUid, tried: w.tried, known: w.known,
    getReview: async () => { w.reads++; if (w.onRead) w.onRead(); return w.review; }, judge: o.judge,
    // refuses, like the real transaction, when the draft is no longer the one that was judged
    commit: async (uid, expect, list, stamp) => {
      w.commits++;
      const now = w.draftNow;
      if (now === 'gone') return 'the draft is gone';
      if (now && ((now.updatedAt.seconds !== expect.at) || (now.l1 || '') !== expect.l1 || (now.l1Rules || '') !== expect.l1Rules)) return 'the draft changed while it was being checked';
      w.lists.push({ uid, email: list.email, res: list.res, carry: list.carry }); if (stamp) w.stamps.push({ uid, patch: stamp });
      return 'written';
    } };
  return w;
}
const d0 = (tags, over) => draftDoc(withPost('2026-12-02', tags), over);

t('fixture: the current rulebook passes the real post', judge(d0(ENG)).blocks === 0);
let w = world({ review: OLD_LIST });
let said = await V.refreshWith(w.io, 'ed1', d0(ENG));
t('a list saved under the old rulebook is judged again', /^refreshed: clean/.test(said) && w.lists.length === 1);
t('the rewritten list holds no block and no Banned tag', w.lists[0].res.blocks === 0
  && !w.lists[0].res.groups.some((g) => g.items.some((i) => i.rule === 'Banned tag')));
t('it is addressed to the editor, not to whoever opened the page', w.lists[0].uid === 'ed1' && w.lists[0].email === 'editor@example.com');
t('a list that changed is unread, so its owner sees the block has gone', w.lists[0].carry.read === false);
t('the stamp follows: clean, under the rulebook the page runs', w.stamps.length === 1 && w.stamps[0].patch.l1 === 'clean' && w.stamps[0].patch.l1Rules === NOW);
said = await V.refreshWith(w.io, 'ed1', d0(ENG));
t('the same draft is not judged twice in one page load', /^skip/.test(said) && w.lists.length === 1 && w.reads === 1);

// the memo: once a draft is known current, rendering it again reads nothing
w = world({ review: savedFrom(judge(d0(ENG)), { rulesVersion: NOW }) });
await V.refreshWith(w.io, 'ed1', d0(ENG, { l1: 'clean', l1Rules: NOW }));
await V.refreshWith(w.io, 'ed1', d0(ENG, { l1: 'clean', l1Rules: NOW, updatedAt: { seconds: 2000 } }));
await V.refreshWith(w.io, 'ed1', d0(ENG, { l1: 'clean', l1Rules: NOW, updatedAt: { seconds: 3000 } }));
t('a draft already current is read once, however often the list renders', w.reads === 1 && !w.lists.length);
w = world({ review: OLD_LIST });
await V.refreshWith(w.io, 'ed1', d0(ENG));
await V.refreshWith(w.io, 'ed1', d0(ENG, { l1: 'clean', l1Rules: NOW, updatedAt: { seconds: 2000 } }));
t('and after a refresh it is not read again either', w.reads === 1);

// a verdict only moves forward
w = world({ current: BEFORE, review: savedFrom(judge(d0(ENG)), { rulesVersion: NOW }) });
said = await V.refreshWith(w.io, 'ed1', d0(ENG, { l1: 'clean', l1Rules: NOW }));
t('a tab on an older rulebook never rewrites a newer stamp', /newer rulebook/.test(said) && !w.commits);
w = world({ current: BEFORE, review: savedFrom(judge(d0(ENG)), { rulesVersion: NOW }) });
said = await V.refreshWith(w.io, 'ed1', d0(ENG, { l1Rules: '2026-10-07' }));
t('nor a newer list, even where the stamp is older than both', /newer rulebook/.test(said) && !w.commits);
w = world({ current: '2026-12-02', review: OLD_LIST });
said = await V.refreshWith(w.io, 'ed1', d0(ENG, { l1: 'clean', l1Rules: '2026-12-05' }));
t('a stamp from a newer rulebook is never moved backward, even over an older list', /stamped by a newer rulebook/.test(said) && !w.commits);
t('the version order is by date as text', V.rulesOlder('2026-11-23', '2026-12-02') && !V.rulesOlder('2026-12-02', '2026-12-02')
  && V.rulesNewer('2026-12-02', '2026-11-23') && !V.rulesOlder('', '2026-12-02') && !V.rulesOlder('2026-11-23', ''));
w = world({ review: savedFrom(judge(d0(ENG)), { rulesVersion: NOW }) });
said = await V.refreshWith(w.io, 'ed1', d0(ENG, { l1Rules: undefined }));
t('a current list under a stamp with no rulebook is left alone', said === 'skip: already current' && !w.commits);
w = world({ review: OLD_LIST });
said = await V.refreshWith(w.io, 'ed1', d0(ENG, { l1Rules: undefined }));
t('an old list is corrected even when the stamp carries no rulebook', /^refreshed/.test(said) && w.lists.length === 1);

// it never judges against a calendar that has not loaded
w = world({ liveReady: false, review: OLD_LIST });
said = await V.refreshWith(w.io, 'ed1', d0(ENG));
t('before live arrives nothing is read, judged or written', /live calendar not loaded/.test(said) && !w.reads && !w.commits);
w.io.liveReady = true;
t('and the next render after live lands does the work', /^refreshed/.test(await V.refreshWith(w.io, 'ed1', d0(ENG))));

// the draft changed while it was being checked (the reviewer's third experiment)
w = world({ review: OLD_LIST });
w.onRead = () => { w.draftNow = d0(ENG, { l1: 'clean', l1Rules: NOW, submitted: true, updatedAt: { seconds: 1500 } }); };   // a clean resubmit lands mid-check
said = await V.refreshWith(w.io, 'ed1', d0(BAD));
t('a submit that lands during the check is not written over', /nothing saved/.test(said) && !w.lists.length && !w.stamps.length);
t('and the draft is not marked as dealt with, so its next render starts again', !w.known.ed1);
w = world({ review: OLD_LIST }); w.draftNow = 'gone';
said = await V.refreshWith(w.io, 'ed1', d0(ENG));
t('a draft deleted during the check gets nothing written', /nothing saved/.test(said) && !w.lists.length && !w.stamps.length);

// a block that still stands stays a block, with its ticks
const badRes = judge(d0(BAD));
const ticked = savedFrom(badRes); ticked.items.forEach((g) => g.findings.forEach((f) => { if (f.rule === 'Banned tag') f.done = true; }));
w = world({ review: ticked });
said = await V.refreshWith(w.io, 'ed1', d0(BAD));
t('a draft the new rules still block is restamped blocked', said === 'refreshed: blocked, same list'
  && w.stamps[0].patch.l1 === 'blocked' && w.stamps[0].patch.l1Rules === NOW);
t('a tick on a finding that still stands is carried', w.lists[0].carry.done['2026-12-02|Banned tag'] === true);
t('a list that did not change keeps its read flag', w.lists[0].carry.read === true);
const relabelled = clone(ticked); relabelled.items.forEach((g) => { g.theme = 'Scheduled post'; });   // as a held publish labels it
w = world({ review: relabelled });
said = await V.refreshWith(w.io, 'ed1', d0(BAD));
t('ticks survive a list a held publish wrote, whose groups carry a different label',
  said === 'refreshed: blocked, same list' && w.lists[0].carry.done['2026-12-02|Banned tag'] === true && w.lists[0].carry.read === true);

// whose page may do what
w = world({ isOwner: false, myUid: 'ed1', review: ticked });
await V.refreshWith(w.io, 'ed1', d0(BAD, { submitted: true }));
t('an editor\'s page rewrites its own list but leaves a submitted-and-blocked stamp to the owner', w.lists.length === 1 && !w.stamps.length);
w = world({ isOwner: false, myUid: 'ed1', review: OLD_LIST });
await V.refreshWith(w.io, 'ed1', d0(ENG));
t('an editor\'s page may stamp its own draft clean', w.stamps.length === 1 && w.stamps[0].patch.l1 === 'clean');
w = world({ isOwner: false, myUid: 'someone-else', review: OLD_LIST });
said = await V.refreshWith(w.io, 'ed1', d0(ENG));
t('an editor\'s page never touches another editor\'s draft', /not this reader/.test(said) && !w.reads && !w.commits);
w = world({ review: OLD_LIST });
await V.refreshWith(w.io, 'ed1', d0(ENG, { l1: 'unchecked', l1Rules: undefined }));
t('a draft nobody submitted gets its old list corrected and no verdict stamp', w.lists.length === 1 && !w.stamps.length);
w = world({ review: OLD_LIST, judge: () => { throw new Error('gate crashed'); } });
said = await V.refreshWith(w.io, 'ed1', d0(ENG));
t('a check that cannot run writes nothing', /could not run/.test(said) && !w.commits);
w = world({ review: OLD_LIST });
t('no draft, no work', /no draft/.test(await V.refreshWith(w.io, 'ed1', null)) && /no draft/.test(await V.refreshWith(w.io, 'ed1', {})));

const shaped = V.resultFromVerdicts([
  { key: 'sched|2026-12-03', date: '2026-12-03', items: [{ level: 'WARN', rule: 'w' }] },
  { key: 'sched|2026-12-01', date: '2026-12-01', removed: true, items: [] },
  { key: 'sched|2026-12-02', date: '2026-12-02', items: [{ level: 'BLOCK', rule: 'b' }, { level: 'ADVISE', rule: 'a', legacyNote: 'x' }] }], ['A', 'B', 'C']);
t('result: counts, order, labels and the pre-gate mark', shaped.blocks === 1 && shaped.advise === 1 && shaped.warns === 1
  && shaped.canSubmit === false && shaped.groups.length === 2 && shaped.groups[0].theme === 'C' && shaped.groups[0].legacy === true);

// ================= what the Review list may claim =================
const cur = (over) => Object.assign({ rulesVersion: NOW, at: { seconds: 1001 }, items: [{ date: 'd', findings: [
  { level: 'BLOCK', rule: 'b', done: false }, { level: 'WARN', rule: 'w', done: false }] }] }, over || {});
const dd = { l1: 'blocked', updatedAt: { seconds: 1000 } };
t('label: a current list with a block is a block, counted', V.blockedLabel(dd, cur(), NOW) === 'gate blocked their submit · 2 to fix');
t('label: a current list with no block is not called blocked, whatever the stamp says',
  V.blockedLabel(dd, cur({ items: [{ date: 'd', findings: [{ level: 'WARN', rule: 'w', done: false }] }] }), NOW) === 'in progress (not submitted)');
t('label: a list from an older rulebook is not called a block', /older rulebook/.test(V.blockedLabel(dd, cur({ rulesVersion: BEFORE }), NOW)));
const oldLabel = V.blockedLabel(dd, cur({ rulesVersion: BEFORE }), NOW);
t('label: it does not promise a re-check the page cannot see, and says what to do', !/checking again/.test(oldLabel) && /reload \(Ctrl\+F5\)/.test(oldLabel) && /not a current block/.test(oldLabel));
t('label: a draft saved after its last check is not called blocked', /edited since/.test(V.blockedLabel({ l1: 'blocked', updatedAt: { seconds: 5000 } }, cur(), NOW)));
t('label: with no list to check against, the stamp is all there is', V.blockedLabel(dd, null, NOW) === 'gate blocked their submit');
t('label: a list from a newer rulebook says reload', /reload/.test(V.blockedLabel(dd, cur({ rulesVersion: '2099-01-01' }), NOW)));

// ================= the page's own code, end to end, against a fake store =================
function makePage({ live, proposals, reviews, user, stateObj, noDuplicateCheck, failListWrites }) {
  const win = {};
  for (const f of ['u1_gate.js', 'u1_scope.js', 'u1_baseline.js']) new Function('window', src(f))(win);
  const mFrom = app.indexOf('var MERGE_VIEW_KEYS'), mTo = app.indexOf('function subscribeVersions');
  win.mergeOntoLive = new Function('fbClone', app.slice(mFrom, mTo) + '\nreturn mergeOntoLive;')(clone);
  const LANES = [...app.matchAll(/\{ id: '(\w+)',\s+name: '([^']+)',\s+color: '[^']+', tag: '([^']+)' \}/g)].map((m) => ({ id: m[1], name: m[2], tag: m[3] }));
  const themes = [...app.matchAll(/\{ id: '(t\d)', num: \d, name: '([^']+)',[^}]*?tagline: '([^']*)'([^}]*)\}/g)]
    .map((m) => ({ id: m[1], name: m[2], tagline: m[3], bodyActivationRequired: /bodyActivationRequired: true/.test(m[4]) }));
  const pageState = stateObj || clone(live);
  // the page's own duplicate check, cut from the page
  const dFrom = app.indexOf('function normBody('), dTo = app.indexOf('\n}\n', app.indexOf('function findLaneDuplicate(')) + 3;
  const findLaneDuplicate = noDuplicateCheck ? undefined
    : new Function('state', 'DIVISION_LANES', 'laneById', app.slice(dFrom, dTo) + '\nreturn findLaneDuplicate;')(
        pageState, LANES.filter((l) => l.id !== 'parent'), (id) => LANES.find((l) => l.id === id) || LANES[0]);
  const store = { proposals: clone(proposals || {}), reviews: clone(reviews || {}) };
  const writes = [], hooks = {};
  const docRef = (coll, id) => ({ coll, id,
    get: async () => { if (coll === 'reviews' && hooks.onListRead) { const h = hooks.onListRead; hooks.onListRead = null; h(store); }
      return { exists: !!(store[coll] && id in store[coll]), data: () => clone(store[coll][id]) }; },
    set: async (data, opts) => { if (coll === 'reviews' && failListWrites) throw new Error('denied');
      writes.push({ op: 'set', coll, id }); store[coll][id] = (opts && opts.merge) ? Object.assign({}, store[coll][id] || {}, clone(data)) : clone(data); },
    update: async (data) => { if (!(id in store[coll])) throw new Error('No document to update'); writes.push({ op: 'update', coll, id }); Object.assign(store[coll][id], clone(data)); },
    delete: async () => { writes.push({ op: 'delete', coll, id }); delete store[coll][id]; } });
  const db = { collection: (coll) => ({ doc: (id) => docRef(coll, id), add: async () => {} }),
    runTransaction: async (fn) => fn({ get: (ref) => ref.get(), set: (ref, data) => ref.set(data), update: (ref, data) => ref.update(data) }) };
  const firestore = () => db; firestore.FieldValue = { serverTimestamp: () => ({ seconds: 9999 }) };
  win.__liveState = clone(live); win.__liveVersion = 7; win.liveOrDefault = () => win.__liveState;
  const published = [];
  win.guardedPublish = async (stateObj2) => { published.push(clone(stateObj2)); win.__liveState = clone(stateObj2); win.__liveVersion += 1; };
  win.submitForApproval = () => {};
  const fb = { user, isOwner: !!user.isOwner, editing: false };
  new Function('window', 'document', 'firebase', 'FIREBASE_ON', 'fb', 'LANES', 'BRAND_CONFIG', 'state', 'fbClone', 'guardedPublish', 'findLaneDuplicate',
    uiSrc)(win, undefined, { firestore }, true, fb, LANES, { themes }, pageState, clone, (...a) => win.guardedPublish(...a), findLaneDuplicate);
  return { win, store, writes, published, hooks, LANES };
}
const settle = () => new Promise((r) => setTimeout(r, 15));
const OWNER = { uid: 'owner', email: 'owner@example.com', isOwner: true };
const blocksOf = (list) => (list.items || []).flatMap((g) => g.findings.filter((f) => f.level === 'BLOCK').map((f) => g.date + ' ' + f.rule)).sort();

// the 2 December case through the real code
let pg = makePage({ live: baseState(), user: OWNER, proposals: { ed1: draftDoc(withPost('2026-12-02', ENG)) }, reviews: { auto_ed1: OLD_LIST } });
const stateBefore = JSON.stringify(pg.store.proposals.ed1.state);
said = await pg.win.U1GateUI.refreshVerdict('ed1', pg.store.proposals.ed1); await settle();
t('page: the real refresh clears the old block', /^refreshed: clean/.test(said) && pg.store.reviews.auto_ed1.rulesVersion === NOW
  && pg.store.reviews.auto_ed1.counts.block === 0 && !blocksOf(pg.store.reviews.auto_ed1).length);
t('page: the list names the post by its theme, as a submit does', pg.store.reviews.auto_ed1.items.every((g) => g.theme === THEME));
t('page: the draft is restamped clean under the current rulebook', pg.store.proposals.ed1.l1 === 'clean' && pg.store.proposals.ed1.l1Rules === NOW);
t('page: the draft\'s content, its saved time and its submitted flag are not touched', JSON.stringify(pg.store.proposals.ed1.state) === stateBefore
  && pg.store.proposals.ed1.updatedAt.seconds === 1000 && pg.store.proposals.ed1.submitted === false);
const n1 = pg.writes.length;
await pg.win.U1GateUI.refreshVerdict('ed1', pg.store.proposals.ed1); await settle();
t('page: rendering the list again writes nothing more', pg.writes.length === n1);

// the dangerous direction: a block the gate still makes must survive
pg = makePage({ live: baseState(), user: OWNER, proposals: { ed1: draftDoc(withPost('2026-12-02', BAD)) }, reviews: { auto_ed1: savedFrom(judge(d0(BAD))) } });
said = await pg.win.U1GateUI.refreshVerdict('ed1', pg.store.proposals.ed1); await settle();
t('page: a block the current rules still make is still a block', /^refreshed: blocked/.test(said)
  && blocksOf(pg.store.reviews.auto_ed1).includes('2026-12-02 Banned tag') && pg.store.proposals.ed1.l1 === 'blocked' && pg.store.proposals.ed1.l1Rules === NOW);

// ONE JUDGE: the refresh finds what submit finds (the reviewer's second experiment)
const BODY = 'Our crews replaced four hundred feet of main for the city this week and finished ahead of the plan. ' + SIG;
const dupState = baseState();
dupState.lanes.water.posts.push({ id: 'w1', date: '2026-12-03', note: BODY + ' #UtilitiesOne #Water', trustLine: 'Teamwork', image: IMG, imageMeta: { w: 1200, h: 800 } });
dupState.lanes.wireline.posts.push({ id: 'l1', date: '2026-12-04', note: BODY + ' #UtilitiesOne #Wireline', trustLine: 'Teamwork', image: IMG, imageMeta: { w: 1200, h: 800 } });
pg = makePage({ live: baseState(), user: OWNER, stateObj: dupState, proposals: { ed1: draftDoc(dupState) }, reviews: { auto_ed1: OLD_LIST } });
const submitSays = pg.win.U1GateUI.evaluate(dupState, baseState());   // the gate an editor meets at submit
const submitBlocks = submitSays.groups.flatMap((g) => g.items.filter((i) => i.level === 'BLOCK').map((i) => g.date + ' ' + i.rule)).sort();
t('fixture: submit blocks this draft for a duplicate', submitBlocks.some((b) => /Duplicate across pages/.test(b)));
said = await pg.win.U1GateUI.refreshVerdict('ed1', pg.store.proposals.ed1); await settle();
t('page: a draft submit blocks for a duplicate is not cleared by the refresh', /^refreshed: blocked/.test(said)
  && pg.store.proposals.ed1.l1 === 'blocked' && blocksOf(pg.store.reviews.auto_ed1).some((b) => /Duplicate across pages/.test(b)));
t('parity: the refresh and the submit gate return the same blocks for the same draft', JSON.stringify(blocksOf(pg.store.reviews.auto_ed1)) === JSON.stringify(submitBlocks));
for (const [name, st] of [['a banned tag', withPost('2026-12-02', BAD)], ['a clean post', withPost('2026-12-02', CLEAN)], ['the real post', withPost('2026-12-02', ENG)]]) {
  const p2 = makePage({ live: baseState(), user: OWNER, stateObj: st, proposals: { ed1: draftDoc(st) }, reviews: { auto_ed1: OLD_LIST } });
  const sub = p2.win.U1GateUI.evaluate(st, baseState()).groups.flatMap((g) => g.items.filter((i) => i.level === 'BLOCK').map((i) => g.date + ' ' + i.rule)).sort();
  await p2.win.U1GateUI.refreshVerdict('ed1', p2.store.proposals.ed1); await settle();
  t('parity: same blocks from both judges on ' + name, JSON.stringify(blocksOf(p2.store.reviews.auto_ed1)) === JSON.stringify(sub));
}
// the owner's own tab is looking at live, not at this draft: the check has to look in the draft
pg = makePage({ live: baseState(), user: OWNER, proposals: { ed1: draftDoc(dupState) }, reviews: { auto_ed1: OLD_LIST } });
said = await pg.win.U1GateUI.refreshVerdict('ed1', pg.store.proposals.ed1); await settle();
t('page: the duplicate is found in the draft being judged, not in whatever this tab has open', /^refreshed: blocked/.test(said)
  && blocksOf(pg.store.reviews.auto_ed1).some((b) => /Duplicate across pages/.test(b)));
pg = makePage({ live: baseState(), user: OWNER, noDuplicateCheck: true, proposals: { ed1: draftDoc(dupState) }, reviews: { auto_ed1: OLD_LIST } });
said = await pg.win.U1GateUI.refreshVerdict('ed1', pg.store.proposals.ed1); await settle();
t('page: where the duplicate check is missing the refresh writes nothing, rather than judge less than submit',
  /could not run/.test(said) && !pg.writes.length && pg.store.reviews.auto_ed1.rulesVersion === BEFORE);

pg = makePage({ live: baseState(), user: OWNER, noDuplicateCheck: true, proposals: { ed1: draftDoc(withPost('2026-12-02', ENG)) }, reviews: { auto_ed1: OLD_LIST } });
said = await pg.win.U1GateUI.refreshVerdict('ed1', pg.store.proposals.ed1); await settle();
t('page: and that holds for a draft with no lane posts too: a judge short of one check does not run at all',
  /could not run/.test(said) && !pg.writes.length && pg.store.reviews.auto_ed1.rulesVersion === BEFORE);

// merged onto live first, as a publish does
pg = makePage({ live: withPost('2026-12-01', BAD), user: OWNER, proposals: { ed1: draftDoc(withPost('2026-12-02', BAD)) }, reviews: { auto_ed1: OLD_LIST } });
await pg.win.U1GateUI.refreshVerdict('ed1', pg.store.proposals.ed1); await settle();
t('page: a draft behind live is judged on its own change only', pg.store.reviews.auto_ed1.items.map((g) => g.date).join() === '2026-12-02');
const theirs = withPost('2026-12-01', BAD); theirs.slotOverrides['2026-12-02'] = post(ENG);
pg = makePage({ live: withPost('2026-12-01', CLEAN), user: OWNER, reviews: { auto_ed1: OLD_LIST },
  proposals: { ed1: draftDoc(theirs, { baseState: withPost('2026-12-01', BAD) }) } });
said = await pg.win.U1GateUI.refreshVerdict('ed1', pg.store.proposals.ed1); await settle();
t('page: a post somebody else fixed on live is not held against this editor', /^refreshed: clean/.test(said)
  && !pg.store.reviews.auto_ed1.items.some((g) => g.date === '2026-12-01'));

// a submit landing mid-check, through the real transaction path
pg = makePage({ live: baseState(), user: OWNER, proposals: { ed1: draftDoc(withPost('2026-12-02', BAD)) }, reviews: { auto_ed1: OLD_LIST } });
const judged = clone(pg.store.proposals.ed1);
pg.hooks.onListRead = (store) => {   // the editor fixes the post and resubmits clean while the list is being read
  store.proposals.ed1 = draftDoc(withPost('2026-12-02', CLEAN), { l1: 'clean', l1Rules: NOW, submitted: true, updatedAt: { seconds: 1500 } });
  store.reviews.auto_ed1 = { toUid: 'ed1', reviewer: 'auto', rulesVersion: NOW, at: { seconds: 1501 }, items: [], counts: { block: 0 }, read: false };
};
said = await pg.win.U1GateUI.refreshVerdict('ed1', judged); await settle();
t('page: a clean resubmit that lands mid-check keeps its clean list and its clean stamp', /nothing saved/.test(said)
  && pg.store.proposals.ed1.l1 === 'clean' && pg.store.proposals.ed1.submitted === true && pg.store.reviews.auto_ed1.items.length === 0);
// Each of the three things the write compares, changing alone while the list is being read. The
// case above moves all three at once, so a transaction that dropped any one comparison still
// passed it. A Second Reader dropped the verdict one and nothing failed.
for (const [what, change] of [
  ['its verdict stamp', (d) => { d.l1 = 'clean'; d.submitted = true; }],
  ['its rulebook stamp', (d) => { d.l1Rules = NOW; }],
  ['its saved time', (d) => { d.updatedAt = { seconds: 1500 }; }]]) {
  pg = makePage({ live: baseState(), user: OWNER, proposals: { ed1: draftDoc(withPost('2026-12-02', BAD)) }, reviews: { auto_ed1: OLD_LIST } });
  const seen = clone(pg.store.proposals.ed1), expected = clone(seen); change(expected);
  pg.hooks.onListRead = (store) => { change(store.proposals.ed1); };
  said = await pg.win.U1GateUI.refreshVerdict('ed1', seen); await settle();
  t('page: a draft that changes only ' + what + ' mid-check gets nothing written', /nothing saved/.test(said) && !pg.writes.length
    && JSON.stringify(pg.store.proposals.ed1) === JSON.stringify(expected) && JSON.stringify(pg.store.reviews.auto_ed1) === JSON.stringify(OLD_LIST));
}
pg = makePage({ live: baseState(), user: OWNER, proposals: {}, reviews: { auto_ed1: OLD_LIST } });
await pg.win.U1GateUI.refreshVerdict('ed1', draftDoc(withPost('2026-12-02', ENG))); await settle();
t('page: a deleted draft is not brought back and its list is not rewritten', !('ed1' in pg.store.proposals) && pg.store.reviews.auto_ed1.rulesVersion === BEFORE);

// ticks, written by the real writer (the reviewer's fourth experiment: a list a held publish wrote)
const heldList = savedFrom(judge(d0(BAD)), { rulesVersion: BEFORE }); heldList.items.forEach((g) => { g.theme = 'Scheduled post'; g.findings.forEach((f) => { f.done = true; }); });
pg = makePage({ live: baseState(), user: OWNER, proposals: { ed1: draftDoc(withPost('2026-12-02', BAD)) }, reviews: { auto_ed1: heldList } });
said = await pg.win.U1GateUI.refreshVerdict('ed1', pg.store.proposals.ed1); await settle();
t('page: every tick on a finding that still stands is in the list that gets saved', /same list/.test(said)
  && pg.store.reviews.auto_ed1.items.length > 0 && pg.store.reviews.auto_ed1.items.every((g) => g.findings.every((f) => f.done === true)));
t('page: and that list keeps its read flag', pg.store.reviews.auto_ed1.read === true);

// an editor's own page does its own draft when it loads, with nobody calling it
pg = makePage({ live: baseState(), user: { uid: 'ed1', email: 'editor@example.com', isOwner: false },
  proposals: { ed1: draftDoc(withPost('2026-12-02', ENG)) }, reviews: { auto_ed1: OLD_LIST } });
await settle(); await settle();
t('page: an editor\'s page refreshes the editor\'s own draft on load', pg.store.reviews.auto_ed1.rulesVersion === NOW && pg.store.proposals.ed1.l1 === 'clean');

// a publish that holds nothing clears the list; one that holds something explains itself
pg = makePage({ live: baseState(), user: OWNER, proposals: { ed1: draftDoc(withPost('2026-12-02', CLEAN)) }, reviews: { auto_ed1: OLD_LIST } });
let outcome = await pg.win.U1GateUI.publishPerPost(withPost('2026-12-02', CLEAN), 'test', 'ed1', 'editor@example.com', null); await settle();
t('page: a clean publish goes live, deletes the draft and clears its old list', pg.published.length === 1 && outcome.held.length === 0
  && !('ed1' in pg.store.proposals) && pg.store.reviews.auto_ed1.items.length === 0 && pg.store.reviews.auto_ed1.counts.block === 0);
const warned = []; const realWarn = console.warn; console.warn = (...a) => { warned.push(a.join(' ')); };
pg = makePage({ live: baseState(), user: OWNER, failListWrites: true, proposals: { ed1: draftDoc(withPost('2026-12-02', CLEAN)) }, reviews: { auto_ed1: OLD_LIST } });
await pg.win.U1GateUI.publishPerPost(withPost('2026-12-02', CLEAN), 'test', 'ed1', 'editor@example.com', null); await settle();
console.warn = realWarn;
t('page: if that clearing write fails it is logged and nobody is shown a notice', warned.some((x) => /review write skipped/.test(x))
  && !warned.some((x) => /could not be saved to the server/.test(x)));
const mixed = withPost('2026-12-02', CLEAN); mixed.slotOverrides['2026-12-04'] = post(BAD);
pg = makePage({ live: baseState(), user: OWNER, proposals: { ed1: draftDoc(mixed) }, reviews: {} });
outcome = await pg.win.U1GateUI.publishPerPost(mixed, 'test', 'ed1', 'editor@example.com', null); await settle();
t('page: a held publish still publishes the clean post, holds the broken one and says why', pg.published.length === 1 && outcome.held.length === 1
  && blocksOf(pg.store.reviews.auto_ed1).length >= 1 && pg.store.proposals.ed1.l1 === 'blocked' && pg.store.proposals.ed1.l1Rules === NOW);

// ================= the Review list itself, executed with a stub page =================
function renderList(docs, reviews, gateUi) {
  const a = app.indexOf('function renderProposalList()'), b = app.indexOf('\nfunction ', a + 30);
  const els = {};
  const mkEl = () => ({ style: {}, className: '', children: [], appendChild(c) { this.children.push(c); }, set innerHTML(v) { this._h = v; }, get innerHTML() { return this._h || ''; }, textContent: '' });
  const syncEl = (id) => (els[id] = els[id] || mkEl());
  const win = { __proposalsSnap: { size: docs.length, forEach: (f) => docs.forEach((d) => f({ id: d.id, data: () => d.data })) }, __liveVersion: 1,
    U1GateUI: gateUi, U1ReviewPanel: { state: { reviews } } };
  new Function('window', 'fb', 'syncEl', 'document', 'escapeHtml', 'confirm', 'firebase', app.slice(a, b) + '\nreturn renderProposalList;')(
    win, { user: { uid: 'owner' } }, syncEl, { createElement: mkEl }, (s) => String(s), () => true, {})();
  return els['review-list'].children.map((r) => (r._h || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '));
}
const called = [];
const realUi = { blockedLabel: (d, saved) => V.blockedLabel(d, saved, NOW), refreshVerdict: (id) => { called.push(id); } };
const at = { seconds: 1000 };
const rows = renderList([
  { id: 'a', data: { email: 'a@x', l1: 'blocked', l1Rules: BEFORE, submitted: false, updatedAt: at, state: {} } },
  { id: 'b', data: { email: 'b@x', l1: 'blocked', l1Rules: NOW, submitted: false, updatedAt: at, state: {} } },
  { id: 'c', data: { email: 'c@x', l1: 'blocked', submitted: false, updatedAt: at, state: {} } },
  { id: 'd', data: { email: 'd@x', l1: 'clean', l1Rules: BEFORE, submitted: true, updatedAt: at, state: {} } }],
  [Object.assign(cur({ rulesVersion: BEFORE }), { reviewer: 'auto', toUid: 'a' }), Object.assign(cur(), { reviewer: 'auto', toUid: 'b' }),
   Object.assign(cur({ items: [{ date: 'd', findings: [{ level: 'WARN', rule: 'w', done: false }] }] }), { reviewer: 'auto', toUid: 'c' })], realUi);
t('review list: every draft is offered to the refresh, submitted ones included', called.join() === 'a,b,c,d');
t('review list: an old-rulebook block is not shown as a block', /a@x .*older rulebook/.test(rows[0]) && !/gate blocked/.test(rows[0]));
t('review list: a current block is shown as one, with its count', /b@x .*gate blocked their submit · 2 to fix/.test(rows[1]));
t('review list: a stamp saying blocked over a current list with no block is not shown as blocked', /c@x .*in progress \(not submitted\)/.test(rows[2]) && !/gate blocked/.test(rows[2]));
t('review list: a submitted draft still reads ready for review', /d@x .*ready for review/.test(rows[3]));

// ================= what the panel tells the reader =================
const p = { U1Gate: { RULES_VERSION: NOW } };
new Function('window', panelSrc)(p);
const P = p.U1ReviewPanel;
t('panel: older, newer and same rulebook are told apart', P.rulesOrder(BEFORE) === -1 && P.rulesOrder('2099-01-01') === 1 && P.rulesOrder(NOW) === 0 && P.rulesOrder('') === 0);
const note = P.oldBookNote('auto', -1, true, true);
t('panel: an old list says nothing below is blocking a post, and what to do if it stays', /nothing below is blocking a post right now/.test(note) && /reload the page \(Ctrl\+F5\)/.test(note));
t('panel: it does not say why the check did not run, since it cannot know', /the check did not run/.test(note) && !/could not run/.test(note));
t('panel: it does not promise a re-check it cannot see', !/being checked again/.test(note) && !/Submit again/.test(note));
t('panel: with the draft gone it says nothing is being held', /Nothing below is holding a post/.test(P.oldBookNote('auto', -1, false, true)));
t('panel: it does not claim the draft is gone before drafts have loaded', !/no longer there/.test(P.oldBookNote('auto', -1, false, false)));
t('panel: a page behind the rulebook is told to reload', /Reload the page/.test(P.oldBookNote('auto', 1, true, true)));
P.state.reviews = [Object.assign(clone(OLD_LIST), { rulesVersion: BEFORE }), { reviewer: 'auto', rulesVersion: NOW, items: [{ findings: [{ done: false }, { done: true }] }] },
  { reviewer: 'claude', items: [{ findings: [{ done: false }] }] }];
t('panel: the badge does not count a dimmed old-rulebook list', P.openCount() === 2);
const maps = P.draftMapsFrom([{ id: 'x', data: () => ({ updatedAt: { seconds: 5 } }) }]);
t('panel: the draft map is built from the snapshot alone, so a deleted draft drops out', Object.keys(maps.drafts).join() === 'x' && maps.proposals.x.seconds === 5);
t('panel: an old automatic list is dimmed', /var dim = \(order < 0 && r\.reviewer === 'auto'\);/.test(panelSrc) && /dim \? '<div class="u1rp-old">'/.test(panelSrc));
t('panel: the owner listener replaces its maps on every snapshot', /var maps = draftMapsFrom\(snap\.docs\);\s*STATE\.proposals = maps\.proposals; STATE\.drafts = maps\.drafts;/.test(panelSrc));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
