// A Save with no edit writes nothing, and an edit writes only what was edited.
//
// On 4 December 2026 a review pressed Save, with no edit, on every post of the live calendar in an
// offline copy of the page. 38 of 218 posts came back different. The full editor dropped the
// visual's recorded size on 33 of them, because it never loaded the size and deleted it on Save.
// Without the size the gate's checks on a video's length and an image's resolution do not run, so
// every edit to a U1 Main post or an event quietly switched those checks off for that post. It also
// wrote the theme's default TRUST line and an empty division into posts that had neither. The lane
// editor dropped a note's leading line break, because a textarea swallows the first line break
// after its opening tag. No suite pressed any editor's Save, so none of it showed.
//
// This presses the real Save of the real editors, lifted out of the shipped page, over posts shaped
// like the live ones. The page around them is a small stand-in that parses what the editors render,
// including the textarea rule, so a value the form shows is the value a browser would show.
//
// Run: node editor_save_test.mjs
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const here = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(join(here, 'u1_calendar_interactive.html'), 'utf8').replace(/\r\n/g, '\n');
const clone = (o) => JSON.parse(JSON.stringify(o));
let pass = 0, fail = 0;
const t = (n, c) => { c ? (pass++, console.log('PASS  ' + n)) : (fail++, console.log('FAIL  ' + n)); };

// ---- lift code out of the page ----
// Finds the end of a block the way a reader of JavaScript would: strings, template literals (with
// their ${} parts), and comments do not count, since an apostrophe in a comment is not a quote.
function balanced(from, open, close) {
  const i = html.indexOf(open, from);
  let depth = 0, j = i, mode = 'code';
  const tpl = [];
  for (; j < html.length; j++) {
    const c = html[j], n = html[j + 1];
    if (mode === 'line') { if (c === '\n') mode = 'code'; continue; }
    if (mode === 'block') { if (c === '*' && n === '/') { mode = 'code'; j++; } continue; }
    if (mode === "'" || mode === '"') { if (c === '\\') { j++; continue; } if (c === mode) mode = 'code'; continue; }
    if (mode === '`') {
      if (c === '\\') { j++; continue; }
      if (c === '`') { mode = 'code'; continue; }
      if (c === '$' && n === '{') { tpl.push(depth); depth++; mode = 'code'; j++; }
      continue;
    }
    if (c === '/' && n === '/') { mode = 'line'; j++; continue; }
    if (c === '/' && n === '*') { mode = 'block'; j++; continue; }
    // A regex literal can hold quotes, as escapeHtml's does: skip it whole.
    if (c === '/') {
      let k = j - 1; while (k > 0 && /\s/.test(html[k])) k--;
      if ('(,=:[!&|?{};'.includes(html[k]) || html.slice(k - 5, k + 1) === 'return') {
        let cls = false;
        for (j++; j < html.length; j++) {
          if (html[j] === '\\') { j++; continue; }
          if (html[j] === '[') cls = true; else if (html[j] === ']') cls = false;
          else if (html[j] === '/' && !cls) break;
        }
        continue;
      }
    }
    if (c === "'" || c === '"' || c === '`') { mode = c; continue; }
    if (c === '{' || c === open) depth++;
    else if (c === '}' || c === close) {
      depth--;
      if (c === '}' && tpl.length && depth === tpl[tpl.length - 1]) { tpl.pop(); mode = '`'; continue; }
      if (depth === 0) { j++; break; }
    }
  }
  return html.slice(i, j);
}
const grab = (name) => {
  const i = html.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('not in the page: ' + name);
  return html.slice(i, html.indexOf('{', html.indexOf(')', i)) ) + balanced(html.indexOf(')', i), '{', '}');
};
const literal = (decl, open, close) => {
  const i = html.indexOf(decl);
  if (i < 0) throw new Error('not in the page: ' + decl);
  return new Function('return (' + balanced(i, open, close) + ')')();
};
const BRAND_CONFIG = literal('const BRAND_CONFIG = ', '{', '}');
const LANES = literal('const LANES = [', '[', ']');
const LANE_CATEGORIES = literal('const LANE_CATEGORIES = [', '[', ']');

// ---- a stand-in page that parses what the editors render ----
function makePage(state) {
  const els = {};
  const unesc = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, '&');
  function make(id) {
    const e = { id, value: '', textContent: '', style: {}, handlers: {}, onclick: null, files: null, _h: '',
      classList: { s: new Set(), add(c) { this.s.add(c); }, remove(c) { this.s.delete(c); }, contains(c) { return this.s.has(c); } },
      addEventListener(type, fn) { (this.handlers[type] = this.handlers[type] || []).push(fn); },
      focus() {}, get innerHTML() { return this._h; }, set innerHTML(h) { this._h = String(h); parse(this._h); } };
    els[id] = e;
    return e;
  }
  function parse(h) {
    // A browser drops one line break straight after <textarea>, and gives every line break back as
    // a bare line feed; everything else is the value.
    for (const m of h.matchAll(/<textarea\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/textarea>/g)) make(m[1]).value = unesc(m[2]).replace(/\r\n?/g, '\n').replace(/^\n/, '');
    for (const m of h.matchAll(/<input\b([^>]*)>/g)) {
      const id = (m[1].match(/\bid="([^"]+)"/) || [])[1]; if (!id) continue;
      make(id).value = /type="file"/.test(m[1]) ? '' : unesc((m[1].match(/\bvalue="([^"]*)"/) || [])[1] || '');
    }
    for (const m of h.matchAll(/<select\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g)) {
      const opts = [...m[2].matchAll(/<option value="([^"]*)"\s*([a-z]*)/g)];
      const sel = opts.find((o) => o[2] === 'selected') || opts[0];
      make(m[1]).value = sel ? unesc(sel[1]) : '';
    }
    for (const m of h.matchAll(/<(?:div|button|span|label)\b[^>]*\bid="([^"]+)"/g)) if (!els[m[1]]) make(m[1]);
  }
  const document = { getElementById: (id) => els[id] || make(id) };
  const log = { saves: 0, pushes: 0, alerts: [] };
  const stubs = {
    document, state, BRAND_CONFIG, LANES, LANE_CATEGORIES,
    DIVISIONS: BRAND_CONFIG.units, THEMES: BRAND_CONFIG.themes, BODY_SIGNATURE: BRAND_CONFIG.brand.bodySignature,
    VISUAL_LIMITS: { accept: 'image/*,video/*' }, FIREBASE_ON: false, fb: {}, firebase: {},
    mayEverEdit: () => true, laneCanEdit: () => true, setRoleNotice: () => {}, fmtDate: () => '',
    visualPreviewHtml: () => '', visualRejectReason: () => null, readVisualMeta: () => Promise.resolve({}), visualMetaSummary: () => '',
    saveState: () => { log.saves++; }, pushProposalNow: () => { log.pushes++; }, renderAll: () => {}, renderLaneTabs: () => {}, renderLaneView: () => {},
    getAllSlotsForMonth: () => [], openDetailPanel: () => {}, findLaneDuplicate: () => null, laneDuplicateMessage: () => '',
    alert: (m) => { log.alerts.push(String(m)); }, confirm: () => true,
    ROTATION_ORDER: BRAND_CONFIG.rotationOrder, DIVISION_DEFAULT_THEME: BRAND_CONFIG.unitDefaultTheme,
  };
  // The slots come from the page's own slot builders, so a change in how the page builds a slot
  // reaches this suite. The planning window is fixed in BRAND_CONFIG, so they are the same every run.
  const code = ['escapeHtml', 'isCultureTheme', 'isoDate', 'isoMonth', 'parseISO', 'startOfDay', 'addDays', 'monthOffset',
    'countWedFriSlotsInMonth', 'countMondaysFromAnchorBefore', 'getUnitsPausedForMonth', 'getDivisionalQueueForMonth', 'laneById', 'buildSlot',
    'generateScheduledSlots', 'generateTriggeredSlots', 'openPostEditor', 'openLanePostEditor'].map(grab).join('\n')
    + '\nconst TODAY = startOfDay(BRAND_CONFIG.window.anchorDate); const WINDOW_END = addDays(TODAY, BRAND_CONFIG.window.days);'
    + '\nconst TODAY_MONTH_ISO = isoMonth(TODAY);'
    + '\nreturn { buildSlot, generateScheduledSlots, generateTriggeredSlots, openPostEditor, openLanePostEditor };';
  const names = Object.keys(stubs);
  const api = new Function(...names, code)(...names.map((n) => stubs[n]));
  const fire = (id, type) => (els[id].handlers[type] || []).forEach((fn) => fn({ target: els[id] }));
  const type = (id, value) => { els[id].value = value; fire(id, 'input'); fire(id, 'change'); };
  return { api, els, log, fire, type, save: () => els['pe-save'].onclick() };
}
// The slot the page itself builds for a U1 Main date, from its stored override if there is one.
const mainSlot = (pg, st, date) => {
  const s = pg.api.generateScheduledSlots(date.slice(0, 7)).find((x) => x.date === date);
  if (!s) throw new Error('the page builds no U1 Main slot on ' + date);
  return s;
};
const eventSlot = (pg, id) => { const e = pg.api.generateTriggeredSlots.call(null, '2026-09'); return e.find((s) => s.id === id); };

// ---- posts shaped like the live ones ----
const IMG = 'https://firebasestorage.googleapis.com/v0/b/u1-calendar.firebasestorage.app/o/post-images%2Fx%2Fa.png?alt=media';
const SIZE = { kind: 'image', w: 1500, h: 1500, bytes: 4124138 };
const board = () => ({
  view: 'grid', activeLane: 'parent', currentMonth: '2026-09', themes: {}, spotlightOverrides: {},
  slotOverrides: {
    // Like the two live posts the review caught: a visual with its size, no TRUST line, no division.
    '2026-09-02': { themeId: 't5', note: 'Field crews closed the route.\n\nWe don\'t overpromise. We overdeliver.', image: IMG, imageMeta: clone(SIZE) },
    // Signature only: an empty tagline, which is not the same as no tagline.
    '2026-09-14': { themeId: 't6', divisionId: 'water', note: 'Two crews relined the main.', trustLine: 'Teamwork', tagline: '', image: IMG, imageMeta: clone(SIZE) },
  },
  triggeredEvents: [
    { id: 'ev1', date: '2026-09-03', themeId: 't7', subtype: 'company-industry', divisionId: '', trustLine: 'Trust', note: 'U1: Expo\n\nCaption: meet us on site.', image: IMG, imageMeta: clone(SIZE) },
  ],
  lanes: {
    water: { posts: [{ id: 'w1', date: '2026-09-10', category: 'site', note: '\nThis is where the water service comes together.', trustLine: '', tagline: '', image: IMG, imageMeta: clone(SIZE) }] },
    wireline: { posts: [] },
  },
});

// ---- the full editor ----
let st = board(), before = clone(st), pg = makePage(st);
pg.api.openPostEditor(mainSlot(pg, st, '2026-09-02', 'wireline')); pg.save();
t('full editor: Save with no edit leaves a U1 Main post exactly as stored', JSON.stringify(st.slotOverrides['2026-09-02']) === JSON.stringify(before.slotOverrides['2026-09-02']));
t('full editor: Save with no edit writes nothing and sends nothing', pg.log.saves === 0 && pg.log.pushes === 0);

st = board(); before = clone(st); pg = makePage(st);
pg.api.openPostEditor(eventSlot(pg, 'ev1')); pg.save();
t('full editor: Save with no edit leaves an event exactly as stored', JSON.stringify(st.triggeredEvents[0]) === JSON.stringify(before.triggeredEvents[0]));

st = board(); before = clone(st); pg = makePage(st);
pg.api.openPostEditor(mainSlot(pg, st, '2026-09-02', 'wireline'));
pg.type('pe-note', pg.els['pe-note'].value + ' Edited.'); pg.save();
let a = st.slotOverrides['2026-09-02'];
t('full editor: an edit to the note is saved', /Edited\.$/.test(a.note) && pg.log.saves === 1);
t('full editor: the visual and its recorded size survive an edit that does not touch them', a.image === IMG && JSON.stringify(a.imageMeta) === JSON.stringify(SIZE));

st = board(); pg = makePage(st);
pg.api.openPostEditor(eventSlot(pg, 'ev1'));
pg.type('pe-note', pg.els['pe-note'].value + ' Edited.'); pg.save();
a = st.triggeredEvents[0];
t('full editor: an event keeps its visual size and its type through a note edit', /Edited\.$/.test(a.note)
  && JSON.stringify(a.imageMeta) === JSON.stringify(SIZE) && a.subtype === 'company-industry' && a.id === 'ev1');

st = board(); pg = makePage(st);
pg.api.openPostEditor(mainSlot(pg, st, '2026-09-02', 'wireline'));
pg.els['pe-img-clear'].onclick(); pg.save();
a = st.slotOverrides['2026-09-02'];
t('full editor: Remove takes the visual and its size off together', !('image' in a) && !('imageMeta' in a));

st = board(); pg = makePage(st);
pg.api.openPostEditor(mainSlot(pg, st, '2026-09-14'));
pg.type('pe-note', 'Two crews relined the main. Edited.'); pg.save();
a = st.slotOverrides['2026-09-14'];
t('full editor: a signature-only post keeps its empty tagline through an edit', a.tagline === '' && JSON.stringify(a.imageMeta) === JSON.stringify(SIZE));

st = board(); st.slotOverrides['2026-09-02'].note = '\n' + st.slotOverrides['2026-09-02'].note; pg = makePage(st);
pg.api.openPostEditor(mainSlot(pg, st, '2026-09-02', 'wireline'));
t('full editor: the note field shows a stored leading line break', pg.els['pe-note'].value === st.slotOverrides['2026-09-02'].note);

// ---- the lane editor ----
st = board(); before = clone(st); pg = makePage(st);
pg.api.openLanePostEditor('water', 'w1'); pg.save();
t('lane editor: Save with no edit leaves a post whose note opens with a line break exactly as stored',
  JSON.stringify(st.lanes.water.posts[0]) === JSON.stringify(before.lanes.water.posts[0]));
t('lane editor: Save with no edit writes nothing and sends nothing', pg.log.saves === 0 && pg.log.pushes === 0);

st = board(); pg = makePage(st);
pg.api.openLanePostEditor('water', 'w1');
t('lane editor: the note field shows the stored leading line break', pg.els['lpe-note'].value === st.lanes.water.posts[0].note);
pg.type('lpe-note', pg.els['lpe-note'].value + ' Edited.'); pg.save();
a = st.lanes.water.posts[0];
t('lane editor: an edit to the note is saved with its leading line break', a.note.startsWith('\n') && /Edited\.$/.test(a.note));
t('lane editor: the visual size survives a note edit', JSON.stringify(a.imageMeta) === JSON.stringify(SIZE));

st = board(); before = clone(st); pg = makePage(st);
pg.api.openLanePostEditor('water', 'w1');
pg.els['lpe-date'].value = '2026-09-11'; pg.save();
a = st.lanes.water.posts[0];
t('lane editor: a date changed alone is saved, and nothing else moves', a.date === '2026-09-11'
  && JSON.stringify(Object.assign({}, a, { date: null })) === JSON.stringify(Object.assign({}, before.lanes.water.posts[0], { date: null })));

// ---- every control saves its own edit, and only that ----
// A review on 5 Dec 2026 narrowed the full editor's "nothing changed" check to the note and TRUST
// line, made the lane editor keep the stored category, and made an event keep its old date. All
// three passed every suite while dropping real edits in a browser. These press each control alone.
const pick = (pg, id, value) => { pg.els[id].value = value; pg.fire(id, 'change'); };
const only = (after, before, field) => JSON.stringify(Object.assign({}, after, { [field]: null })) === JSON.stringify(Object.assign({}, before, { [field]: null }));
for (const [what, id, value, field, expect] of [
  ['the theme picker', 'pe-theme', 't1', 'themeId', 't1'],
  ['the division picker', 'pe-div', 'water', 'divisionId', 'water'],
  ['the tagline picker', 'pe-tag', 'Built to Hold.', 'tagline', 'Built to Hold.'],
]) {
  st = board(); before = clone(st); pg = makePage(st);
  pg.api.openPostEditor(mainSlot(pg, st, '2026-09-02'));
  pick(pg, id, value); pg.save();
  a = st.slotOverrides['2026-09-02'];
  t('full editor: ' + what + ' alone is saved on a U1 Main post', a[field] === expect && pg.log.saves === 1);
  t('full editor: ' + what + ' alone keeps the note, the visual and its size', a.note === before.slotOverrides['2026-09-02'].note
    && a.image === IMG && JSON.stringify(a.imageMeta) === JSON.stringify(SIZE));
}
st = board(); pg = makePage(st);
pg.api.openPostEditor(mainSlot(pg, st, '2026-09-02'));
pick(pg, 'pe-theme', 't7'); pg.save();
t('full editor: switching a post to U1 Culture is saved', st.slotOverrides['2026-09-02'].themeId === 't7');

st = board(); before = clone(st); pg = makePage(st);
pg.api.openPostEditor(eventSlot(pg, 'ev1'));
pick(pg, 'pe-date-input', '2026-09-10'); pg.save();
a = st.triggeredEvents[0];
t('full editor: an event moved to another date is saved there, and nothing else moves', a.date === '2026-09-10' && a.id === 'ev1' && only(a, before.triggeredEvents[0], 'date'));
for (const [what, id, value, field] of [['division', 'pe-div', 'water', 'divisionId'], ['theme', 'pe-theme', 't2', 'themeId']]) {
  st = board(); before = clone(st); pg = makePage(st);
  pg.api.openPostEditor(eventSlot(pg, 'ev1'));
  pick(pg, id, value); pg.save();
  a = st.triggeredEvents[0];
  t('full editor: an event\'s ' + what + ' alone is saved, with its type and visual size kept', a[field] === value
    && a.subtype === 'company-industry' && JSON.stringify(a.imageMeta) === JSON.stringify(SIZE));
}

// A slot with nothing stored yet. Opening it and pressing Save made a new, empty post on the page
// Pages served on 4 Dec: 19 of them on live v145.
st = board(); before = clone(st); pg = makePage(st);
pg.api.openPostEditor(mainSlot(pg, st, '2026-09-04'));
pg.save();
t('full editor: Save with no edit on an empty slot creates no post', !('2026-09-04' in st.slotOverrides) && pg.log.saves === 0);
pg = makePage(st);
pg.api.openPostEditor(mainSlot(pg, st, '2026-09-04'));
pg.type('pe-note', 'Crews energized the new feeder.'); pg.save();
t('full editor: a note written on an empty slot is saved as a post', (st.slotOverrides['2026-09-04'] || {}).note === 'Crews energized the new feeder.');

st = board(); before = clone(st); pg = makePage(st);
pg.api.openLanePostEditor('water', 'w1');
pick(pg, 'lpe-cat', 'people'); pg.save();
a = st.lanes.water.posts[0];
t('lane editor: a category changed alone is saved, and nothing else moves', a.category === 'people' && only(a, before.lanes.water.posts[0], 'category'));

// None of the next four is in the live calendar on 4 Dec 2026. They hold what the fix promises
// whatever an editor pastes in later.
st = board(); st.slotOverrides['2026-09-14'].trustLine = '\nTeamwork'; pg = makePage(st);
pg.api.openPostEditor(mainSlot(pg, st, '2026-09-14'));
t('full editor: the TRUST field shows a stored leading line break', pg.els['pe-trust'].value === '\nTeamwork');

st = board(); st.lanes.water.posts[0].trustLine = '\nSafety'; before = clone(st); pg = makePage(st);
pg.api.openLanePostEditor('water', 'w1');
t('lane editor: the TRUST field shows a stored leading line break', pg.els['lpe-trust'].value === '\nSafety');
pg.save();
t('lane editor: Save with no edit keeps a TRUST line that opens with a line break', JSON.stringify(st.lanes.water.posts[0]) === JSON.stringify(before.lanes.water.posts[0]));

// A note pasted with Windows line ends comes back from the field with bare line feeds. A Save with
// no edit must not turn that into a change.
st = board(); st.lanes.water.posts[0].note = 'Line one.\r\nLine two.'; before = clone(st); pg = makePage(st);
pg.api.openLanePostEditor('water', 'w1'); pg.save();
t('lane editor: Save with no edit keeps a note stored with Windows line ends', JSON.stringify(st.lanes.water.posts[0]) === JSON.stringify(before.lanes.water.posts[0]));
pg = makePage(st);
pg.api.openLanePostEditor('water', 'w1');
pg.els['lpe-date'].value = '2026-09-12'; pg.save();
t('lane editor: a date change leaves a note with Windows line ends as stored', st.lanes.water.posts[0].note === 'Line one.\r\nLine two.' && st.lanes.water.posts[0].date === '2026-09-12');

st = board(); delete st.slotOverrides['2026-09-02'].image; pg = makePage(st);
pg.api.openPostEditor(mainSlot(pg, st, '2026-09-02', 'wireline'));
pg.els['pe-img-clear'].onclick(); pg.save();
t('full editor: Remove clears a leftover size on a post with no visual', !('imageMeta' in st.slotOverrides['2026-09-02']));

st = board(); pg = makePage(st);
pg.api.openLanePostEditor('wireline', null);
pg.type('lpe-note', 'A new post for the wireline page.'); pg.save();
t('lane editor: a new post is still written', st.lanes.wireline.posts.length === 1 && st.lanes.wireline.posts[0].note === 'A new post for the wireline page.');

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
