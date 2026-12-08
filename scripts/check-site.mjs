import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.resolve(root, process.argv[2] || 'docs');
const expectedEnvironment = process.argv[3] || 'production';
if (!['production', 'development'].includes(expectedEnvironment)) {
  throw new Error(`Неизвестное окружение проверки: ${expectedEnvironment}`);
}
const failures = [];
const htmlFiles = [];
const hasSalesLanding = fs.existsSync(path.join(outDir, 'qa-course', 'index.html'));
const enforceNeutralBrand = expectedEnvironment === 'development' || hasSalesLanding;
const forbiddenPublishedPatterns = [
  [new RegExp(['Ka', 'ta\\s+Academy'].join(''), 'i'), 'прежнее латинское название'],
  [new RegExp(['Ка', 'та\\s+Академ'].join(''), 'iu'), 'прежнее русское название'],
  [new RegExp(['ka', 'ta\\.academy'].join(''), 'i'), 'технический адрес прежней платформы'],
  [new RegExp(['К шагу прикреплено ', 'видео'].join(''), 'iu'), 'удалённое уведомление о видео'],
  [new RegExp(['Видео не включено в локальную ', 'копию; сохранена только отметка о его наличии'].join(''), 'iu'), 'удалённое пояснение о видео'],
];

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.name.endsWith('.html')) htmlFiles.push(full);
  }
}

if (!fs.existsSync(path.join(outDir, 'index.html'))) failures.push('Нет docs/index.html');
else walk(outDir);

const unsafePatterns = [
  [/<script\b[^>]*\bsrc=["']https?:/i, 'внешний скрипт'],
  [/<[a-z][^>]*\bon[a-z]+\s*=/i, 'inline-обработчик события'],
  [/<[a-z][^>]*(?:href|src)=["']\s*javascript\s*:/i, 'javascript URL'],
  [/https?:\/\/[^/"']*academy[^/"']*\/api\//i, 'приватный API учебной платформы'],
  [/\b(?:answerId|answerText|prevResult|accessToken|refreshToken)\b/i, 'закрытое поле выгрузки'],
];

for (const file of htmlFiles) {
  const html = fs.readFileSync(file, 'utf8');
  const declaredEnvironment = html.match(/<body\b[^>]*\bdata-environment=["']([^"']+)["']/i)?.[1];
  if (declaredEnvironment !== expectedEnvironment) {
    failures.push(`${path.relative(root, file)}: окружение ${declaredEnvironment || 'не указано'}, ожидалось ${expectedEnvironment}`);
  }
  const devBadges = [...html.matchAll(/class=["'][^"']*\benv-badge\b[^"']*["']/gi)].length;
  const productionLinks = [...html.matchAll(/\bdata-production-link\b/gi)].length;
  if (expectedEnvironment === 'development') {
    if (devBadges !== 1) failures.push(`${path.relative(root, file)}: DEV-бейджей ${devBadges}, ожидался 1`);
    if (productionLinks !== 1) failures.push(`${path.relative(root, file)}: ссылок на продакшен ${productionLinks}, ожидалась 1`);
  } else if (devBadges || productionLinks) {
    failures.push(`${path.relative(root, file)}: dev-индикатор попал в production`);
  }
  for (const [pattern, label] of unsafePatterns) {
    if (pattern.test(html)) failures.push(`${path.relative(root, file)}: ${label}`);
  }
  for (const [pattern, label] of forbiddenPublishedPatterns) {
    if (pattern.test(html)) failures.push(`${path.relative(root, file)}: ${label}`);
  }
  if (enforceNeutralBrand && /Персональный\s+курс/iu.test(html)) {
    failures.push(`${path.relative(root, file)}: временное название курса`);
  }
  for (const tag of html.matchAll(/<(?:a|link|script)\b[^>]*>/gi)) {
    const ref = tag[0].match(/\b(?:href|src)=["']([^"']+)["']/i)?.[1];
    if (ref && !/^(?:https?:|data:|#)/i.test(ref)) {
      const clean = ref.split(/[?#]/)[0];
      const target = path.resolve(path.dirname(file), clean);
      const outsideTree = path.relative(outDir, target).startsWith('..') || path.isAbsolute(path.relative(outDir, target));
      const isProductionLink = /\bdata-production-link\b/i.test(tag[0]);
      if (isProductionLink) {
        const productionTargets = new Set([path.dirname(outDir), path.join(path.dirname(outDir), 'qa-course')]);
        if (expectedEnvironment !== 'development' || !productionTargets.has(target)) {
          failures.push(`${path.relative(root, file)}: некорректная ссылка на продакшен ${ref}`);
        }
        continue;
      }
      if (outsideTree) {
        failures.push(`${path.relative(root, file)}: ссылка выходит за пределы ${expectedEnvironment}: ${ref}`);
        continue;
      }
      if (clean && !fs.existsSync(target)) failures.push(`${path.relative(root, file)}: нет ${ref}`);
    }
  }
  const lesson = html.match(/<div class="lesson-content">([^]*?)<\/div>\s*<nav class="pager"/i)?.[1] || '';
  if (/<(?:iframe|object|embed|input|textarea|select|button)\b/i.test(lesson)) {
    failures.push(`${path.relative(root, file)}: интерактивный/встраиваемый элемент курса`);
  }
}

const lessonFiles = htmlFiles.filter((file) => /step-\d{3}\.html$/.test(file));
const searchText = fs.readFileSync(path.join(outDir, 'assets', 'search-index.json'), 'utf8');
const search = JSON.parse(searchText);
for (const record of search) {
  if (typeof record.url !== 'string' || record.url.startsWith('/') || record.url.includes('..')) {
    failures.push(`Поиск: URL выходит за пределы окружения: ${record.url}`);
  } else if (!fs.existsSync(path.join(outDir, record.url))) {
    failures.push(`Поиск: нет страницы ${record.url}`);
  }
}
for (const [pattern, label] of forbiddenPublishedPatterns) {
  if (pattern.test(searchText)) failures.push(`docs/assets/search-index.json: ${label}`);
}
const expectedLessons = 283;
const routeMapPath = path.join(outDir, 'assets', 'route-map.json');
const expectedSearchRecords = fs.existsSync(routeMapPath)
  ? JSON.parse(fs.readFileSync(routeMapPath, 'utf8')).length + 8
  : 289;
const hasDocumentationExamples = fs.existsSync(path.join(outDir, 'examples', 'test-case.html'));
const expectedHtmlFiles = hasSalesLanding ? (hasDocumentationExamples ? 303 : 299) : 298;
if (expectedEnvironment === 'development' && !hasSalesLanding) failures.push('В development нет продающей страницы курса');
if (lessonFiles.length !== expectedLessons) failures.push(`Страниц уроков: ${lessonFiles.length}, ожидалось ${expectedLessons}`);
if (search.length !== expectedSearchRecords) failures.push(`Записей поиска: ${search.length}, ожидалось ${expectedSearchRecords}`);
if (htmlFiles.length !== expectedHtmlFiles) failures.push(`HTML-файлов: ${htmlFiles.length}, ожидалось ${expectedHtmlFiles}`);
if (expectedEnvironment === 'development' && search.some((item) => /^(?:Форма обратной связи|Ревью)$/.test(item.type))) failures.push('В поиске остались формы обратной связи или ревью');

if (failures.length) {
  console.error(failures.join('\n'));
  process.exit(1);
}
console.log(JSON.stringify({ environment: expectedEnvironment, htmlFiles: htmlFiles.length, lessonPages: lessonFiles.length, searchRecords: search.length, unsafeFindings: 0, brokenLocalReferences: 0, escapedEnvironmentReferences: 0 }));
