/* U1 brand gate, UI layer.
   Self-contained. Integration is one script tag after the app script.
   It wraps submitForApproval rather than editing app internals, so the host
   file changes by two lines and the gate can be pulled out again cleanly. */
(function () {
  'use strict';

  var BASELINE = window.U1_LEGACY_BASELINE || { keys: {} };
  var LEVEL_ORDER = { BLOCK: 0, ADVISE: 1, WARN: 2 };

  function themeMap() {
    var m = {};
    try {
      (BRAND_CONFIG.themes || []).forEach(function (t) {
        m[t.id] = { name: t.name, tagline: t.tagline || '',
                    act: !!t.bodyActivationRequired };
      });
    } catch (e) {
      // An empty map is not harmless: the gate reads theme names and the
      // body-activation flag out of it, so swallowing this downgrades the checks
      // without telling anyone the checks were downgraded.
      console.error('theme map could not be built, gate checks are degraded:', e && e.message);
    }
    return m;
  }
  function inferTheme(text, declared, TH) {
    if (declared && TH[declared]) return declared;
    var t = String(text || '').toLowerCase();
    if (t.indexOf('one company. every utility') > -1) return 't6';
    if (t.indexOf('from paper to field') > -1) return 't5';
    if (t.indexOf('built to hold') > -1) return 't1';
    return 't6';
  }

  // The app declares `let fb`, a lexical global that never lands on window.
  function FB() {
    try { return (typeof fb !== 'undefined' && fb) ? fb : null; } catch (e) { return null; }
  }

  /* Runs gate + scope over a calendar state. Defaults to the one being edited;
     the publish gate passes the state about to go live (2026-08-11).

     ownBase (2026-08-18): the state this editor started from. When present, a
     post identical to the editor's starting point is someone else's problem and
     is skipped entirely, so a submission blocks only on work THIS editor added
     or changed. Without it two unfixed posts in the shared calendar froze every
     editor's submission and the modal told them to fix posts they never wrote.
     liveExact (2026-12-03): the calendar that is live now, passed by the
     publish path alone, so a publish is judged on what it changes. Until then
     the publish path passed nothing and the owner judged the whole calendar on
     every publish. That put published work back on trial each time a rule
     changed: after Engineering replaced Consulting, fourteen posts tagged for
     Consulting stopped every publish, and the modal asked the owner to fix
     posts that had been live for months. See storedUnits below for what counts
     as untouched. */
  // JSON with the keys in one order, so two stored copies of a post compare
  // equal whatever order their fields came back in.
  function stableJson(v) {
    if (Array.isArray(v)) return '[' + v.map(stableJson).join(',') + ']';
    if (v && typeof v === 'object') {
      return '{' + Object.keys(v).sort().map(function (k) {
        return JSON.stringify(k) + ':' + stableJson(v[k]);
      }).join(',') + '}';
    }
    return JSON.stringify(v === undefined ? null : v);
  }

  /* Every post in a calendar exactly as it is stored, under the key the scope
     engine gives it. The publish check skips a post only when this matches
     what is live, field for field.

     The first version of that check (same day) borrowed the submit path's
     comparison, which covered only what a writer types. It leaves out
     imageMeta, and it cannot tell an empty tagline from no tagline, which
     decides whether the theme's default line applies. The gate reads both. So a
     version restore that changed only a video's length, or only dropped an
     empty tagline, counted as untouched and went live unjudged. A Second
     Reader built three such restores and all three got through.

     A key that turns up twice (a lane post with no id, or an id used twice in
     one lane) is left out, so those posts are always judged. */
  function storedUnits(st) {
    var m = {}, twice = {};
    function put(k, obj) { if (k in m) twice[k] = 1; m[k] = stableJson(obj); }
    var so = (st && st.slotOverrides) || {};
    Object.keys(so).forEach(function (date) { put('sched|' + date, so[date]); });
    ((st && st.triggeredEvents) || []).forEach(function (e, i) {
      put('event|' + e.date + '|' + (e.id || i), e);
    });
    var lanes = (st && st.lanes) || {};
    Object.keys(lanes).forEach(function (id) {
      ((lanes[id] || {}).posts || []).forEach(function (p) {
        var k = window.U1Scope.laneKey(id, p.id);
        if (!p.id) twice[k] = 1;
        put(k, p);
      });
    });
    Object.keys(twice).forEach(function (k) { delete m[k]; });
    return m;
  }

  // One wording for the duplicate finding. The submit gate raises it below and
  // the verdict refresh raises it in judgeDraft; two copies of the text would
  // make the same finding look like two different ones to the tick carry.
  function duplicateItem(dup) {
    return { level: 'BLOCK', rule: 'Duplicate across pages',
      why: 'This body also runs on the ' + dup.lane.name + ' lane. The same post never runs on two pages; a post that fits more than one division belongs on U1 Main.',
      change: 'Keep it on one lane, or move it to U1 Main.', quote: null };
  }

  function evaluateState(st, ownBase, liveExact) {
    var target = st || state;
    var TH = themeMap();
    // A post is skipped when it is exactly as stored in the editor's own
    // starting calendar (submit), or exactly as live (publish). One meaning of
    // "unchanged" for both since 2026-12-04: the whole stored post. Until then
    // the submit side compared what a writer types, so an editor who changed
    // only a lane post's visual or date was waved through here, and then the
    // publish dropped the change.
    var baseUnits = ownBase ? storedUnits(ownBase) : null;
    var liveUnits = liveExact ? storedUnits(liveExact) : null;
    var targetUnits = (baseUnits || liveUnits) ? storedUnits(target) : null;
    function sameIn(units, key) {
      return !!units && typeof units[key] === 'string' && units[key] === targetUnits[key];
    }
    function untouched(key) { return sameIn(liveUnits, key); }
    var scoped = window.U1Scope.resolve(target, BASELINE);
    var groups = [];
    scoped.forEach(function (r) {
      if (r.scope === 'silent') return;
      if (sameIn(baseUnits, r.post.key)) return;
      if (untouched(r.post.key)) return;
      var th = inferTheme(r.post.text, r.post.themeId, TH);
      var meta = TH[th] || { name: th, tagline: '', act: false };
      // Recalibrated 2026-08-10 (approved): the submitter's per-post tagline is the
      // DECLARATION of what the artwork carries. It wins over the theme default, and
      // body activation keys off the declared line, not the theme flag.
      var declared = (r.post.tagline !== undefined) ? r.post.tagline : meta.tagline;
      var needsAct = String(declared || '').trim().toLowerCase() === 'one company. every utility.';
      var items = window.U1Gate.checkPost({
        date: r.post.date, themeId: th, themeName: meta.name,
        tagline: declared, bodyActivationRequired: needsAct,
        text: r.post.text, trustLine: r.post.trustLine,
        image: r.post.image, imageMeta: r.post.imageMeta
      });
      items = window.U1Scope.applyScope(items, r.scope);
      if (!items.length) return;
      items.sort(function (a, b) { return LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level]; });
      groups.push({ date: r.post.date, theme: meta.name, legacy: r.legacy,
                    scope: r.scope, items: items });
    });
    // Division lanes (calendar v3, 2026-08-10): always governed, never legacy.
    // The lane metadata comes from the app's LANES table when present.
    var lanesDef = (typeof LANES !== 'undefined') ? LANES : [];
    var laneMap = (target && target.lanes) || {};
    lanesDef.forEach(function (l) {
      if (l.id === 'parent') return;
      (((laneMap[l.id] || {}).posts) || []).forEach(function (p) {
        if (sameIn(baseUnits, window.U1Scope.laneKey(l.id, p.id))) return;
        if (untouched(window.U1Scope.laneKey(l.id, p.id))) return;
        // Lane grandfathering (2026-08-18): lane posts in the frozen baseline are
        // legacy like parent posts. Untouched -> silent, edited -> advise, new ->
        // enforce. Before this every lane post was hardcoded governed, which
        // re-blocked lane work the owner had already published.
        var known = (BASELINE.keys || {})[window.U1Scope.laneKey(l.id, p.id)];
        var laneScope = known === undefined ? 'enforce'
                      : known === window.U1Scope.laneFingerprint(p) ? 'silent' : 'advise';
        if (laneScope === 'silent') return;
        var items2 = window.U1Gate.checkPost({
          date: p.date, themeId: '', themeName: l.name + ' lane',
          tagline: p.tagline || '', bodyActivationRequired: false,
          text: p.note, trustLine: p.trustLine,
          image: p.image, imageMeta: p.imageMeta,
          laneId: l.id, laneName: l.name, laneTag: l.tag
        });
        if (typeof findLaneDuplicate === 'function' && target === state) {
          var dup = findLaneDuplicate(l.id, p.id, p.note);
          if (dup) items2.push(duplicateItem(dup));
        }
        items2 = window.U1Scope.applyScope(items2, laneScope);
        if (!items2.length) return;
        items2.sort(function (a, b) { return LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level]; });
        groups.push({ date: p.date, theme: l.name + ' lane', legacy: laneScope === 'advise',
                      scope: laneScope, items: items2 });
      });
    });
    // Blocking posts first: what is stopping the submission has to be what the
    // editor reads first. Then advise, then warn-only, each by date.
    function rank(g) {
      if (g.items.some(function (i) { return i.level === 'BLOCK'; })) return 0;
      if (g.items.some(function (i) { return i.level === 'ADVISE'; })) return 1;
      return 2;
    }
    groups.sort(function (a, b) {
      var r = rank(a) - rank(b);
      return r !== 0 ? r : (a.date < b.date ? -1 : 1);
    });
    var all = groups.reduce(function (a, g) { return a.concat(g.items); }, []);
    return { groups: groups, all: all, canSubmit: window.U1Scope.canSubmit(all),
             blocks: all.filter(function (i) { return i.level === 'BLOCK'; }).length,
             advise: all.filter(function (i) { return i.level === 'ADVISE'; }).length,
             warns:  all.filter(function (i) { return i.level === 'WARN'; }).length };
  }


  /* Per-change publish gate (2026-08-18). Judges one changed unit at a time
     against exactly what caused the earlier whole-batch freeze: a single
     broken post held the entire proposal hostage, and the only way through
     was the owner overriding everything, blocked content included. Every
     changed key gets its own verdict here, tied to whoever changed it, so a
     clean change can go live regardless of what else nearby is not ready. */
  function evaluatePerChange(changes) {
    var TH = themeMap();
    var out = [];
    changes.forEach(function (c) {
      if (c.removed) { out.push({ key: c.key, date: c.date, pass: true, removed: true, items: [] }); return; }
      var obj = c.candidate.obj;
      var items;
      if (c.kind === 'lane') {
        var known = (BASELINE.keys || {})[window.U1Scope.laneKey(c.laneId, obj.id)];
        var laneScope = known === undefined ? 'enforce'
                      : known === window.U1Scope.laneFingerprint(obj) ? 'silent' : 'advise';
        // Name and tag come from the app's LANES table, as on the submit path above. Building
        // the tag from the id only worked while every id spelled its tag; the Engineering lane
        // keeps the id 'consulting' (renamed in place 2026-11-23), which spells neither of its tags.
        var laneDef = ((typeof LANES !== 'undefined') ? LANES : []).filter(function (l) { return l.id === c.laneId; })[0]
                      || { name: c.laneId, tag: '#' + c.laneId };
        items = laneScope === 'silent' ? [] : window.U1Gate.checkPost({
          date: obj.date, themeId: '', themeName: laneDef.name + ' lane',
          tagline: obj.tagline || '', bodyActivationRequired: false,
          text: obj.note, trustLine: obj.trustLine,
          image: obj.image, imageMeta: obj.imageMeta,
          laneId: c.laneId, laneName: laneDef.name, laneTag: laneDef.tag
        });
        items = window.U1Scope.applyScope(items, laneScope);
      } else {
        var th = inferTheme(obj.note, obj.themeId, TH);
        var meta = TH[th] || { name: th, tagline: '', act: false };
        var declared = ('tagline' in obj) ? obj.tagline : meta.tagline;
        var needsAct = String(declared || '').trim().toLowerCase() === 'one company. every utility.';
        var fp = window.U1Scope.fingerprint({ text: obj.note, trustLine: obj.trustLine, themeId: obj.themeId });
        var known2 = (BASELINE.keys || {})[c.key];
        var scope = known2 === undefined ? 'enforce' : known2 === fp ? 'silent' : 'advise';
        items = scope === 'silent' ? [] : window.U1Gate.checkPost({
          date: c.date, themeId: th, themeName: meta.name,
          tagline: declared, bodyActivationRequired: needsAct,
          text: obj.note, trustLine: obj.trustLine,
          image: obj.image, imageMeta: obj.imageMeta
        });
        items = window.U1Scope.applyScope(items, scope);
      }
      var pass = !items.some(function (i) { return i.level === 'BLOCK'; });
      out.push({ key: c.key, date: c.date, pass: pass, removed: false, items: items });
    });
    return out;
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  var STYLE = [
    '.u1g-back{position:fixed;inset:0;background:rgba(12,16,22,.62);z-index:99999;',
      'display:flex;align-items:flex-start;justify-content:center;padding:40px 16px;overflow:auto}',
    '.u1g-card{background:#fff;max-width:760px;width:100%;border-radius:10px;',
      'box-shadow:0 18px 60px rgba(0,0,0,.3);font-family:inherit;overflow:hidden}',
    '.u1g-head{padding:18px 22px;border-bottom:1px solid #e6e8ec}',
    '.u1g-h{font-size:17px;font-weight:700;color:#12161c;margin:0 0 4px}',
    '.u1g-sub{font-size:13px;color:#69707a;margin:0}',
    '.u1g-body{padding:6px 22px 4px;max-height:56vh;overflow:auto}',
    '.u1g-post{border-top:1px solid #eef0f3;padding:14px 0}',
    '.u1g-post:first-child{border-top:0}',
    '.u1g-pt{font-size:12px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:#8a9099;margin-bottom:9px}',
    '.u1g-item{display:flex;gap:10px;padding:9px 0}',
    '.u1g-pill{flex:0 0 auto;font-size:10px;font-weight:700;letter-spacing:.05em;border-radius:3px;',
      'padding:3px 6px;height:fit-content;line-height:1.1}',
    '.u1g-BLOCK{background:#fdeaea;color:#b3261e}',
    '.u1g-ADVISE{background:#fff3e0;color:#9a5b00}',
    '.u1g-WARN{background:#eef2f7;color:#5a6472}',
    '.u1g-rule{font-weight:650;color:#12161c;font-size:13.5px;margin-bottom:2px}',
    '.u1g-why{color:#464d57;font-size:13px;line-height:1.55;margin:0 0 5px}',
    '.u1g-do{color:#12161c;font-size:13px;line-height:1.55;margin:0}',
    '.u1g-do b{font-weight:650}',
    '.u1g-q{display:inline-block;background:#f4f6f8;border-radius:3px;padding:1px 5px;',
      'font-family:ui-monospace,Menlo,Consolas,monospace;font-size:12px;color:#3a424c;margin-top:4px}',
    '.u1g-foot{padding:14px 22px;border-top:1px solid #e6e8ec;display:flex;',
      'justify-content:space-between;align-items:center;gap:12px;background:#fafbfc}',
    '.u1g-note{font-size:12px;color:#69707a;margin:0}',
    '.u1g-btns{display:flex;gap:8px}',
    '.u1g-b{border:1px solid #d5d9df;background:#fff;color:#12161c;border-radius:6px;',
      'padding:8px 14px;font-size:13px;font-weight:600;cursor:pointer}',
    '.u1g-b.pri{background:#E0621E;border-color:#E0621E;color:#fff}'
  ].join('');

  function ensureStyle() {
    if (document.getElementById('u1g-style')) return;
    var s = document.createElement('style');
    s.id = 'u1g-style'; s.textContent = STYLE;
    document.head.appendChild(s);
  }

  function itemHtml(i) {
    return '<div class="u1g-item">' +
      '<span class="u1g-pill u1g-' + i.level + '">' + i.level + '</span>' +
      '<div><div class="u1g-rule">' + esc(i.rule) + '</div>' +
      '<p class="u1g-why">' + esc(i.why) + (i.legacyNote ? ' ' + esc(i.legacyNote) : '') + '</p>' +
      '<p class="u1g-do"><b>Change:</b> ' + esc(i.change) + '</p>' +
      (i.quote ? '<span class="u1g-q">' + esc(i.quote) + '</span>' : '') +
      '</div></div>';
  }

  function fmtDate(d) {
    try {
      var p = String(d).split('-');
      return new Date(+p[0], +p[1] - 1, +p[2])
        .toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
    } catch (e) { return d; }
  }

  function showAdvisory(res, onProceed, opts) {
    ensureStyle();
    var pub = !!(opts && opts.publish);
    var blocked = !res.canSubmit;
    var title = blocked
      ? (pub ? 'Not published. ' : 'Not submitted yet. ') + res.blocks + (res.blocks === 1 ? ' thing' : ' things') + ' to fix first.'
      : (pub ? 'Published. ' : 'Submitted. ') + (res.advise + res.warns) + ' note' + ((res.advise + res.warns) === 1 ? '' : 's') + ' for you.';
    var sub = blocked
      ? (pub
          ? 'These posts would go live carrying brand-rule violations. Fix them, or override and it goes on the record.'
          : 'These are the brand rules the calendar runs on. Fix them in the post and submit again.')
      : 'Nothing here blocked it. Worth a look while the post is still open.';

    var body = res.groups.map(function (g) {
      return '<div class="u1g-post"><div class="u1g-pt">' + fmtDate(g.date) + ' &middot; ' + esc(g.theme) +
        (g.legacy ? ' &middot; pre-dates the gate' : '') + '</div>' +
        g.items.map(itemHtml).join('') + '</div>';
    }).join('');

    var back = document.createElement('div');
    back.className = 'u1g-back';
    back.innerHTML = '<div class="u1g-card"><div class="u1g-head">' +
      '<p class="u1g-h">' + esc(title) + '</p><p class="u1g-sub">' + esc(sub) + '</p></div>' +
      '<div class="u1g-body">' + body + '</div>' +
      '<div class="u1g-foot"><p class="u1g-note">' +
        (blocked ? (pub ? 'Nothing went live. The proposal is untouched.' : 'Nothing was sent. Your work is saved.')
                 : (pub ? 'Live calendar updated.' : 'Sent to the owner for review.')) +
      '</p><div class="u1g-btns">' +
        '<button class="u1g-b" data-x="close">' + (blocked ? (pub ? 'Back' : 'Back to the post') : 'Close') + '</button>' +
        (blocked && (function () { var F = FB(); return F && F.isOwner; })()
          ? '<button class="u1g-b pri" data-x="force">' + (pub ? 'Override and publish' : 'Override and submit') + '</button>' : '') +
      '</div></div></div>';
    document.body.appendChild(back);
    back.addEventListener('click', function (e) {
      var x = e.target && e.target.getAttribute && e.target.getAttribute('data-x');
      if (x === 'close' || e.target === back) back.remove();
      if (x === 'force') { back.remove(); onProceed(true); }
    });
  }

  /* A failure the editor should know about is shown, not logged. The strip is
     dismissible and non-modal: it must never block the work it reports on. */
  function notice(msg) {
    try {
      var el = document.getElementById('u1g-notice');
      if (!el) {
        el = document.createElement('div');
        el.id = 'u1g-notice';
        el.style.cssText = 'position:fixed;bottom:14px;left:14px;right:14px;z-index:99997;' +
          'background:#3a2c14;color:#ffd9a0;border:1px solid #9a5b00;border-radius:8px;' +
          'padding:10px 40px 10px 14px;font-size:12.5px;line-height:1.5;box-shadow:0 8px 30px rgba(0,0,0,.35)';
        var x = document.createElement('button');
        x.textContent = '×';
        x.style.cssText = 'position:absolute;right:8px;top:6px;border:0;background:transparent;color:#ffd9a0;font-size:18px;cursor:pointer';
        x.onclick = function () { el.remove(); };
        el.appendChild(x);
        var span = document.createElement('span');
        span.id = 'u1g-notice-text';
        el.insertBefore(span, x);
        document.body.appendChild(el);
      }
      document.getElementById('u1g-notice-text').textContent = msg;
    } catch (e) { console.warn(msg); }
  }

  // One place to say "this failed", reachable from the inline app too. The app
  // had no such channel of its own: its failures went to console.warn or nowhere,
  // and sync-savestate has ten writers that overwrite each other within a second.
  // A warning nobody can see is the same as no warning.
  //
  // Assigned here, beside the function, not inside a publish path. The first
  // version of this line landed inside guardedPublish, where U1Notice would only
  // have existed after somebody published, which is exactly when you no longer
  // need it. Caught because the load was actually executed rather than eyeballed.
  window.U1Notice = notice;

  /* Writes the findings so the editor keeps them after the modal closes.
     One document per editor, replaced on every run (2026-08-18): the findings
     are derived state, so stale sets from earlier attempts only mislead. The
     override audit trail lives in /overrides and is untouched by this. */
  function writeReview(res) {
    if (typeof FIREBASE_ON === 'undefined' || !FIREBASE_ON || !fb.user) return;
    writeReviewFor(fb.user.uid, fb.user.email || '', res);
  }

  /* The same review doc, addressed to someone else. The owner's publish path
     judges an editor's changes and stamps l1 on THEIR proposal, so the reasons
     belong in THEIR panel. Writing to fb.user here would file the owner's
     verdict about somebody else's work under the owner's own name. */
  // The saved list as one document. A function of its own since 2026-12-02 so
  // the verdict refresh can write the same shape inside a transaction.
  function reviewDocFor(uid, email, res, carry) {
    return {
      toUid: uid,
      toEmail: email || '',
      reviewer: 'auto',
      level: 1,
      verdict: res.canSubmit ? 'notes' : 'changes-requested',
      counts: { block: res.blocks, advise: res.advise, warn: res.warns },
      items: res.groups.map(function (g) {
        return { date: g.date, theme: g.theme, legacy: !!g.legacy,
                 findings: g.items.map(function (i) {
                   return { level: i.level, rule: i.rule, why: i.why,
                            change: i.change, quote: i.quote || '',
                            done: !!(carry && carry.done && carry.done[g.date + '|' + i.rule]) };
                 }) };
      }),
      rulesVersion: (window.U1Gate && window.U1Gate.RULES_VERSION) || '',
      at: firebase.firestore.FieldValue.serverTimestamp(),
      read: !!(carry && carry.read)
    };
  }

  /* carry (2026-12-02), all optional and all absent on a submit:
       done  - keys of findings already ticked, so a re-check keeps them ticked
       read  - keep the list marked read when nothing in it changed
       quiet - a background re-check that fails logs and stops; it does not put
               a notice in front of someone who did nothing */
  function writeReviewFor(uid, email, res, carry) {
    try {
      if (typeof FIREBASE_ON === 'undefined' || !FIREBASE_ON || !uid) return;
      firebase.firestore().collection('reviews').doc('auto_' + uid).set(reviewDocFor(uid, email, res, carry)).catch(function (e) {
        console.warn('review write skipped:', e.message);
        if (carry && carry.quiet) return;
        notice('Your feedback list could not be saved to the server (' + e.message + '). The submission itself is not affected, but Review Feedback may show an older list. Tell Alex.');
      });
    } catch (e) { console.warn('review write error', e); }
  }

  /* Names a held change the way an editor would recognise it. The diff keys
     are machine shapes (sched|DATE, event|DATE|ID, lane|LANE|ID). */
  function labelForChange(key) {
    var p = String(key || '').split('|');
    if (p[0] === 'lane') return (p[1] || 'division') + ' lane';
    if (p[0] === 'event') return 'Event';
    return 'Scheduled post';
  }

  /* Held work gets its reasons written to the proposer's own panel. Without
     this the publish path stamped l1:'blocked' and left the editor staring at
     their previous submit's findings, which could be about other posts on
     other days. A status with no reasons is worse than no status.
     Caught 2026-08-28. */
  function writeHeldReview(uid, email, held) {
    if (!uid || !held || !held.length) return;
    var counts = { block: 0, advise: 0, warn: 0 };
    held.forEach(function (v) {
      (v.items || []).forEach(function (i) {
        if (i.level === 'BLOCK') counts.block += 1;
        else if (i.level === 'ADVISE') counts.advise += 1;
        else counts.warn += 1;
      });
    });
    writeReviewFor(uid, email, {
      canSubmit: false,
      blocks: counts.block, advise: counts.advise, warns: counts.warn,
      groups: held.map(function (v) {
        return { date: v.date, theme: labelForChange(v.key), legacy: false,
                 items: v.items || [] };
      })
    });
  }

  /* ---- A verdict belongs to the rulebook that produced it (2026-12-02) ----

     The findings list and the l1 stamp are saved when the gate runs and read
     back later, and nothing refreshed them when the rules changed. On 2 December
     the ban on #Engineering was lifted and deployed, and the panel went on
     showing "BLOCK Banned tag" on the very post it had been lifted for, because
     the list on screen was the one saved 35 minutes before the deploy. Reloading
     could not help: a reload reads the same saved list again. The owner was told
     the rule was fixed while his screen said the opposite.

     That was the fourth time this list disagreed with the gate (24 August,
     28 August, the l1Rules stamp of 16 October that nothing read, and this), and
     each earlier fix added one more moment at which the list is footnoted or
     rewritten. This closes the class instead. Whoever opens the page re-judges
     any draft whose saved verdict is older than the rulebook the page is
     running, and saves the result, so a rule change reaches every saved verdict
     without anyone resubmitting.

     Two properties keep it from doing harm. A verdict only ever moves FORWARD:
     a tab still running an older rulebook never overwrites a newer one, so two
     tabs on different versions cannot rewrite each other in turns. And the draft
     is judged exactly as a publish would judge it, merged onto live and change
     by change, so the list says what would happen if the owner published now.

     Rulebook versions are dates written YYYY-MM-DD, which sort as text. A
     version that does not sort after its predecessor breaks this ordering. */
  function rulesOlder(stored, current) {
    return !!(stored && current && String(stored) < String(current));
  }
  function rulesNewer(stored, current) {
    return !!(stored && current && String(stored) > String(current));
  }
  // Date and rule, and deliberately not the group's label. A submit labels a
  // group by its theme and a held publish labels it "Scheduled post", so a key
  // that carried the label dropped every tick on a list a held publish wrote.
  function findingKey(date, theme, rule) {
    return String(date) + '|' + String(rule);
  }

  // Ticks are somebody's work. A finding that still stands after the re-check
  // keeps its tick; a finding that is new starts open.
  function doneKeysOf(reviewDoc) {
    var m = {};
    ((reviewDoc && reviewDoc.items) || []).forEach(function (g) {
      (g.findings || []).forEach(function (f) { if (f.done) m[findingKey(g.date, g.theme, f.rule)] = true; });
    });
    return m;
  }
  function keysOfDoc(reviewDoc) {
    var out = [];
    ((reviewDoc && reviewDoc.items) || []).forEach(function (g) {
      (g.findings || []).forEach(function (f) { out.push(f.level + '|' + findingKey(g.date, g.theme, f.rule)); });
    });
    return out.sort();
  }
  function keysOfResult(res) {
    var out = [];
    ((res && res.groups) || []).forEach(function (g) {
      (g.items || []).forEach(function (i) { out.push(i.level + '|' + findingKey(g.date, g.theme, i.rule)); });
    });
    return out.sort();
  }
  function sameFindings(reviewDoc, res) {
    return JSON.stringify(keysOfDoc(reviewDoc)) === JSON.stringify(keysOfResult(res));
  }

  /* What the Review list may say about a draft stamped blocked. It claims a
     block only where the saved list is current and holds one. The stamp alone
     cannot carry that: the app saves a draft with set(), which replaces the
     document, sends l1 from the tab's memory and sends no l1Rules, so any
     editor's open tab can put an old 'blocked' back with nothing to say which
     rulebook it came from. Read from the list, the label cannot contradict
     what the panel shows, whatever the stamp says. */
  function blockedLabel(d, saved, current) {
    var plain = 'gate blocked their submit';
    if (!saved) return plain;
    if (rulesNewer(saved.rulesVersion, current)) return plain + ' (checked by newer rules than this page runs: reload)';
    // It does not say "checking again": this page cannot see whether the
    // re-check ran (2026-12-04, the same fix as the panel note).
    if (!saved.rulesVersion || rulesOlder(saved.rulesVersion, current)) return 'checked under an older rulebook, so not a current block; reload (Ctrl+F5) if it stays';
    var ra = saved.at && saved.at.seconds, pa = d && d.updatedAt && d.updatedAt.seconds;
    if (ra && pa && (pa - ra) > 2) return 'edited since the gate last checked it';
    var open = 0, blocks = 0;
    (saved.items || []).forEach(function (g) {
      (g.findings || []).forEach(function (f) { if (f.level === 'BLOCK') blocks += 1; if (!f.done) open += 1; });
    });
    if (!blocks) return 'in progress (not submitted)';
    return plain + (open ? ' \u00b7 ' + open + ' to fix' : '');
  }

  /* Per-change verdicts, shaped like the result a submit produces so one writer
     stores both. labels[i] names the post behind verdicts[i]. */
  function resultFromVerdicts(verdicts, labels) {
    var groups = [], blocks = 0, advise = 0, warns = 0;
    (verdicts || []).forEach(function (v, i) {
      if (v.removed || !(v.items && v.items.length)) return;
      v.items.forEach(function (it) {
        if (it.level === 'BLOCK') blocks += 1;
        else if (it.level === 'ADVISE') advise += 1;
        else warns += 1;
      });
      groups.push({ date: v.date, theme: (labels && labels[i]) || labelForChange(v.key),
                    legacy: v.items.some(function (it) { return !!it.legacyNote; }), items: v.items });
    });
    groups.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    return { canSubmit: blocks === 0, blocks: blocks, advise: advise, warns: warns, groups: groups };
  }

  /* The decision and the writes, with every outside thing passed in, so the node
     suite runs this exact function against a fake store.
       io: { current, liveReady, isOwner, myUid, tried, known,
             getReview(uid) -> Promise(saved list or null), judge(draft) -> result,
             commit(uid, expect, list, stamp) -> Promise('written' or why not) }
     Resolves to a short line saying what it did, which the suite reads. */
  function refreshVerdictWith(io, uid, d) {
    var say = function (s) { return Promise.resolve(s); };
    if (!uid || !d || !d.state) return say('skip: no draft');
    if (!io.current) return say('skip: this page cannot tell which rulebook it runs');
    // Before live arrives every post in the draft looks new, and judging that
    // would write a verdict about a calendar nobody is looking at. Not marked as
    // tried, so the next render after live lands does the work.
    if (!io.liveReady) return say('skip: live calendar not loaded yet');
    if (!io.isOwner && uid !== io.myUid) return say('skip: not this reader\'s draft');
    if (rulesNewer(d.l1Rules, io.current)) return say('skip: stamped by a newer rulebook than this page runs');
    var stampOld = rulesOlder(d.l1Rules, io.current);
    if (!stampOld && io.known[uid]) return say('skip: already current');
    var at = (d.updatedAt && d.updatedAt.seconds) ? d.updatedAt.seconds : 0;
    var tryKey = uid + '|' + (d.l1Rules || '') + '|' + at + '|' + io.current;
    if (io.tried[tryKey]) return say('skip: already tried for this version of the draft');
    io.tried[tryKey] = true;
    return io.getReview(uid).then(function (prev) {
      if (prev && rulesNewer(prev.rulesVersion, io.current)) {
        return 'skip: list written by a newer rulebook than this page runs';
      }
      var listOld = !!prev && (!prev.rulesVersion || rulesOlder(prev.rulesVersion, io.current));
      if (!stampOld && !listOld) { io.known[uid] = true; return 'skip: already current'; }
      var res;
      // Fail closed, as the submit path does. A check that cannot run leaves
      // what is saved alone; it never writes a verdict it did not reach.
      try { res = io.judge(d); }
      catch (e) {
        console.warn('verdict refresh: the check could not run, nothing was changed:', e && e.message);
        return 'skip: the check could not run';
      }
      var same = sameFindings(prev, res);
      var clean = !!res.canSubmit;
      // Only a stamp that is itself a verdict gets replaced. 'unchecked' means
      // nobody has submitted, and a re-check is not a submission.
      var hadVerdict = (d.l1 === 'clean' || d.l1 === 'blocked');
      // The server refuses an editor's write of submitted:true with any l1 but
      // 'clean', so an editor's page leaves that stamp for the owner's page.
      var mayStamp = io.isOwner || !(d.submitted === true && !clean);
      var stamp = (hadVerdict && mayStamp) ? { l1: clean ? 'clean' : 'blocked', l1Rules: io.current } : null;
      // The list and the stamp go in ONE write, and only if the draft is still
      // the one that was judged. The first version judged the draft as it was at
      // render time and saved without looking again: an editor who fixed a post
      // and resubmitted clean in that gap had a block written back over it, and
      // nothing corrected it afterwards because the stamp by then read current.
      // An unchanged list keeps its read flag, so nobody is told about news that
      // is not news; a changed one is unread, which is how its owner learns a
      // block has gone or a new one has arrived.
      return io.commit(uid, { at: at, l1: d.l1 || '', l1Rules: d.l1Rules || '' },
        { email: d.email || (prev && prev.toEmail) || '', res: res,
          carry: { done: doneKeysOf(prev), read: same ? !!(prev && prev.read) : false } }, stamp)
        .then(function (outcome) {
          // Not marked known, and the try key belongs to the version that was
          // judged, so the render that follows the draft's change starts again.
          if (outcome !== 'written') return 'skip: nothing saved, ' + outcome;
          io.known[uid] = true;
          return 'refreshed: ' + (clean ? 'clean' : 'blocked') + (same ? ', same list' : ', list changed');
        });
    });
  }

  // Reachable at load, like U1Notice, so the node suite can hold these to their contract.
  window.U1Verdict = { rulesOlder: rulesOlder, rulesNewer: rulesNewer, doneKeysOf: doneKeysOf,
                       sameFindings: sameFindings, resultFromVerdicts: resultFromVerdicts,
                       refreshWith: refreshVerdictWith, blockedLabel: blockedLabel, reviewDocFor: reviewDocFor };

  var VERDICT_MEMO = { tried: {}, known: {} };

  /* A draft judged for the refresh: merged onto what is live now, change by
     change as a publish judges it, PLUS the one check only submit ran.

     The first version stopped at the per-change judge. That judge has no
     "Duplicate across pages" check; submit adds it, and a publish never has. So
     a draft that submit blocks for a duplicate came back from the refresh
     clean, with a clean stamp: the panel contradicting the gate in the lenient
     direction, which is the one that lets something through. Found by the
     Second Reader on 2026-12-02, after that version was live.

     The rule now: this judge must find everything submit finds, and if it
     cannot run a check submit runs, it does not run at all. A refresh that
     cannot check for duplicates writes nothing, exactly as a gate that crashes
     writes nothing. verdict_refresh_test holds the two judges to the same
     findings on shared drafts, so a rule added to submit alone fails the build
     instead of quietly reopening this. */
  function judgeDraft(d) {
    var live = window.liveOrDefault();
    var merged = window.mergeOntoLive(live, d.baseState, d.state);
    var changes = window.U1Scope.diffAgainstLive(merged, live);
    var TH = themeMap();
    var labels = changes.map(function (c) {
      if (c.removed || !c.candidate || !c.candidate.obj) return '';
      if (c.kind === 'lane') {
        var def = ((typeof LANES !== 'undefined') ? LANES : []).filter(function (l) { return l.id === c.laneId; })[0];
        return (def ? def.name : c.laneId) + ' lane';
      }
      var th = inferTheme(c.candidate.obj.note, c.candidate.obj.themeId, TH);
      return (TH[th] || { name: th }).name;
    });
    var verdicts = evaluatePerChange(changes);
    if (typeof findLaneDuplicate !== 'function') throw new Error('the duplicate check is not available on this page');
    changes.forEach(function (c, i) {
      if (c.removed || c.kind !== 'lane' || !c.candidate || !c.candidate.obj) return;
      var obj = c.candidate.obj;
      var known = (BASELINE.keys || {})[window.U1Scope.laneKey(c.laneId, obj.id)];
      var laneScope = known === undefined ? 'enforce'
                    : known === window.U1Scope.laneFingerprint(obj) ? 'silent' : 'advise';
      if (laneScope === 'silent') return;
      var dup = findLaneDuplicate(c.laneId, obj.id, obj.note, merged);
      if (!dup) return;
      var extra = window.U1Scope.applyScope([duplicateItem(dup)], laneScope);
      verdicts[i].items = (verdicts[i].items || []).concat(extra);
      if (extra.some(function (x) { return x.level === 'BLOCK'; })) verdicts[i].pass = false;
    });
    return resultFromVerdicts(verdicts, labels);
  }

  function refreshVerdict(uid, d) {
    try {
      var F = FB();
      if (typeof FIREBASE_ON === 'undefined' || !FIREBASE_ON || !F || !F.user) return Promise.resolve('skip: not signed in');
      if (typeof window.mergeOntoLive !== 'function' || !window.U1Scope) return Promise.resolve('skip: page not ready');
      var db = firebase.firestore();
      // An existence test only. The live state itself is read through
      // liveOrDefault() in judgeDraft, never passed raw.
      var liveIn = !!window.__liveState;
      var io = {
        current: (window.U1Gate && window.U1Gate.RULES_VERSION) || '',
        liveReady: liveIn,
        isOwner: !!F.isOwner, myUid: F.user.uid,
        tried: VERDICT_MEMO.tried, known: VERDICT_MEMO.known,
        getReview: function (u) {
          return db.collection('reviews').doc('auto_' + u).get().then(function (s) { return s.exists ? s.data() : null; });
        },
        judge: judgeDraft,
        commit: function (u, expect, list, stamp) {
          var propRef = db.collection('proposals').doc(u);
          var listRef = db.collection('reviews').doc('auto_' + u);
          // A transaction, so the draft is read again at the moment of writing
          // and the write is refused if anyone saved it in between. tx.update,
          // not a merge: a draft published and deleted meanwhile stays deleted.
          return db.runTransaction(function (tx) {
            return tx.get(propRef).then(function (snap) {
              if (!snap.exists) return 'the draft is gone';
              var cur = snap.data() || {};
              var curAt = (cur.updatedAt && cur.updatedAt.seconds) ? cur.updatedAt.seconds : 0;
              if (curAt !== expect.at || (cur.l1 || '') !== expect.l1 || (cur.l1Rules || '') !== expect.l1Rules) {
                return 'the draft changed while it was being checked';
              }
              tx.set(listRef, reviewDocFor(u, list.email, list.res, list.carry));
              if (stamp) {
                tx.update(propRef, { l1: stamp.l1, l1Rules: stamp.l1Rules,
                                     l1At: firebase.firestore.FieldValue.serverTimestamp() });
              }
              return 'written';
            });
          }).then(function (outcome) {
            // This reader's own open draft carries the verdict in memory and
            // writes it back on the next save, so memory has to agree.
            if (outcome === 'written' && stamp && u === F.user.uid && F.editing && typeof F.l1 === 'string') {
              F.l1 = stamp.l1;
              if (typeof updateModeIndicator === 'function') updateModeIndicator();
            }
            return outcome;
          });
        }
      };
      return refreshVerdictWith(io, uid, d).then(function (what) {
        if (what.indexOf('refreshed') === 0) console.info('U1 gate: verdict for ' + (d.email || uid) + ' ' + what);
        return what;
      }).catch(function (e) { console.warn('verdict refresh failed:', e && e.message); return 'skip: failed'; });
    } catch (e) { console.warn('verdict refresh error:', e && e.message); return Promise.resolve('skip: error'); }
  }

  /* The owner's page refreshes every draft from its Review list, which renders
     on load and again whenever a draft changes. An editor's page does the
     editor's own draft once, here, when sign-in and the live calendar are both
     in. Skipped where there is no Firebase at all, which is the node suite. */
  (function ownDraftOnce() {
    if (typeof firebase === 'undefined') return;
    var n = 0;
    (function poll() {
      var F = FB();
      if (F && F.user && window.__liveState && window.U1Gate) {
        if (F.isOwner) return;
        firebase.firestore().collection('proposals').doc(F.user.uid).get()
          .then(function (s) { if (s.exists) refreshVerdict(F.user.uid, s.data()); })
          .catch(function (e) { console.warn('verdict refresh: own draft not read:', e.message); });
        return;
      }
      if (++n < 240) setTimeout(poll, 500);
    })();
  })();

  /* Stamps the review pipeline stage on the proposal.
     l1 is the automatic gate result. l2 is the judgement stage and is only ever
     set to pending here; moving it to in-review or done is the owner's or the
     service account's job, and the rules enforce that. */
  function markStages(clean) {
    try {
      if (typeof FIREBASE_ON === 'undefined' || !FIREBASE_ON || !fb.user) return;
      // l2 is server-owned since 2026-08-18 night; the client stamps l1 only.
      // l1Rules records WHICH rulebook produced this verdict (2026-10-16). A
      // long-open tab keeps running the gate it loaded, so a verdict can be
      // stamped by rules that have since changed: a review written on
      // 2026-10-15 carried rulesVersion 2026-08-28, eight days after the
      // rulebook moved. Without this field a stale verdict and a current one
      // are the same two words on the proposal.
      var patch = { l1: clean ? 'clean' : 'blocked',
                    l1Rules: (window.U1Gate && window.U1Gate.RULES_VERSION) || '',
                    l1At: firebase.firestore.FieldValue.serverTimestamp() };
      // merge, not update: the proposal doc may still be mid-write from the
      // app's own save when this runs.
      firebase.firestore().collection('proposals').doc(fb.user.uid)
        .set(patch, { merge: true })
        .catch(function (e) {
          console.warn('stage stamp skipped:', e.message);
          notice('The review stage could not be recorded on the server (' + e.message + '). Your submission may not appear as ready in the Review tab. Tell Alex.');
        });
    } catch (e) {}
  }

  /* An override is a decision on the record: who, when, what was pushed through.
     Immutable by rule. Added 2026-08-11 with the server-side enforcement. */
  function logOverride(kind, res, note) {
    try {
      var F = FB();
      if (typeof FIREBASE_ON === 'undefined' || !FIREBASE_ON || !F || !F.user) return;
      var rules = [];
      (res.groups || []).forEach(function (g) {
        (g.items || []).forEach(function (i) {
          if (i.level === 'BLOCK') rules.push(g.date + ' ' + g.theme + ': ' + i.rule);
        });
      });
      firebase.firestore().collection('overrides').add({
        kind: kind,
        by: F.user.email || '',
        uid: F.user.uid,
        blocks: res.blocks,
        rules: rules,
        note: note || '',
        at: firebase.firestore.FieldValue.serverTimestamp()
      }).catch(function (e) { console.warn('override log skipped:', e.message); });
    } catch (e) {}
  }

  /* Stamps the gate verdict on the client state BEFORE the app writes the
     proposal, so submitted:true and l1:'clean' land in one document. The
     server rule refuses a submitted proposal whose l1 is not clean, so the
     order matters (2026-08-11). */
  function stampVerdict(clean) {
    var F = FB();
    if (!F) return;
    F.l1 = clean ? 'clean' : 'blocked';
  }

  function install() {
    if (typeof window.submitForApproval !== 'function') return false;
    if (window.__u1gInstalled) return true;
    var original = window.submitForApproval;
    var F0 = FB();
    window.__u1gOwner = !!(F0 && F0.isOwner);

    window.submitForApproval = function () {
      var res;
      // Fail CLOSED (2026-08-18). This catch used to stamp l1 clean and submit
      // unchecked, so a crash in the gate certified a post as having passed it.
      // A gate that cannot run refuses and says so; it never vouches blind.
      try { res = evaluateState(state, FB() && FB().baseState); }
      catch (e) {
        console.warn('U1 gate error, submission refused:', e);
        notice('The brand check itself failed to run (' + (e && e.message ? e.message : e) + '), so nothing was submitted. Reload the page and try again; if it repeats, tell Alex.');
        return;
      }

      if (!res.all.length) {
        stampVerdict(true);
        original.apply(this, arguments);
        markStages(true);
        // Write the empty result too. Skipping it left the previous attempt's
        // findings in place forever, so a post fixed to perfection still showed
        // its old blocks and the gate looked broken (caught 2026-08-25).
        writeReview(res);
        return;
      }

      if (res.canSubmit) {
        stampVerdict(true);
        original.apply(this, arguments);
        markStages(true);
        writeReview(res);
        showAdvisory(res, function () {});
        return;
      }
      stampVerdict(false);
      markStages(false);
      writeReview(res);
      showAdvisory(res, function (force) {
        if (force) { logOverride('submit', res, 'blocked submit pushed through by owner'); stampVerdict(true); original.call(window); markStages(true); }
      });
    };
    window.__u1gInstalled = true;

  /* Per-post publish (2026-08-18). This is the fix for the freeze: a proposal
     is no longer accepted or refused as one unit. Every changed post is judged
     on its own; whatever clears goes live, whatever does not stays exactly as
     drafted in the editor's own proposal, held for them to fix, never lost and
     never blocking anyone else's clean work. */
  function publishPerPost(candidateState, source, proposalId, proposerEmail, notifyOwner) {
    // {} here re-judged every existing post as new, sending the whole board
    // back through the gate. See liveOrDefault in the HTML.
    var live = window.liveOrDefault();
    var changes = window.U1Scope.diffAgainstLive(candidateState, live);
    var verdicts = evaluatePerChange(changes);
    var passKeys = {};
    verdicts.forEach(function (v) { if (v.pass) passKeys[v.key] = 1; });
    var held = verdicts.filter(function (v) { return !v.pass; });
    var toPublish = window.U1Scope.applySelectedChanges(live, changes, passKeys);
    var nothingChanged = JSON.stringify(toPublish) === JSON.stringify(live);

    // A move is two changes underneath and one change to the editor: its old half
    // is never counted. A held move then counts nothing, and a move that goes
    // through counts once. With nothing passed, heldMoves returns every old half.
    var moves = Object.keys(window.U1Scope.heldMoves ? window.U1Scope.heldMoves(changes, {}) : {}).length;
    var result = { publishedCount: changes.length - held.length - moves, held: held, published: !nothingChanged };

    var afterPublish = function () {
      // The proposal doc is kept alive only when real work is still held; a
      // clean sweep behaves exactly like the old all-or-nothing publish.
      if (!proposalId) return Promise.resolve(result);
      if (!held.length) {
        // Nothing of theirs is held any more, so the list saying otherwise goes
        // too. Until 2026-12-02 only a held publish rewrote the list: a clean
        // one deleted the draft and left its old blocks on screen until that
        // editor's next submit, for posts that were by then live.
        writeReviewFor(proposalId, proposerEmail,
          { canSubmit: true, blocks: 0, advise: 0, warns: 0, groups: [] }, { quiet: true });
        return firebase.firestore().collection('proposals').doc(proposalId).delete()
          .catch(function () {}).then(function () { return result; });
      }
      // The reasons go to the proposer before the block is stamped, so the
      // panel is never newer than the status it explains.
      writeHeldReview(proposalId, proposerEmail, held);
      return firebase.firestore().collection('proposals').doc(proposalId).set({
        baseVersion: window.__liveVersion || 0,
        baseState: fbClone(window.liveOrDefault()),
        // The draft moves with its base. Writing a fresh baseState while
        // leaving the old draft in place made every post published in the
        // meantime look deleted: present in the new base, absent from the
        // stale state. candidateState is new-live plus whatever was held,
        // which is exactly what this editor should still be looking at.
        // Caught 2026-08-28, when a draft carried three deletion orders for
        // posts its owner had never seen.
        state: fbClone(candidateState),
        submitted: false,
        l1: 'blocked',
        l1Rules: (window.U1Gate && window.U1Gate.RULES_VERSION) || '',
        l1At: firebase.firestore.FieldValue.serverTimestamp()
      }, { merge: true }).catch(function (e) { console.warn('proposal follow-up write skipped:', e.message); })
        .then(function () { return result; });
    };

    if (nothingChanged) {
      return afterPublish();
    }

    var msg = held.length
      ? ('The owner published ' + result.publishedCount + ' of your changes as v{V}. ' +
         held.length + ' still need work, and are sitting in your draft, unchanged.')
      : (notifyOwner || 'Your proposal was approved and published as v{V}.');

    return guardedPublish(toPublish, window.__liveVersion || 0, source, proposalId, msg, true)
      .then(afterPublish);
  }

    window.U1GateUI = { evaluate: evaluateState, show: showAdvisory, publishPerPost: publishPerPost,
      refreshVerdict: refreshVerdict,
      blockedLabel: function (d, saved) { return blockedLabel(d, saved, (window.U1Gate && window.U1Gate.RULES_VERSION) || ''); },
      verdictIsOlder: function (v) { return rulesOlder(v, (window.U1Gate && window.U1Gate.RULES_VERSION) || ''); } };
    return true;
  }

  /* Publish gate (2026-08-11). guardedPublish is the single choke point for every
     path that writes the live calendar: direct publish, rebase and publish, and
     version restore. Wrapping it closes the owner-shaped hole, where edits made
     and published directly never met the gate. */
  function installPublish() {
    if (typeof window.guardedPublish !== 'function') return false;
    if (window.__u1gPublishInstalled) return true;
    var orig = window.guardedPublish;
    window.guardedPublish = function (stateObj, expectedVersion, source, proposalId) {
      // Every branch returns a real promise now (2026-08-18): publishPerPost
      // depends on that to know whether its already-filtered, should-always-
      // pass payload genuinely went live, rather than silently reporting
      // success on a call that actually stopped for a manual click.
      var self = this, args = arguments, res;
      // Judged against what is live now (2026-12-03). A post that is already
      // live and comes through exactly as stored was checked under the rulebook
      // of its day, and a later rule change does not hold up someone else's
      // publish. A post that differs from live in any stored field is judged,
      // which is what keeps a version restore inside the gate, since it has no
      // other. With no live calendar loaded there is nothing to compare with,
      // so the whole state is judged, as it was before.
      var liveNow = window.__liveState || null;
      try { res = evaluateState(stateObj, null, liveNow); }
      catch (e) {
        console.warn('U1 gate error on publish:', e);
        if (confirm('The brand check itself failed to run, so this publish is UNCHECKED.\n\nPublish anyway?')) return orig.apply(self, args);
        return Promise.reject(new Error('publish cancelled: gate error, not confirmed'));
      }
      if (res.canSubmit) return orig.apply(self, args);
      // A version restore lands here whenever it brings back a post the
      // current rules refuse: the restore has no gate of its own. From
      // publishPerPost it should never fire, since that path sends only what
      // it already gated clean; if it does, something disagrees with itself,
      // and that is worth a loud modal, not a silent false success.
      return new Promise(function (resolve, reject) {
        showAdvisory(res, function (force) {
          if (force) { logOverride('publish', res, String(source || '')); resolve(orig.apply(self, args)); }
          // Nothing reaches this line today: Back closes the modal without
          // calling back, so the publish stays unanswered and nothing goes live.
          else reject(new Error('publish held: the publish check found a block the per-post check did not'));
        }, { publish: true });
      });
    };
    window.__u1gPublishInstalled = true;
    return true;
  }

  var tries = 0;
  (function wait() {
    var a = install(), b = installPublish();
    if (a && b) return;
    if (++tries > 60) { console.warn('U1 gate: submit or publish hook not found'); return; }
    setTimeout(wait, 250);
  })();
})();
