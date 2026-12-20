# question-bank-import

[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
[![Tests](https://img.shields.io/badge/tests-3%20passing-brightgreen.svg)](test)
[![No dependencies](https://img.shields.io/badge/dependencies-none-blue.svg)](package.json)

Turn a question bank written in Word, PDF or plain text into structured questions (multiple choice and open answer). It runs in the browser, has no server part and no dependencies to install.

It started as the import feature of a school journal and test app, where teachers upload their existing materials instead of retyping every question. It is split out here because the format and the parser are useful on their own.

## The format

One numbered question, options on their own lines, then an answer line:

```
1. A cloud service charges f(x) = 4x + 10 dollars for x gigabytes. What is f(5)?
A) 20
B) 30
C) 40
D) 50
Answer: B
Skill: Function evaluation
Explanation: f(5) = 4(5) + 10 = 30.

2. The table shows values of a function f. What is f(2)?
| x    | 1 | 2 | 3  |
| f(x) | 5 | 8 | 11 |
A) 5
B) 8
C) 11
D) 2
Answer: B

3. A script handles 3 files every 4 seconds. How many files per second?
Answer: 3/4 | 0.75
```

- Options are `A)`–`D)`, in order. A question without options is an open question; accepted answers are separated by `|`.
- `Answer:` also accepts `Ответ:`, `Javob:` and a few other spellings. `Skill:` and `Explanation:` are optional (`Навык`, `Пояснение`, `Izoh`, ...).
- Lines starting and ending with `|` become a table inside the question text.
- `[img:N]` attaches picture number N to the question. The Word reader produces these markers itself and returns the image bytes.
- Fractions and sub/superscripts coming from Word equations are turned into `[frac]a|b[/frac]`, `[sup]..[/sup]`, `[sub]..[/sub]`.
- Limits: 100 questions per file, 40 images per Word file, PDFs up to 12 MB and 40 pages.

A full example is in [`examples/sample-questions.txt`](examples/sample-questions.txt).

## Use

```js
import {parseQuestions, readDocxContent, readPdf, ImportError} from 'question-bank-import';

try {
  const text = await readPdf(file);              // or: (await readDocxContent(file)).text
  const questions = parseQuestions(text);
  // [{text, options, correct, skill?, explanation?, image?, kind?}, ...]
} catch (error) {
  if (error instanceof ImportError) {
    console.log(error.reason, error.question, error.line);   // points at the exact spot
  }
}
```

`readDocxContent(file)` returns `{text, images}`. `readDocx(file)` returns only the text. `buildDocx(lines, zipSync)` builds a small .docx from lines of text, handy for offering a downloadable template.

## Notes

- The Word and PDF readers need a browser (`DOMParser`, `File`). `parseQuestions` is plain JavaScript and works anywhere, including Node.
- `fflate` and `pdf.js` are loaded from jsDelivr the first time they are needed. If you would rather bundle them, change the two `import()` URLs.
- Error messages are currently in Russian. Making them translatable is the first thing on the wishlist, and a pull request for it would be very welcome.
- Scanned PDFs have no text layer and are rejected with a clear message. Run OCR first.

## Tests

```sh
npm test
```

## License

MIT
