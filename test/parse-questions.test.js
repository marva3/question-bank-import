import test from 'node:test';
import assert from 'node:assert/strict';
import {parseQuestions, importTemplate, buildDocx} from '../src/index.js';

test('import errors name the question and line; tables and pictures are understood; template parses', () => {
  const problem = text => { try { parseQuestions(text); } catch (error) { return error; } assert.fail('expected an import error'); };
  assert.deepEqual([problem('1. Q\nA) a\nB) b\nAnswer: C')].map(e => [e.question, e.line, e.reason]), [[1, 4, 'Answer: указывает на вариант, которого нет.']]);
  assert.equal(problem('1. Q\nA) a\nB) b\n\n2. Next\nA) a\nB) b\nAnswer: A').question, 1);
  assert.equal(problem('1. Q\nA) a\nB) b').reason, 'В последнем вопросе нет строки Answer:.');
  assert.equal(problem('1. Q\nA) a\nC) c\nAnswer: A').reason, 'Варианты должны идти по порядку: A, B, C, D.');
  assert.equal(problem('random text').question, 0);
  assert.equal(problem('').reason, 'В файле не найдено ни одного вопроса.');
  const rows = parseQuestions(importTemplate);
  assert.deepEqual(rows.map(row => row.kind === 'text' ? 'open' : 'closed'), ['closed', 'closed', 'open']);
  assert.equal(rows[1].text, 'The table shows values of a function f. What is f(2)?\n[mono]\n| x    | 1 | 2 | 3  |\n| f(x) | 5 | 8 | 11 |\n[/mono]');
  assert.deepEqual(rows[2].options, ['3/4', '0.75']);
  const before = parseQuestions('[img:2]\n1. Look at the graph\nA) x\nB) y\nAnswer: B\n');
  const inside = parseQuestions('1. Look at the graph\n[img:1]\nA) x\nB) y\nAnswer: B\n');
  assert.deepEqual([before[0].image, inside[0].image], [2, 1]);
});

test('wrapped text, multilingual keywords, explanation and skill lines', () => {
  const questions = parseQuestions('1. First question\ncontinues here\nA) One\nB) Two\nОтвет: B\nExplanation: First line\nSecond line\nSkill: Numbers\n\n2. Второй вопрос\nA) Да\nB) Нет\nJavob: A');
  assert.deepEqual(questions.map(q => q.correct), [1, 0]);
  assert.equal(questions[0].text, 'First question continues here');
  assert.equal(questions[0].explanation, 'First line\nSecond line');
  assert.equal(questions[0].skill, 'Numbers');
  assert.throws(() => parseQuestions('1. Missing option\nA) One\nB) Two\nAnswer: C'));
  assert.equal(parseQuestions('1. Old format\nA) One\nB) Two\nAnswer: A')[0].explanation, undefined);
  assert.equal(parseQuestions('1. Gap\nНавык: Местоимения\nAnswer: our')[0].skill, 'Местоимения');
  assert.throws(() => parseQuestions('1. Gap\nAnswer: our\nSkill: A\nSkill: B'));
});

test('buildDocx writes a minimal valid package and escapes XML', () => {
  const files = {};
  buildDocx(['Line one', '', 'a < b & c'], value => { Object.assign(files, value); return value; });
  assert.deepEqual(Object.keys(files).sort(), ['[Content_Types].xml', '_rels/.rels', 'word/document.xml']);
  const xml = new TextDecoder().decode(files['word/document.xml']);
  assert.ok(xml.includes('a &lt; b &amp; c') && xml.includes('<w:p/>'));
});
