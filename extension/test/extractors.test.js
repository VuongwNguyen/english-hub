const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const X = require('../lib/extractors.js');

const run = (file, url) => {
  const dom = new JSDOM(fs.readFileSync(path.join(__dirname, 'fixtures', file), 'utf8'));
  return X.extract(dom.window.document, url);
};

test('VOA real article: listening + "Words in This Story" vocab', () => {
  const r = run('voa-article.html', 'https://learningenglish.voanews.com/a/x/7997203.html');
  assert.equal(r.source, 'voa');
  const l = r.items.find((i) => i.type === 'listening');
  assert.match(l.url, /\.mp3$/);
  assert.ok(l.title.length > 5);
  const v = r.items.find((i) => i.type === 'vocabulary');
  assert.equal(v.word, 'steep');
  assert.match(v.meaning, /^\(n\) being or characterized/);
  assert.match(v.example, /steep/);
});

test('Cambridge (synthetic): bilingual meaning, ipa, level-free vocab', () => {
  const [v] = run('cambridge-synthetic.html', 'https://dictionary.cambridge.org/dictionary/english-vietnamese/resilient').items;
  assert.equal(v.word, 'resilient');
  assert.equal(v.meaning, '(adjective) kiên cường');
  assert.equal(v.ipa, '/rɪˈzɪl.i.ənt/');
  assert.match(v.example, /more resilient/);
});

test('British Council (synthetic): grammar page', () => {
  const [g] = run('britishcouncil-synthetic.html', 'https://learnenglish.britishcouncil.org/grammar/a1-a2-grammar/present-simple').items;
  assert.equal(g.type, 'grammar');
  assert.equal(g.category, 'A1-A2');
});

test('TalkEnglish (synthetic): phrases note + audio', () => {
  const items = run('talkenglish-synthetic.html', 'https://www.talkenglish.com/lessons/greetings.aspx').items;
  assert.match(items[0].content, /Nice to meet you\./);
  assert.ok(!/short/.test(items[0].content));
  assert.equal(items[1].url, 'https://www.talkenglish.com/audio/greetings.mp3');
});

test('Engame real page: vocabulary table with Vietnamese meanings', () => {
  const r = run('engame-vocabulary-a1.html', 'https://engame.io.vn/vi/learn/english/vocabulary-a1/');
  assert.equal(r.source, 'engame');
  assert.ok(r.items.length >= 50);
  const hello = r.items.find((i) => i.word === 'hello');
  assert.equal(hello.meaning, 'xin chào');
  assert.equal(hello.ipa, '/həˈloʊ/');
  assert.equal(hello.example, 'Hello! How are you?');
});

test('Engame real page: grammar (tenses)', () => {
  const [g] = run('engame-present-simple.html', 'https://engame.io.vn/vi/learn/english/tenses/present-simple/').items;
  assert.equal(g.type, 'grammar');
  assert.match(g.title, /Hiện Tại Đơn/);
  assert.match(g.rule, /S \+ V/);
  assert.match(g.example, /→/);
});

test('Engame flashcard progress -> vocab clips (wrong words first)', () => {
  const words = [{ word: 'a', meaning: 'một', phonetic: '/eɪ/', level: 'A1', type: 'article', meaningEn: 'x' }, { word: 'about', meaning: 'về', phonetic: '/əˈbaʊt/', level: 'A1', type: 'adverb' }, { word: 'unseen', meaning: 'z' }];
  const r = X.fromEngameProgress(words, { 0: { correctCount: 2, wrongCount: 0 }, 1: { correctCount: 0, wrongCount: 3 } }, 'https://engame.io.vn/vi/');
  assert.deepEqual(r.items.map((i) => i.word), ['about', 'a']);
  assert.equal(r.items[1].meaning, '(article) một — x');
  assert.equal(r.items[0].stats, 'đúng 0 · sai 3');
});

test('clipId is stable; unsupported host yields nothing', () => {
  const a = run('cambridge-synthetic.html', 'https://dictionary.cambridge.org/dictionary/english/resilient').items[0];
  const b = run('cambridge-synthetic.html', 'https://dictionary.cambridge.org/dictionary/english/resilient').items[0];
  assert.equal(a.clipId, b.clipId);
  assert.equal(run('cambridge-synthetic.html', 'https://example.com/').items.length, 0);
});
