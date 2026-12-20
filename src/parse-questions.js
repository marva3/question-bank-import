// Both formats use numbered questions, one option per line and an answer line.
// Errors carry the question number and the source line so the teacher can fix the exact spot.
export class ImportError extends Error {
  constructor(reason, question = 0, line = 0) {
    super(reason);
    this.name = 'ImportError';
    this.reason = reason;
    this.question = question;
    this.line = line;
  }
}
const IMAGE_LINE = /^\[img:(\d+)\]$/;
export function parseQuestions(text) {
  const rows = [];
  let current;
  let explanationActive=false;
  let pendingImage=null;
  let lineNumber=0;
  const label = () => current ? current.number : rows.length;
  const invalid = (reason = 'Не удалось распознать строку.') => { throw new ImportError(reason, label(), lineNumber); };
  const closeTable = target => { if (target?.inTable) { target.text += '\n[/mono]'; target.inTable = false; } };
  const finish = () => {
    closeTable(current);
    const {number, inTable, ...row} = current;
    return row;
  };
  for (const raw of text.split(/\r?\n/)) {
    lineNumber++;
    const line = raw.trim();
    if (!line) continue;
    const image = line.match(IMAGE_LINE);
    const tableRow = line.startsWith('|') && line.endsWith('|') && line.length > 2;
    const question = line.match(/^(\d+)[.)]\s+(.+)$/);
    const option = line.match(/^([A-D])[.)]\s+(.+)$/i);
    const answer = line.match(/^(?:ответ|правильный ответ|answer|correct answer|javob|to[‘’ʻʼ']g[‘’ʻʼ']ri javob)\s*:\s*(.+)$/iu);
    const explanation = line.match(/^(?:explanation|пояснение|объяснение|izoh)\s*:\s*(.*)$/iu);
    const skill = line.match(/^(?:skill|навык|ko[‘’ʻʼ']nikma)\s*:\s*(.*)$/iu);
    if (current && current.inTable && !tableRow) closeTable(current);
    if (image) {
      const target = current ?? null;
      const number = Number(image[1]);
      if (target) {
        if (Object.hasOwn(target, 'image')) invalid('В вопросе больше одной картинки. Сейчас к вопросу можно прикрепить одну картинку.');
        target.image = number;
      } else if (pendingImage !== null) invalid('В вопросе больше одной картинки. Сейчас к вопросу можно прикрепить одну картинку.');
      else pendingImage = number;
      continue;
    }
    if(skill){
      const target=current??rows.at(-1);
      const value=skill[1].trim().replace(/\s+/g,' ');
      if(!target||Object.hasOwn(target,'skill'))invalid('Строка Skill: стоит не на своём месте или указана дважды.');
      if(!value||value.length>80)invalid('Skill: должен быть непустым и не длиннее 80 знаков.');
      target.skill=value;
      explanationActive=false;
      continue;
    }
    if (question && !current) {
      explanationActive=false;
      current = {number:Number(question[1]),text:question[2],options:[]};
      if (pendingImage !== null) { current.image = pendingImage; pendingImage = null; }
    } else if (question && current) {
      invalid('Перед следующим вопросом нет строки Answer:.');
    } else if (option && current) {
      if (option[1].toUpperCase() !== 'ABCD'[current.options.length]) invalid('Варианты должны идти по порядку: A, B, C, D.');
      current.options.push(option[2]);
    } else if (answer && current) {
      if(current.options.length){
        if(!/^[A-D]\.?$/i.test(answer[1]))invalid('После Answer: для вопроса с вариантами нужна одна буква A–D.');
        const correct='ABCD'.indexOf(answer[1][0].toUpperCase());
        if(current.options.length<2)invalid('Нужно минимум два варианта ответа.');
        if(correct>=current.options.length)invalid('Answer: указывает на вариант, которого нет.');
        rows.push({...finish(),correct});
      }else{
        const options=answer[1].replace(/\[frac\]([^|]+)\|([^[]+)\[\/frac\]/g,'$1/$2').split('|').map(value=>value.trim());
        if(options.length>20||options.some(value=>!value||value.length>400))invalid('Ответ для открытого вопроса пустой или слишком длинный (до 20 вариантов, до 400 знаков).');
        rows.push({...finish(),kind:'text',options,correct:0});
      }
      current = null;
    } else if (explanation && !current && rows.length && !Object.hasOwn(rows.at(-1),'explanation')) {
      rows.at(-1).explanation = explanation[1];
      explanationActive=true;
    } else if (!current && !question && !option && !answer && !explanation && explanationActive) {
      const previous = rows.at(-1);
      previous.explanation = [previous.explanation,line].filter(Boolean).join('\n');
    } else if (current && tableRow) {
      if (current.options.length) invalid('Таблица должна стоять в тексте вопроса, до вариантов ответа.');
      if (!current.inTable) { current.text += '\n[mono]'; current.inTable = true; }
      current.text += '\n' + line;
    } else if (current && !question && !/^(?:ответ|правильный ответ|answer|correct answer|javob)\s*:/iu.test(line)) {
      const last = current.options.length - 1;
      if (last >= 0) current.options[last] += ' ' + line;
      else current.text += ' ' + line;
    } else invalid(current ? 'Строка не распознана.' : 'Строка стоит вне вопроса. Каждый вопрос начинается с номера: «1. …».');
  }
  if (current) invalid('В последнем вопросе нет строки Answer:.');
  if (!rows.length) throw new ImportError('В файле не найдено ни одного вопроса.', 0, 0);
  if (rows.length > 100) throw new ImportError('В файле больше 100 вопросов. Разбейте его на части.', rows.length, 0);
  return rows;
}
// Sample file offered for download: a closed question, a closed question with a table, an open question.
export const importTemplate = [
  '1. A cloud service charges f(x) = 4x + 10 dollars for x gigabytes. What is f(5)?',
  'A) 20',
  'B) 30',
  'C) 40',
  'D) 50',
  'Answer: B',
  'Skill: Function evaluation',
  'Explanation: f(5) = 4(5) + 10 = 30.',
  '',
  '2. The table shows values of a function f. What is f(2)?',
  '| x    | 1 | 2 | 3  |',
  '| f(x) | 5 | 8 | 11 |',
  'A) 5',
  'B) 8',
  'C) 11',
  'D) 2',
  'Answer: B',
  'Skill: Reading tables',
  'Explanation: Find x = 2 in the table: f(2) = 8.',
  '',
  '3. A script handles 3 files every 4 seconds. How many files per second? (fraction or decimal)',
  'Answer: 3/4 | 0.75',
  'Skill: Fractions',
  'Explanation: 3 files / 4 seconds = 3/4 = 0.75.',
].join('\n');
