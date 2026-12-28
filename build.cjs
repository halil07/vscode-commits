/* global require, __dirname, console */
/* eslint-disable @typescript-eslint/no-require-imports */
const fs = require('node:fs');
const path = require('node:path');
const read = (file) => fs.readFileSync(path.join(__dirname, file), 'utf8').trim();
const catalog = JSON.parse(read('dizin.json'));
const tests = JSON.parse(read('test/index.json'));
const images = new Set();
const crops = JSON.parse(read('odak.json'));
const loadPages = (folder) =>
  fs
    .readdirSync(path.join(__dirname, folder))
    .filter((f) => f.endsWith('.md'))
    .sort()
    .map((file) => {
      const [header, ...blocks] = read(folder + '/' + file).split(/\r?\n## /);
      const [title, desc] = header
        .slice(2)
        .trim()
        .split(/\r?\n\r?\n/);
      const steps = blocks.map((block) => {
        const [label, body, link] = block.trim().split(/\r?\n\r?\n/);
        const image = link?.match(/\(\.\.\/images\/([^/]+\.png)\)$/)?.[1];
        if (!image || !fs.existsSync(path.join(__dirname, 'images', image))) {
          throw Error(file + ' ' + label);
        }
        images.add(image);
        const bytes = fs.readFileSync(path.join(__dirname, 'images', image));
        const width = bytes.readUInt32BE(16),
          height = bytes.readUInt32BE(20);
        const crop = crops[image];
        if (crop) {
          const [x, y, w, h] = crop;
          if (
            crop.length !== 4 ||
            !crop.every(Number.isInteger) ||
            x < 0 ||
            y < 0 ||
            w <= 0 ||
            h <= 0 ||
            x + w > width ||
            y + h > height
          )
            {throw Error('Geçersiz önizleme ' + image);}
        }
        return { width, height, crop, label: label.replace(/^\d+\.\s*/, ''), body, image };
      });
      const logs = [...new Set(steps.map((s) => s.image.split('-')[0]))];
      if (!steps.length || !desc || !title) {
        throw Error(file);
      }
      if (folder === 'senaryolar') {
        for (const log of logs) {
          if (!tests.includes(log) || !read('test/' + log + '.txt').endsWith('PASS')) {
            throw Error(file + ' ' + log);
          }
        }
      }
      return { id: file.slice(0, -3), title, desc, steps, logs };
    });
const lessons = loadPages('dersler');
const scenarios = loadPages('senaryolar');
if (scenarios.length !== 68 || scenarios.some((s, i) => s.id !== 'r' + String(i + 1).padStart(2, '0'))) {
  throw Error('Rapor sırası eksik veya hatalı');
}
const summary = [
  '# CommitLoom işlevsel test raporu · 68 senaryo',
  '',
  'Her satır rapordaki aynı numarayı izler. Adımları ve ekran görüntülerini görmek için uygulama adına tıklayın. Günlükler test gruplarına aittir.',
  '',
  '| No | Uygulama | Adım | Günlük |',
  '| --- | --- | ---: | --- |',
  ...scenarios.map(
    (s) =>
      '| ' +
      s.id.slice(1) +
      ' | [' +
      s.title +
      '](senaryolar/' +
      s.id +
      '.md) | ' +
      s.steps.length +
      ' | ' +
      s.logs.map((t) => '[' + t + '](test/' + t + '.txt)').join(', ') +
      ' |',
  ),
];
fs.writeFileSync(path.join(__dirname, 'SENARYOLAR.md'), summary.join('\n') + '\n');
for (const c of catalog.commands) {
  if (!lessons.some((l) => l.id === c.lesson && l.steps[c.step - 1])) {
    throw Error(c.command);
  }
}
const data = JSON.stringify({ lessons, scenarios, ...catalog, tests, count: images.size }).replaceAll(
  '<',
  '\\u003c',
);
const html = read('template.html').replace('/*DATA*/', () => data);
fs.writeFileSync(path.join(__dirname, 'index.html'), html + '\n');
console.log(lessons.length, 'ders,', scenarios.length, 'senaryo,', images.size, 'görsel');
