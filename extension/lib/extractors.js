/*
 * Site extractors for My English Journey Collector.
 * Pure functions: extract(doc, url) -> { source, pageType, items: Clip[] }
 * Works in the browser (content script) and in Node (tests with jsdom).
 *
 * Clip shape (fields map 1:1 onto the Learning Hub entry types):
 *   vocabulary: { type, word, meaning, ipa, example, topic }
 *   grammar:    { type, title, rule, example, category }
 *   listening:  { type, title, url, content, level, duration }
 *   notes:      { type, title, content, category }
 * Every clip also gets: source, sourceUrl, clipId (stable hash => dedupe).
 */
(function (root) {
  const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const txt = (el) => clean(el && el.textContent);
  const q = (ctx, sel) => ctx.querySelector(sel);
  const qa = (ctx, sel) => Array.from(ctx.querySelectorAll(sel));
  const cut = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);

  function hash(str) {
    let h = 5381;
    for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  }

  function meta(doc, name) {
    const el =
      q(doc, `meta[property="${name}"]`) || q(doc, `meta[name="${name}"]`);
    return clean(el && el.getAttribute('content'));
  }

  function hostOf(url) {
    try {
      return new URL(url).hostname.replace(/^www\./, '');
    } catch {
      return '';
    }
  }

  function detectSource(url) {
    const h = hostOf(url);
    if (h.endsWith('dictionary.cambridge.org')) return 'cambridge';
    if (h.endsWith('voanews.com')) return 'voa';
    if (h.endsWith('britishcouncil.org')) return 'britishcouncil';
    if (h.endsWith('engame.io.vn')) return 'engame';
    if (h.endsWith('talkenglish.com')) return 'talkenglish';
    return null;
  }

  const SOURCE_LABEL = {
    cambridge: 'Cambridge Dictionary',
    voa: 'VOA Learning English',
    britishcouncil: 'British Council',
    engame: 'Engame',
    talkenglish: 'TalkEnglish',
  };

  function levelFromText(s) {
    const m = (s || '').match(/\b([ABC][12])(?:\s*[-–/]\s*([ABC][12]))?\b/i);
    return m ? (m[2] ? `${m[1]}-${m[2]}` : m[1]).toUpperCase() : '';
  }

  function firstAudio(doc, baseUrl) {
    const el =
      q(doc, 'audio source[src]') ||
      q(doc, 'audio[src]') ||
      q(doc, 'a[href$=".mp3"]') ||
      q(doc, 'a[href*=".mp3?"]');
    const raw = el && (el.getAttribute('src') || el.getAttribute('href'));
    if (!raw) return '';
    try {
      return new URL(raw, baseUrl).href;
    } catch {
      return raw;
    }
  }

  // ---------- Cambridge Dictionary ----------
  function cambridge(doc, url) {
    const isBilingual = /\/dictionary\/english-[a-z-]+\//.test(url) && !/\/dictionary\/english\//.test(url);
    const entries = qa(doc, '.entry-body__el, .pr.entry-body__el, .di-body .entry-body__el');
    const items = [];
    const seen = new Set();
    for (const entry of entries) {
      const word = txt(q(entry, '.hw.dhw, .headword .hw, .di-title .hw'));
      if (!word) continue;
      const pos = txt(q(entry, '.pos.dpos'));
      const ipaEl = q(entry, '.us .ipa.dipa') || q(entry, '.uk .ipa.dipa') || q(entry, '.ipa.dipa');
      const ipa = txt(ipaEl);
      const senses = qa(entry, '.def-block.ddef_block, .ddef_block');
      const first = senses[0];
      let def = first ? txt(q(first, '.def.ddef_d')) : '';
      let trans = first ? txt(q(first, '.trans.dtrans')) : '';
      def = def.replace(/:$/, '');
      const example = first ? txt(q(first, '.examp .eg.deg, .eg.deg')) : '';
      const level = first ? txt(q(first, '.epp-xref.dxref')) : '';
      const meaning = trans || def;
      if (!meaning) continue;
      const key = `${word}|${pos}`;
      if (seen.has(key)) continue;
      seen.add(key);
      items.push({
        type: 'vocabulary',
        word,
        meaning: pos ? `(${pos}) ${meaning}` : meaning,
        ipa: ipa ? `/${ipa.replace(/^\/|\/$/g, '')}/` : '',
        example,
        topic: 'Other',
        _level: level,
        _en: trans ? def : '',
      });
    }
    return { pageType: isBilingual ? 'dictionary-bilingual' : 'dictionary', items };
  }

  // ---------- VOA Learning English ----------
  function voa(doc, url) {
    const title =
      txt(q(doc, 'h1.title.pg-title, h1.pg-title, h1')) || meta(doc, 'og:title');
    const body = q(doc, '.wsw');
    const items = [];
    if (!body) return { pageType: 'unknown', items };

    // "Words in This Story": <strong>word</strong> <em>– n.</em> definition
    const h = qa(body, 'h2, h3').find((x) => /words in this story/i.test(x.textContent));
    if (h) {
      let node = h.nextElementSibling;
      while (node) {
        if (node.tagName === 'P') {
          const w = txt(q(node, 'strong'));
          if (w) {
            const em = txt(q(node, 'em')).replace(/^[–-]\s*/, '');
            const full = txt(node);
            const def = clean(full.replace(w, '').replace(txt(q(node, 'em')), '').replace(/^[\s–-]+/, ''));
            // example: first body sentence that bolds this word
            const hit = qa(body, 'p').find(
              (p) => p !== node && qa(p, 'strong').some((s) => txt(s).toLowerCase() === w.toLowerCase())
            );
            let example = '';
            if (hit) {
              const sents = txt(hit).match(/[^.!?]+[.!?”"]*/g) || [];
              example = clean(sents.find((s) => s.toLowerCase().includes(w.toLowerCase())) || '');
            }
            if (def) {
              items.push({
                type: 'vocabulary',
                word: w,
                meaning: em ? `(${em.replace(/\.$/, '')}) ${def}` : def,
                ipa: '',
                example,
                topic: 'Other',
              });
            }
          }
        }
        node = node.nextElementSibling;
      }
    }

    const audio = firstAudio(doc, url) || '';
    const paras = qa(body, 'p')
      .map(txt)
      .filter((p) => p && !/^_+$/.test(p));
    const date = meta(doc, 'article:published_time').slice(0, 10);
    items.unshift({
      type: 'listening',
      title,
      url: audio || url,
      content: cut(paras.slice(0, 3).join(' '), 600) + (audio ? `\nArticle: ${url}` : ''),
      level: 'Learning English',
      duration: '',
      _date: date,
    });
    return { pageType: 'article', items };
  }

  // ---------- British Council (LearnEnglish) ----------
  function britishcouncil(doc, url) {
    const path = new URL(url).pathname.toLowerCase();
    const main = q(doc, 'main') || q(doc, '#main-content') || q(doc, 'article') || doc.body;
    const title = txt(q(main, 'h1')) || meta(doc, 'og:title');
    const level = levelFromText(path) || levelFromText(txt(q(doc, '[class*="level"]')));
    const paras = qa(main, 'p').map(txt).filter((p) => p.length > 30);
    const examples = [
      ...qa(main, 'li, .example, [class*="example"], blockquote').map(txt),
    ].filter((s) => s.length > 8 && s.length < 220 && /[a-z]/i.test(s));
    const items = [];
    if (/grammar/.test(path)) {
      items.push({
        type: 'grammar',
        title,
        rule: cut(paras.slice(0, 4).join('\n'), 900),
        example: examples.slice(0, 3).join('\n'),
        category: level || 'British Council grammar',
      });
    } else if (/listening|podcast|video|audio/.test(path)) {
      const audio = firstAudio(doc, url);
      items.push({
        type: 'listening',
        title,
        url: audio || url,
        content: cut(paras.slice(0, 2).join(' '), 500) + (audio ? `\nPage: ${url}` : ''),
        level,
        duration: '',
      });
    } else if (/vocabulary|word/.test(path)) {
      items.push({
        type: 'notes',
        title,
        content: cut(paras.slice(0, 5).join('\n'), 1200),
        category: `Vocabulary ${level}`.trim(),
      });
    } else {
      items.push({
        type: 'notes',
        title,
        content: cut(paras.slice(0, 5).join('\n'), 1200),
        category: level || 'British Council',
      });
    }
    return { pageType: 'lesson', items };
  }

  // ---------- Engame (engame.io.vn/vi/learn/english/...) ----------
  function engame(doc, url) {
    const rows = qa(doc, 'table.vocab-table tbody tr');
    if (rows.length) {
      const items = rows
        .map((tr) => {
          const td = qa(tr, 'td');
          const word = txt(q(tr, '.vocab-word')) || txt(td[0]);
          const meaning = txt(td[2]);
          return {
            type: 'vocabulary',
            word,
            meaning,
            ipa: txt(q(tr, '.vocab-ipa')),
            example: txt(td[3]),
            topic: 'Other',
          };
        })
        .filter((i) => i.word && i.meaning);
      return { pageType: 'vocabulary-list', items };
    }
    const title = txt(q(doc, 'h1')) || meta(doc, 'og:title');
    const quick = txt(q(doc, '.answer-box p'));
    const hasFormula = qa(doc, 'table.formula-table').length > 0;
    if (/\/learn\/english\/(tenses|grammar)\//.test(url) || hasFormula) {
      const intro = txt(q(doc, '.learn-section p'));
      const examples = qa(doc, 'table.formula-table tbody tr')
        .map((tr) => {
          const td = qa(tr, 'td');
          return td.length >= 3 ? `${txt(td[1])} → ${txt(td[2])}` : '';
        })
        .filter(Boolean)
        .slice(0, 6);
      return {
        pageType: 'grammar',
        items: [
          {
            type: 'grammar',
            title,
            rule: cut([quick, intro].filter(Boolean).join('\n'), 900),
            example: examples.join('\n'),
            category: /tenses/.test(url) ? 'Tenses · Engame' : 'Engame grammar',
          },
        ],
      };
    }
    // Flashcard app / landing pages have no lesson text: don't turn marketing copy into a note.
    if (q(doc, '#start-btn') || /^\/[a-z]{2}\/?$/.test(new URL(url).pathname)) return { pageType: 'app', items: [] };
    return genericLesson(doc, url, 'Engame');
  }

  // ---------- TalkEnglish ----------
  function talkenglish(doc, url) {
    const title = txt(q(doc, 'h1')) || meta(doc, 'og:title') || clean(doc.title);
    const audio = firstAudio(doc, url);
    // Lessons are lists of phrases/sentences (li or table cells ending in punctuation).
    const cand = qa(doc, 'li, td, .lesson p, #content p')
      .map(txt)
      .filter((s) => s.length > 12 && s.length < 200 && /[.?!]$/.test(s) && /^[A-Z"“]/.test(s));
    const uniq = [...new Set(cand)];
    const items = [];
    if (uniq.length) {
      items.push({
        type: 'notes',
        title: `${title} – phrases`,
        content: uniq.slice(0, 40).join('\n'),
        category: 'TalkEnglish',
      });
    }
    if (audio) {
      items.push({
        type: 'listening',
        title,
        url: audio,
        content: `TalkEnglish lesson: ${url}`,
        level: '',
        duration: '',
      });
    }
    return { pageType: 'lesson', items };
  }

  // Shared fallback for lesson-like pages (Engame + unknown layouts).
  function genericLesson(doc, url, label) {
    const main = q(doc, 'main, article, #content, .content, .entry-content') || doc.body;
    const title = txt(q(main, 'h1')) || meta(doc, 'og:title') || clean(doc.title);
    const paras = qa(main, 'p').map(txt).filter((p) => p.length > 30);
    const lines = qa(main, 'li').map(txt).filter((s) => s.length > 8 && s.length < 200);
    const audio = firstAudio(doc, url);
    const items = [];
    const isGrammar = /grammar|ngu-?phap|tense|structure/i.test(url + ' ' + title);
    if (isGrammar) {
      items.push({
        type: 'grammar',
        title,
        rule: cut(paras.slice(0, 4).join('\n'), 900),
        example: lines.slice(0, 3).join('\n'),
        category: levelFromText(title) || label,
      });
    } else {
      items.push({
        type: 'notes',
        title,
        content: cut([...paras.slice(0, 4), ...lines.slice(0, 15)].join('\n'), 1500),
        category: label,
      });
    }
    if (audio) {
      items.push({ type: 'listening', title, url: audio, content: `${label}: ${url}`, level: '', duration: '' });
    }
    return { pageType: 'lesson', items };
  }

  const BY_SOURCE = { cambridge, voa, britishcouncil, engame, talkenglish };

  function finalize(items, source, url) {
    const label = SOURCE_LABEL[source] || hostOf(url);
    return items
      .filter((it) => {
        if (it.type === 'vocabulary') return it.word && it.meaning;
        if (it.type === 'grammar') return it.title && it.rule;
        return it.title && (it.content || it.url);
      })
      .map((it) => {
        const out = { ...it };
        delete out._level;
        delete out._en;
        const date = out._date || new Date().toISOString().slice(0, 10);
        delete out._date;
        out.date = date;
        out.source = label;
        out.sourceUrl = url;
        const keyBasis =
          it.type === 'vocabulary'
            ? [it.word.toLowerCase(), it.meaning]
            : [it.title.toLowerCase(), it.url || ''];
        out.clipId = `${source || 'web'}:${it.type}:${hash(keyBasis.join('|') + '|' + url.split('#')[0])}`;
        return out;
      });
  }

  function extract(doc, url) {
    const source = detectSource(url);
    if (!source) return { source: null, pageType: 'unsupported', items: [] };
    const res = BY_SOURCE[source](doc, url);
    return {
      source,
      sourceLabel: SOURCE_LABEL[source],
      pageType: res.pageType,
      items: finalize(res.items, source, url),
    };
  }

  // Engame flashcard app (engame.io.vn/vi/): progress lives in localStorage `eq_word_data`
  // ({ [indexInWordsJson]: {correctCount, wrongCount, ...} }); word list is /words.json.
  function fromEngameProgress(words, wordData, url) {
    const items = [];
    for (const [idx, rec] of Object.entries(wordData || {})) {
      const w = words[+idx];
      if (!w || !rec || !((rec.correctCount || 0) + (rec.wrongCount || 0) > 0)) continue;
      const pos = w.type ? `(${w.type}) ` : '';
      items.push({
        type: 'vocabulary',
        word: w.word,
        meaning: `${pos}${w.meaning}${w.meaningEn ? ' — ' + w.meaningEn : ''}`,
        ipa: w.phonetic || '',
        example: '',
        topic: 'Other',
        level: w.level || '',
        stats: `đúng ${rec.correctCount || 0} · sai ${rec.wrongCount || 0}`,
        _wrong: rec.wrongCount || 0,
      });
    }
    items.sort((x, y) => y._wrong - x._wrong || x.word.localeCompare(y.word));
    items.forEach((i) => delete i._wrong);
    return { source: 'engame', sourceLabel: SOURCE_LABEL.engame, pageType: 'flashcard-progress', items: finalize(items, 'engame', url) };
  }

  // Build a vocabulary clip from a user text selection.
  function fromSelection(selection, context, url) {
    const word = clean(selection).slice(0, 120);
    if (!word) return null;
    const source = detectSource(url);
    const sents = (clean(context).match(/[^.!?]+[.!?]*/g) || []).map(clean);
    const example = sents.find((s) => s.toLowerCase().includes(word.toLowerCase())) || '';
    const isWord = word.split(/\s+/).length <= 4;
    const clip = isWord
      ? { type: 'vocabulary', word, meaning: '(add meaning)', ipa: '', example: cut(example, 240), topic: 'Other' }
      : { type: 'notes', title: cut(word, 60), content: word, category: SOURCE_LABEL[source] || 'Web clip' };
    const [done] = finalize([clip], source, url).map((c) => ({ ...c, needsReview: true }));
    return done;
  }

  const api = { extract, fromSelection, fromEngameProgress, detectSource, SOURCE_LABEL };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MEJ_EXTRACT = api;
})(typeof self !== 'undefined' ? self : this);
