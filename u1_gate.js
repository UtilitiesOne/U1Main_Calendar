/* U1 Level-1 pre-submit gate.
   Deterministic checks only. BLOCK stops submission; WARN escalates to Level 2.
   No copy is ever written here: every item says what is wrong and what to change. */
(function (root) {
  'use strict';

  var SIGNATURE = "We don't overpromise. We overdeliver.";

  var TAX = {
    parent: ['#UtilitiesOne'],
    brandLine: ['#OneCompanyEveryUtility', '#BuiltToHold', '#FromPaperToField', '#OneWay', '#HardWorkIsTheRise'],
    ethos: ['#Overdeliver', '#SelfPerform'],
    division: ['#PowerDelivery', '#Wireline', '#Wireless', '#Water', '#Renewable',
               '#DataCenters', '#Fulfillment', '#Engineering', '#UtilitiesOneEngineering'],
    // Engineering was Consulting until 2026-11-23, renamed in place as its LinkedIn page was.
    // #Engineering was banned as a generic catch-all from before it was a division's name, and
    // the rename worked around that with the page's full name. Alex lifted the ban 2026-12-02,
    // after it held a U1 Main post tagged with the division's own name: Engineering tags the way
    // the other seven do. The long form stays listed so nothing tagged that way stops passing.
    workType: ['#GridModernization', '#FiberDeployment', '#CleanEnergy', '#WaterInfrastructure',
               '#DataCenterPower', '#GridHardening', '#5GDensification']
  };
  var ALL_TAGS = TAX.parent.concat(TAX.brandLine, TAX.ethos, TAX.division, TAX.workType);

  // Generic catch-alls and legacy-category tags banned on the rebalance surface.
  var BANNED_TAGS = ['#Construction', '#Project', '#Projects', '#Infrastructure',
                     '#Telecommunications', '#Telecom', '#UtilityServices', '#ProjectDelivery'];

  var TAGLINE_TO_TAG = {
    'one company. every utility.': '#OneCompanyEveryUtility',
    'built to hold.': '#BuiltToHold',
    'from paper to field.': '#FromPaperToField',
    'one way. talent finds its lane.': '#OneWay',
    'talent is the entry. hard work is the rise.': '#HardWorkIsTheRise'
  };

  var RETIRED_LINES = [
    { pat: /eight\s+specialt(y|ies)/i, what: '"Eight specialties" framing (lineup line #3, retired 2026-06-08)' },
    { pat: /one operating company across every utility/i, what: '"One operating company across every utility we serve" (line #2, retired 2026-06-16)' }
  ];

  var CONSUMER_WORDS = /\b(your home|homes|household|households|family|families|resident|residents|subscriber|subscribers|homeowner)\b/i;

  // Older, usefulness sense of "utility". Brand name is stripped before this runs.
  var ACTIVATION = /(the utility of|its utility|utility (?:\w+\s+)?(?:brings|shows|proves|is)|proves? its utility|earns? its utility|prove its utility|useful\b|usefulness|the use of)/i;

  // "visual:" and "caption:" are the team's working convention for splitting the
  // graphic brief from the post copy in one field. Not leftovers, not flagged.
  var LEFTOVERS = [
    { pat: /docs\.google\.com/i, what: 'internal Google Doc link left in the copy' },
    { pat: /(read the full article|read our latest blog)\s*:?\s*(?:\n|$)/i, what: 'placeholder link text with no URL after it' },
    { pat: /@Utilities\s+One/i, what: 'raw @ mention left in the copy' },
    { pat: /\bTBD\b|\bLorem\b/i, what: 'placeholder text left in the copy' }
  ];

  function tagsIn(text) {
    var m = text.match(/#[A-Za-z][A-Za-z0-9_]*/g) || [];
    var seen = {}, out = [];
    m.forEach(function (t) { var k = t.toLowerCase(); if (!seen[k]) { seen[k] = 1; out.push(t); } });
    return out;
  }
  function eqi(a, b) { return String(a).toLowerCase() === String(b).toLowerCase(); }
  function inListI(tag, list) {
    return list.some(function (x) { return eqi(x, tag); });
  }
  function item(level, rule, why, change, quote) {
    return { level: level, rule: rule, why: why, change: change, quote: quote || null };
  }

  /* People and moments: the Career Arc and U1 Culture themes. Welcomes,
     promotions, awards, expos, remembrance days, public holidays. This content
     is not the rebalance surface, so the rules written for the rebalance
     surface do not apply to it (Alex 2026-10-16, after a holiday post was
     blocked for carrying two tags and told to add a brand line). The signature
     and tag-taxonomy exemptions already keyed off these two themes; this names
     the class so every rule that should skip it reads the same test. */
  function isPeopleMoment(post) {
    return !!post && (post.themeId === 't2' || post.themeId === 't7');
  }

  /* U1 Culture on its own: holidays, remembrance days, expos, awards. The
     Career Arc is people content with a real line of its own ("One Way. Talent
     finds its lane."), so it keeps its visual tagline and is not in here. A
     holiday visual carries no brand line at all (Alex 2026-10-16). */
  function isCulture(post) {
    return !!post && post.themeId === 't7';
  }

  /* Checks shared by every surface: AI tells, retired lines, production leftovers,
     TRUST line, consumer register, triadic lists. Factored out 2026-08-10 so the
     parent path and the division-lane path run one implementation. */
  // The visual is part of the post, not decoration: a body without artwork is an
  // incomplete post, and an asset we do not host is not an asset. Locked by Alex
  // 2026-08-11 (image is a BLOCK; consistency is what the owner reads first).
  var OWN_BUCKET = /^https:\/\/firebasestorage\.googleapis\.com\/v0\/b\/u1-calendar\.firebasestorage\.app\//i;
  var MIN_IMAGE_WIDTH = 1080;

  /* A visual is an image or a video (2026-10-07). Presence and our-library are the
     same test for both, because a post is incomplete without artwork whatever kind
     it is, and an asset we do not host is not an asset either way.

     What differs is the shape test. The image numbers stay exactly as they were.

     Provenance of the video numbers, because they are not all the same kind of
     thing. The 256x144 floor and the 1:2.4 to 2.4:1 crop band are LinkedIn's,
     taken from third-party specs guides that agree with each other rather than
     from LinkedIn's own documentation, checked 2026-10-07; treat them as working
     numbers and re-check them if a clip is ever refused at the platform.
     MIN_VIDEO_WIDTH and MAX_VIDEO_SECONDS are OURS. LinkedIn allows ten minutes;
     three is our cap because it bounds what the upload accepts and what the
     safety review has to watch. */
  var MIN_VIDEO_WIDTH = 720;
  var MIN_VIDEO_FLOOR_W = 256;
  var MIN_VIDEO_FLOOR_H = 144;
  var MAX_VIDEO_SECONDS = 180;

  /* A visual can also be a PDF carousel (2026-10-25). On LinkedIn a carousel is a
     document post, so the artwork is one PDF with a page per slide. The team was
     already posting them, and the gate had no way to accept one: Cristina's
     Wireless carousel sat blocked as "Visual missing" because the upload took only
     images and video.

     Both numbers are LinkedIn's, from its Documents API page on Microsoft Learn,
     checked 2026-10-25: "The file size can't exceed 100MB and 300 pages." Pages
     are counted in the browser at upload and can come back unknown, so a missing
     count is never a finding. */
  var MAX_DOC_BYTES = 100 * 1024 * 1024;
  var MAX_DOC_PAGES = 300;

  function checkDocument(out, m) {
    if (m.bytes && m.bytes > MAX_DOC_BYTES) {
      out.push(item('BLOCK', 'Carousel is larger than LinkedIn accepts',
        'This PDF is ' + Math.round(m.bytes / 1048576) + 'MB. LinkedIn takes documents up to 100MB.',
        'Export the carousel again at a smaller size.'));
    }
    if (m.pages && m.pages > MAX_DOC_PAGES) {
      out.push(item('BLOCK', 'Carousel has more pages than LinkedIn accepts',
        'This PDF has ' + m.pages + ' pages. LinkedIn takes documents up to ' + MAX_DOC_PAGES + '.',
        'Cut the carousel down to ' + MAX_DOC_PAGES + ' pages or fewer.'));
    }
  }

  function checkVisual(out, post) {
    var img = String(post.image || '').trim();
    if (!img) {
      out.push(item('BLOCK', 'Visual missing',
        'Every post ships with its visual. The artwork carries the line and the division mark, so a post without one is half a post.',
        'Upload the visual on this post before submitting.'));
      return;
    }
    if (!OWN_BUCKET.test(img)) {
      out.push(item('BLOCK', 'Visual is not in our library',
        'This visual points somewhere we do not control, so it can move or disappear after publication.',
        'Upload the file through the post editor so it lands in the shared library.',
        img.slice(0, 60)));
    }
    var m = post.imageMeta;
    if (m && m.kind === 'document') { checkDocument(out, m); return; }
    if (!(m && m.w && m.h)) return;

    if (m.kind === 'video') {
      if (m.w < MIN_VIDEO_FLOOR_W || m.h < MIN_VIDEO_FLOOR_H) {
        out.push(item('BLOCK', 'Video is below the feed minimum',
          'This video is ' + m.w + ' by ' + m.h + '. The published floor is '
            + MIN_VIDEO_FLOOR_W + ' by ' + MIN_VIDEO_FLOOR_H + '.',
          'Re-export at 1080x1080 or 1920x1080.'));
      } else if (m.w < MIN_VIDEO_WIDTH) {
        out.push(item('WARN', 'Video is small for the feed',
          'This video is ' + m.w + 'px wide. Below about ' + MIN_VIDEO_WIDTH + 'px it renders soft once the feed scales it.',
          'Re-export at 1080px wide or more.'));
      }
      var vr = m.w / m.h;
      if (vr < 1 / 2.4 || vr > 2.4) {
        out.push(item('WARN', 'Unusual aspect ratio',
          'This video is ' + m.w + ' by ' + m.h + '. LinkedIn crops outside roughly 1:2.4 to 2.4:1.',
          'Re-crop to 1:1, 4:5 portrait, or 16:9 landscape.'));
      }
      if (m.seconds && m.seconds > MAX_VIDEO_SECONDS) {
        out.push(item('BLOCK', 'Video is longer than we allow',
          'This video runs ' + m.seconds + ' seconds. Our cap is ' + MAX_VIDEO_SECONDS + '.',
          'Cut it to three minutes or less.'));
      }
      return;
    }

    if (m.w < MIN_IMAGE_WIDTH) {
      out.push(item('WARN', 'Visual is small for the feed',
        'This image is ' + m.w + 'px wide. Below about ' + MIN_IMAGE_WIDTH + 'px it renders soft on a retina feed.',
        'Export it at 1200px wide or more.'));
    }
    var ratio = m.w / m.h;
    if (ratio < 0.5 || ratio > 2.0) {
      out.push(item('WARN', 'Unusual aspect ratio',
        'This image is ' + m.w + ' by ' + m.h + '. The feed crops hard outside roughly 1:2 to 2:1.',
        'Re-crop to square, 4:5 portrait, or 1.91:1 landscape.'));
    }
  }

  function checkCommon(out, text, body, post) {
    checkVisual(out, post);
    if (/[—–]/.test(text)) {
      out.push(item('BLOCK', 'Long-dash AI-tell',
        'Long dashes are banned across every U1 surface.',
        'Replace with a colon, a full stop, a comma, or brackets.'));
    }
    var notXY = /\bit'?s not (?:just )?[^.,;]{2,40},? it'?s\b/i.exec(text);
    if (notXY) {
      out.push(item('WARN', '"It\'s not X, it\'s Y" construction',
        'This reframe pattern is a named AI-tell.', 'Rewrite as a direct statement.', notXY[0]));
    }
    RETIRED_LINES.forEach(function (r) {
      var m = r.pat.exec(text);
      if (m) out.push(item('BLOCK', 'Retired brand line',
        r.what + ' is retired and must not appear.',
        'Remove it. Multi-divisional scope routes to "One Company. Every Utility." with the body-activation rule applied.', m[0]));
    });
    LEFTOVERS.forEach(function (l) {
      var m = l.pat.exec(text);
      if (m) out.push(item('BLOCK', 'Production leftover',
        'The copy still contains ' + l.what + '. Anything pasted for internal use has to come out before submission.',
        'Delete it from the post body.', String(m[0]).slice(0, 80)));
    });
    var trust = String(post.trustLine || '').trim();
    if (!trust) {
      // A remembrance day or a public holiday does not carry a line of brand
      // values, so the gate stops asking this class for one (Alex 2026-10-16).
      // The wrong-field block below still applies: a caption pasted into the
      // TRUST field is a mistake on any post.
      if (!isPeopleMoment(post)) {
        out.push(item('WARN', 'TRUST line not authored',
          'Each post carries one short line naming one or two TRUST values, written to fit this post rather than copied from a template.',
          'Write a single line for this post and put it in the TRUST field.'));
      }
    } else if (trust.length > 400) {
      out.push(item('BLOCK', 'Wrong field used',
        'The TRUST field holds one short line. This field currently contains ' + trust.length + ' characters, which looks like a full caption pasted into the wrong place.',
        'Move the caption into the content note and leave one short TRUST line here.'));
    }
    // The buyer-not-consumer rule governs the commercial surfaces. On a
    // remembrance or holiday post the words it catches are the subject: the
    // 11 September 2026 post was flagged for "families, first responders, and
    // communities", which is what that post is about (Alex 2026-10-16).
    var cons = isPeopleMoment(post) ? null : CONSUMER_WORDS.exec(body);
    if (cons) {
      out.push(item('WARN', 'Consumer register',
        'Every U1 surface is large-scale B2B and the reader is always a buyer. "' + cons[0] + '" reads consumer-facing.',
        'Reframe at program scale, or confirm with the Marketing Manager if this is a logged exception.', cons[0]));
    }
    var triad = /\b(\w+ly),\s+(\w+ly),?\s+and\s+(\w+ly)\b/i.exec(body);
    if (triad) {
      out.push(item('WARN', 'Possible triadic decorative list',
        'Three parallel adverbs in a row is a rule-of-three AI-tell. It may be legitimate scope, so this is a flag rather than a block.',
        'If the three items are decorative, cut to two.', triad[0]));
    }
  }

  /* post = { date, themeName, tagline, bodyActivationRequired, text, trustLine,
       laneId ('parent' default), laneName, laneTag } (lanes added 2026-08-10, calendar v3) */
  function checkPost(post) {
    var out = [];
    // Typographic quotes normalize to ASCII before any check (2026-08-24):
    // Word, Outlook, and LinkedIn substitute curly quotes on paste, and the
    // locked lines are locked on their words, caps, and stops, not on which
    // apostrophe glyph a pasting tool chose. Caught live: a body carrying the
    // signature with a curly apostrophe was blocked as "signature missing".
    var text = String(post.text || '')
      .replace(/[‘’]/g, "'").replace(/[“”]/g, '"');
    var body = text.replace(/#[A-Za-z][A-Za-z0-9_]*/g, ' ');
    var tags = tagsIn(text);
    var isDivisionLane = !!(post.laneId && post.laneId !== 'parent');

    // An empty post is one fault, not several. Before this the blank slot
    // reported signature missing, no hashtags and visual missing, three true
    // statements that together hid the only one worth reading. Worse, when the
    // slot already holds a published post the owner opens that date, sees real
    // copy with its signature, and concludes the gate is wrong. Caught
    // 2026-08-28 on a stale draft whose two blank slots would have replaced
    // live posts. Return immediately: every later check would only restate it.
    if (!body.replace(/\s/g, '')) {
      out.push(item('BLOCK', 'Post is empty',
        'This post has no body text. If this date already carries a published post, submitting this would replace it with a blank one.',
        'Write the body, or discard this change so the published version stays as it is.'));
      return out;
    }

    if (isDivisionLane) {
      // Division lane rules. The division speaks on its own page, under the parent
      // promise. Themes, body activation, and the parent-voice check do not apply.
      if (text.indexOf(SIGNATURE) === -1) {
        var looseDiv = /we\s+don'?t\s+overpromise\.?\s+we\s+overdeliver\.?/i.exec(text);
        out.push(looseDiv
          ? item('BLOCK', 'Locked signature not verbatim',
              'The brand-heart line closes every body on every surface and must appear exactly as written.',
              'Replace your version with the exact line: ' + SIGNATURE, looseDiv[0])
          : item('BLOCK', 'Locked signature missing',
              'The division operates under the parent promise: every division post body closes on the locked signature.',
              'Add the closing line exactly as written: ' + SIGNATURE));
      }
      if (String(post.tagline || '').trim()) {
        out.push(item('BLOCK', 'Parent brand line on a division visual',
          'Division visuals are signature-only. Parent brand lines stay on U1 Main surfaces (ruling 2026-08-07).',
          'Clear the visual tagline; the body signature carries the brand.'));
      }
      if (!tags.some(function (t) { return inListI(t, TAX.parent); })) {
        out.push(item('BLOCK', 'Parent tag missing',
          '#UtilitiesOne is always on, on every surface, no exceptions.', 'Add #UtilitiesOne.'));
      }
      if (post.laneTag && !tags.some(function (t) {
        return eqi(t, post.laneTag) || eqi(t, '#UtilitiesOne' + post.laneTag.slice(1));
      })) {
        // A lane whose tag is already the #UtilitiesOne form has no second form to offer.
        var longForm = /^#UtilitiesOne/i.test(post.laneTag) ? '' : ' (or #UtilitiesOne' + post.laneTag.slice(1) + ')';
        // Another division's tag on the post (either form) usually means the post was filed in the
        // wrong lane, and "Add <this lane's tag>" would then publish it on the wrong page. On
        // 2026-12-15 a Fulfillment recognition tagged #Fulfillment sat in the Power Delivery lane and
        // the advice said to add #PowerDelivery (Alex, 2026-12-17: say both ways out instead).
        var other = null;
        tags.some(function (t) {
          var m = /^#UtilitiesOne(\w+)$/i.exec(t);
          var short = m ? '#' + m[1] : t;
          if (inListI(short, TAX.division) || inListI(t, TAX.division)) { other = t; return true; }
          return false;
        });
        out.push(item('BLOCK', 'Division tag missing',
          'A ' + (post.laneName || 'division') + ' lane post carries its own division tag.',
          other
            ? 'This post carries ' + other + ", another division's tag, so it may be in the wrong lane. " +
              "If this post belongs to that division, copy its text, delete it here, and add it again in that division's lane. " +
              'If it belongs here, add ' + post.laneTag + longForm + '.'
            : 'Add ' + post.laneTag + longForm + '.'));
      }
      var lineTags = tags.filter(function (t) { return inListI(t, TAX.brandLine); });
      if (lineTags.length) {
        out.push(item('WARN', 'Parent line tag on a division post',
          lineTags.join(', ') + ' echoes a parent brand line. Those lines live on U1 Main.',
          'Drop it unless this post is the parent reshare slot.', lineTags.join(' ')));
      }
      var bannedDiv = tags.filter(function (t) { return inListI(t, BANNED_TAGS); });
      if (bannedDiv.length) {
        out.push(item('BLOCK', 'Banned tag',
          bannedDiv.join(', ') + ' is a generic catch-all or a legacy-category tag.',
          'Replace with a work-type tag that actually fits: ' + TAX.workType.join(', ') + '.', bannedDiv.join(' ')));
      }
      checkCommon(out, text, body, post);
      return out;
    }

    // ---- new-hire posts must use the Career Arc theme ----
    var NEW_HIRE = /(welcome to the team|we'?re (?:pleased|excited|happy) to welcome|joins? (?:us|utilities one) as|welcoming .{0,40} as our|as our (?:new )?(?:vice president|director|senior director|manager|head of))/i;
    var hire = NEW_HIRE.exec(body);
    var isHR = isPeopleMoment(post);
    if (hire && post.themeId !== 't2') {
      out.push(item('BLOCK', 'Wrong theme for a new-hire post',
        'This reads as a new-hire or welcome post. Those run on the Career Arc theme so they carry the tagline "One Way. Talent finds its lane.". This post is filed under ' + (post.themeName || post.themeId) + '.',
        'Change the theme to The U1 Career Arc.', hire[0]));
    }

    // ---- signature (HR and culture posts are exempt) ----
    if (isHR) {
      // no signature requirement on Career Arc or U1 Culture posts
    } else if (text.indexOf(SIGNATURE) === -1) {
      var loose = /we\s+don'?t\s+overpromise\.?\s+we\s+overdeliver\.?/i.exec(text);
      if (loose) {
        out.push(item('BLOCK', 'Locked signature not verbatim',
          'The brand-heart line is a locked sponsor signature and must appear exactly as written, including capitalisation and both full stops.',
          'Replace your version with the exact line: ' + SIGNATURE, loose[0]));
      } else {
        out.push(item('BLOCK', 'Locked signature missing',
          'Every U1 Main post closes on the brand-heart line. It is missing from this post.',
          'Add the closing line exactly as written: ' + SIGNATURE));
      }
    }

    // ---- body activation ----
    // The locked rule of 2026-06-08 applies wherever the line is declared,
    // culture posts included. Narrowing it here was reverted the same day: it
    // is Alex's rule to change, and he has not been asked.
    if (post.bodyActivationRequired) {
      var stripped = body.replace(/utilities\s+one/gi, ' ').replace(/utility\s+coordination/gi, ' ');
      if (!ACTIVATION.test(stripped)) {
        out.push(item('BLOCK', 'Body-activation missing',
          'This post carries the tagline "' + (post.tagline || 'One Company. Every Utility.') +
          '". The body has to use utility, useful, usefulness, or the use of in the older sense of usefulness before the tagline lands. Brand-name mentions of Utilities One and the phrase utility coordination do not count.',
          'Add a line that genuinely uses the word in that sense, or switch the visual tagline to "Built to Hold." or "From paper to field.", which carry no activation requirement. Do not force it.'));
      }
    }

    // ---- hashtags ----
    if (!tags.length) {
      out.push(item('BLOCK', 'No hashtags',
        'Every post carries a tag set: parent, brand line matching the visual tagline, division, optional work type.',
        'Add 3 to 5 tags following the taxonomy.'));
    } else {
      if (!tags.some(function (t) { return inListI(t, TAX.parent); })) {
        out.push(item('BLOCK', 'Parent tag missing',
          '#UtilitiesOne is always on, no exceptions.', 'Add #UtilitiesOne.'));
      }
      // People and event posts (Career Arc, U1 Culture: welcomes, promotions,
      // company and industry events) run on GENERAL tags by policy (Alex
      // 2026-08-18): #WelcomeToTheTeam, #Hiring, event names, all allowed.
      // The work-type taxonomy exists for the rebalance surface, and a welcome
      // post is not rebalance content. Parent tag and the 3-to-5 count still hold.
      var banned = isHR ? [] : tags.filter(function (t) { return inListI(t, BANNED_TAGS); });
      if (banned.length) {
        out.push(item('BLOCK', 'Banned tag',
          banned.join(', ') + ' ' + (banned.length > 1 ? 'are' : 'is') +
          ' a generic catch-all or a legacy-category tag. Generic tags carry no signal and legacy-category tags work against the multi-divisional rebalance.',
          'Replace with a work-type tag that actually fits: ' + TAX.workType.join(', ') + '.',
          banned.join(' ')));
      }
      // Recalibrated 2026-08-10 (approved): the line lives on the ARTWORK and its
      // activation lives in the BODY; the hashtag is an echo, not the source of truth.
      // Advisory only, so a missing echo never blocks a post whose body and visual are right.
      // Nothing about a visual tagline is raised on a culture post, not even
      // as a note (Alex 2026-10-16). The editor offers no line on this class,
      // so anything still carrying one is old data, and a holiday post is not
      // the place to argue about brand-line echoes.
      var wantTag = isCulture(post) ? null : TAGLINE_TO_TAG[String(post.tagline || '').trim().toLowerCase()];
      if (wantTag && !tags.some(function (t) { return eqi(t, wantTag); })) {
        out.push(item('WARN', 'Brand-line tag echo missing',
          'The artwork carries "' + post.tagline + '". The matching tag is the searchable echo of the line.',
          'Add ' + wantTag + ' if it fits the 3-to-5 set; the declared line and body activation are what bind.'));
      }
      // Option: allow the parent-plus-division pattern, e.g. #UtilitiesOneWireless.
      var DIV_BRAND = /^#UtilitiesOne(PowerDelivery|Wireline|Wireless|Water|Renewables?|DataCenters|Fulfillment|Engineering|Group)$/i;
      var offTax = isHR ? [] : tags.filter(function (t) {
        if (inListI(t, ALL_TAGS) || inListI(t, BANNED_TAGS)) return false;
        if (root.U1GateOptions && root.U1GateOptions.allowDivisionBrandTags && DIV_BRAND.test(t)) return false;
        return true;
      });
      if (offTax.length) {
        out.push(item('BLOCK', 'Tag outside the taxonomy',
          offTax.join(', ') + ' ' + (offTax.length > 1 ? 'are' : 'is') + ' not in the approved set. Geography tags are the only free-form exception.',
          'Use an approved tag, or drop it. Approved work types: ' + TAX.workType.join(', ') + '.',
          offTax.join(' ')));
      }
      // The 3-to-5 count was kept on people and event posts on 2026-08-18 when
      // their taxonomy was relaxed. Reversed 2026-10-16: reaching a count meant
      // adding a brand line or a division tag to a holiday post, which is the
      // one thing this class must never be made to carry. The parent tag above
      // still holds, and so does the ceiling: nine hashtags on a feed post is a
      // different problem on every surface.
      var floor = isHR ? 1 : 3;
      if (tags.length < floor || tags.length > 5) {
        out.push(item('BLOCK', 'Tag count out of range',
          'This post has ' + tags.length + ' tags. The rule is ' + floor + ' to 5.',
          tags.length > 5
            ? (isHR ? 'Cut it to five, keeping #UtilitiesOne and the tags that name the moment.'
                    : 'Cut to the parent, the brand line, the division, and at most one work type.')
            : 'Add the missing layer: parent, brand line, division, optional work type.'));
      }
    }

    // ---- shared checks (AI tells, retired lines, leftovers, TRUST, consumer, triad) ----
    checkCommon(out, text, body, post);

    // ---- third-person division voice ----
    var thirdP = /\bthe (division|team) (handles|manages|is responsible|takes care)/i.exec(body);
    if (thirdP) {
      out.push(item('WARN', 'Third-person division voice',
        'On a parent surface the divisions are part of us. Third-person narration reads as if U1 were an observer.',
        'Credit the division as owned, for example "through our X division, we ...", then carry the body on collective we.', thirdP[0]));
    }

    // ---- tagline punctuation ----
    if (post.tagline && !isCulture(post)) {
      var re = new RegExp(post.tagline.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\.$/, '') + '(?!\\.)', 'i');
      if (re.test(text) && text.indexOf(post.tagline) === -1) {
        out.push(item('WARN', 'Tagline punctuation',
          'The tagline appears without its exact punctuation.',
          'Use it verbatim: "' + post.tagline + '".'));
      }
    }

    return out;
  }

  function verdict(items) {
    var blocks = items.filter(function (i) { return i.level === 'BLOCK'; });
    return { canSubmit: blocks.length === 0, blocks: blocks.length,
             warns: items.length - blocks.length, items: items };
  }

  // Bump whenever a RULE changes. Findings are stored per editor, so the panel
  // uses this to tell someone their list came from an older rulebook rather
  // than leaving them staring at findings the gate no longer produces
  // (caught 2026-08-25: rules changed under a stored, unrefreshed review).
  var RULES_VERSION = '2026-12-02';

  root.U1Gate = { checkPost: checkPost, verdict: verdict, RULES_VERSION: RULES_VERSION,
                  SIGNATURE: SIGNATURE, TAX: TAX, BANNED_TAGS: BANNED_TAGS };
})(typeof window !== 'undefined' ? window : globalThis);
