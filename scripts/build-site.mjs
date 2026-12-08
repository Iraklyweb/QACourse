import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildCurriculum } from './curriculum.mjs';
import { introCourse } from './intro-course.mjs';

const activeIntroBlocks = introCourse.blocks.filter((block) => block.status !== 'removed');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourceDirName = process.env.COURSE_EXPORT_DIR || fs.readdirSync(root, { withFileTypes: true })
  .find((entry) => entry.isDirectory() && entry.name.endsWith('-academy-export'))?.name;
if (!sourceDirName) throw new Error('Не найден локальный каталог выгрузки курса');
const sourceDir = path.join(root, sourceDirName);
const outDir = path.join(root, 'docs');
const siteEnvironment = process.env.SITE_ENV || 'production';
if (!['production', 'development'].includes(siteEnvironment)) {
  throw new Error(`Неизвестное окружение: ${siteEnvironment}`);
}
const isDevelopment = siteEnvironment === 'development';
// The unified curriculum is the default in both published environments.
const isUnified = true;

const retiredHost = ['ka', 'ta', '.academy'].join('');
const retiredHostPattern = ['ka', 'ta', '\\.academy'].join('');
const retiredUrlPattern = new RegExp(`(?:https?://)?(?:[\\w-]+\\.)*${retiredHostPattern}(?:[/][^\\s"'<>]*)?`, 'gi');
const retiredLatinBrandPattern = new RegExp(['Ka', 'ta', '\\s+Academy'].join(''), 'gi');
const retiredCyrillicBrandPattern = new RegExp(['Ка', 'та', '\\s+Академ(?:ия|ии|ию|ией|ие)'].join(''), 'giu');
const retiredSupportHandlePattern = new RegExp(['@ka', 'ta_help_bot'].join(''), 'gi');
const retiredLatinNamePattern = new RegExp(['(?<![\\p{L}\\p{N}])Ka', 'ta(?![\\p{L}\\p{N}])'].join(''), 'giu');
const retiredCyrillicNamePattern = new RegExp(['(?<![\\p{L}\\p{N}])Ка', 'та(?![\\p{L}\\p{N}])'].join(''), 'giu');

function neutralizeBrand(value = '') {
  return String(value)
    .replace(retiredUrlPattern, '')
    .replace(retiredLatinBrandPattern, 'Курс QA')
    .replace(retiredCyrillicBrandPattern, 'Курс QA')
    .replace(retiredSupportHandlePattern, 'службу поддержки курса')
    .replace(retiredLatinNamePattern, 'курс QA')
    .replace(retiredCyrillicNamePattern, 'курс QA');
}

const courseDefs = [
  {
    slug: 'manual-testing',
    title: 'Ручное тестирование',
    course: 'manual-testing-course.json',
    content: 'manual-testing-content.json',
    summary: 'manual-testing-export-summary.json',
    accent: 'blue',
  },
  {
    slug: 'mqa-base',
    title: 'MQA Base',
    course: 'mqa-base-course.json',
    content: 'mqa-base-content.json',
    summary: 'mqa-base-export-summary.json',
    accent: 'amber',
  },
];

function readJson(file) {
  const value = JSON.parse(fs.readFileSync(path.join(sourceDir, file), 'utf8'));
  return value;
}

function escapeHtml(value = '') {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function attrValue(source, name) {
  const match = source.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  return match ? (match[1] ?? match[2] ?? match[3] ?? '') : '';
}

function safeHref(value) {
  const href = String(value || '').trim();
  if (href.startsWith('#')) return href;
  try {
    const parsed = new URL(href);
    const hostname = parsed.hostname.toLowerCase();
    if (hostname === retiredHost || hostname.endsWith(`.${retiredHost}`)) return '';
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.href;
  } catch {}
  return '';
}

function mediaLabel(rawTag) {
  const alt = neutralizeBrand(attrValue(rawTag, 'alt')).trim();
  const src = safeHref(attrValue(rawTag, 'src'));
  let origin = '';
  if (src) {
    try { origin = new URL(src).hostname; } catch {}
  }
  const parts = [alt || 'иллюстрация', origin].filter(Boolean);
  return `<span class="media-note" role="note"><span aria-hidden="true">▧</span> Изображение: ${parts.map(escapeHtml).join(' · ')}</span>`;
}

function sanitizeHtml(input = '') {
  let html = neutralizeBrand(input)
    .replace(/<!--[^]*?-->/g, '')
    .replace(/<(script|style|iframe|object|embed|form|button|input|textarea|select|option|meta|title|link)\b[^>]*>[^]*?<\/\1\s*>/gi, '')
    .replace(/<(script|style|iframe|object|embed|form|button|input|textarea|select|option|meta|title|link)\b[^>]*\/?>/gi, '');

  const allowed = new Set([
    'p', 'div', 'span', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
    'ul', 'ol', 'li', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td',
    'strong', 'b', 'em', 'i', 'u', 's', 'code', 'pre', 'br', 'hr', 'blockquote', 'a',
  ]);
  const sourceClasses = { 'lecture-container': 'lesson-source', section: 'lesson-section', 'content-block': 'lesson-block', 'method-block': 'lesson-method', 'info-box': 'lesson-info', 'definition-box': 'lesson-info', highlight: 'lesson-emphasis' };

  html = html.replace(/<\/?\s*([a-zA-Z0-9:-]+)\b[^>]*>/g, (tag, rawName) => {
    const name = rawName.toLowerCase();
    if (name === 'img' && !tag.startsWith('</')) return mediaLabel(tag);
    if (!allowed.has(name)) return '';
    if (tag.startsWith('</')) return `</${name}>`;
    if (name === 'br' || name === 'hr') return `<${name}>`;
    if (name === 'a') {
      const href = safeHref(attrValue(tag, 'href'));
      return href ? `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">` : '<a>';
    }
    if (name === 'td' || name === 'th') {
      const colspan = Number.parseInt(attrValue(tag, 'colspan'), 10);
      const rowspan = Number.parseInt(attrValue(tag, 'rowspan'), 10);
      const attrs = [
        Number.isInteger(colspan) && colspan > 1 && colspan < 25 ? ` colspan="${colspan}"` : '',
        Number.isInteger(rowspan) && rowspan > 1 && rowspan < 100 ? ` rowspan="${rowspan}"` : '',
      ].join('');
      return `<${name}${attrs}>`;
    }
    if (name === 'div' || name === 'span') {
      const classes = attrValue(tag, 'class').split(/\s+/).map((item) => sourceClasses[item]).filter(Boolean);
      return `<${name}${classes.length ? ` class="${[...new Set(classes)].join(' ')}"` : ''}>`;
    }
    return `<${name}>`;
  });

  return html
    .replace(/<p>\s*(?:&nbsp;|&#160;|<br>)?\s*<\/p>/gi, '')
    .replace(/<h[1-6]>\s*(?:&nbsp;|&#160;|<br>)?\s*<\/h[1-6]>/gi, '')
    .replace(/<(p|div|span)>\s*<\/\1>/gi, '')
    .replace(/[ \t]+$/gm, '')
    .trim();
}

function plainText(html = '') {
  return String(html)
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&laquo;|&raquo;/gi, '"')
    .replace(/&mdash;/gi, '—')
    .replace(/&ndash;/gi, '–')
    .replace(/&quot;/gi, '"')
    .replace(/&amp;/gi, '&')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function write(relative, content) {
  const target = path.join(outDir, relative);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content, 'utf8');
}

function faviconData() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#101827"/><path d="M8 8h14a3 3 0 0 1 3 3v13H11a3 3 0 0 1-3-3V8Z" fill="#4fd1c5"/><path d="M12 12h9M12 16h9M12 20h6" stroke="#101827" stroke-width="2" stroke-linecap="round"/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

function shell({ title, description, depth = 0, body, current = '' }) {
  const base = '../'.repeat(depth);
  const navCourse = !isUnified && current ? `<a href="${base}courses/${current}/">Курс</a>` : '';
  const environmentNav = isDevelopment
    ? `\n    <span class="env-badge" aria-label="Среда разработки">DEV</span><a class="production-link" data-production-link href="${base}../">Продакшен</a>`
    : '';
  return `<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="${escapeHtml(description)}">
  <meta name="color-scheme" content="dark light">
  <title>${escapeHtml(title)} · QA</title>
  <link rel="icon" type="image/svg+xml" href="${faviconData()}">
  <link rel="stylesheet" href="${base}assets/site.css">
  ${isUnified ? `<link rel="stylesheet" href="${base}assets/route.css">` : ''}
  <script src="${base}assets/site.js" defer></script>
</head>
<body data-base="${base}" data-environment="${siteEnvironment}">
  <a class="skip-link" href="#main">К содержанию</a>
  <header class="topbar">
    <a class="brand" href="${base}index.html" aria-label="Курс QA, главная"><span class="brand-mark">QA</span><span>Курс QA</span></a>${environmentNav}
    <nav aria-label="Основная навигация">
      <a href="${base}courses/${introCourse.slug}/">IT с нуля</a><a href="${base}index.html#main-route">Основной курс</a><a href="${base}examples/">Примеры документов</a><a href="${base}index.html#archive">Архив курсов</a>${navCourse ? `\n      ${navCourse}` : ''}
    </nav>
    <form class="search-mini" action="${base}search.html" role="search">
      <label class="sr-only" for="site-search-${depth}">Поиск по курсам</label>
      <input id="site-search-${depth}" name="q" type="search" placeholder="Найти тему…" autocomplete="off">
      <button type="submit" aria-label="Искать">⌕</button>
    </form>
  </header>
  <main id="main">${body}</main>
  <footer><span>Курс QA · без отслеживания и отправки ответов</span><a href="${base}about.html">О сайте</a></footer>
</body>
</html>`;
}

function landingShell({ body }) {
  const environmentNav = isDevelopment
    ? `<span class="env-badge landing-env" aria-label="Среда разработки">DEV</span><a class="landing-production" data-production-link href="../../qa-course/">Продакшен</a>`
    : '';
  return `<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="Курс ручного тестирования: последовательный путь от устройства IT-продукта до самостоятельной проверки веб-приложений, API и данных.">
  <meta name="color-scheme" content="dark">
  <title>Курс ручного тестирования · QA</title>
  <link rel="icon" type="image/svg+xml" href="${faviconData()}">
  <link rel="stylesheet" href="../assets/landing.css?v=4">
  <script src="../assets/landing.js?v=4" defer></script>
</head>
<body data-environment="${siteEnvironment}">
  <a class="landing-skip" href="#content">К содержанию</a>
  <header class="landing-header">
    <span class="landing-brand" aria-label="Курс QA"><span>QA</span><strong>Курс QA</strong></span>
    <nav aria-label="Навигация по странице"><a href="#results">Результат</a><a href="#program">Программа</a><a href="#format">Формат</a><a href="#faq">Вопросы</a></nav>
    <div class="landing-header-actions">${environmentNav}<button type="button" class="button button-small" data-interest>Узнать о старте</button></div>
  </header>
  <main id="content">${body}</main>
  <footer class="landing-footer"><span class="landing-brand"><span>QA</span><strong>Курс QA</strong></span><p>Последовательная программа для старта в ручном тестировании.</p><a href="#content">Наверх ↑</a></footer>
  <dialog class="interest-dialog" aria-labelledby="interest-title"><button class="dialog-close" type="button" data-dialog-close aria-label="Закрыть">×</button><span class="section-label">Скоро</span><h2 id="interest-title">Набор ещё не открыт</h2><p>Курс пока готовится к запуску. Здесь появится форма записи, когда будут определены формат участия, дата старта и стоимость.</p><button class="button" type="button" data-dialog-close>Понятно</button></dialog>
</body>
</html>`;
}

function courseCard(course, depth = 0) {
  const base = '../'.repeat(depth);
  return `<a class="course-card ${course.accent}" href="${base}courses/${course.slug}/">
    <span class="eyebrow">${isUnified ? 'Архив' : 'Курс'}</span>
    <h2>${escapeHtml(course.title)}</h2>
    <p>${escapeHtml(course.description)}</p>
    <dl><div><dt>Модули</dt><dd>${course.modules.length}</dd></div><div><dt>Темы</dt><dd>${course.chapterCount}</dd></div><div><dt>Страницы</dt><dd>${course.pages.length}</dd></div></dl>
    <span class="card-link">Открыть структуру <span aria-hidden="true">→</span></span>
  </a>`;
}

function pageKind(type) {
  return ({ lecture: 'Лекция', mentorCheckTask: 'Практическое задание' })[type] || 'Материал';
}

function cleanLessonHeading(html, title) {
  const normalized = (value) => plainText(value).replace(/&[a-z]+;|&#\d+;/gi, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').toLocaleLowerCase('ru').trim();
  const first = /<h1>([\s\S]*?)<\/h1>/i.exec(html);
  if (!first) return html;
  const heading = normalized(first[1]);
  const pageTitle = normalized(title);
  return heading === pageTitle || heading === pageTitle.replace(/^лекция\s+/, '') ? html.replace(first[0], '') : html;
}

function countNoun(count, one, few, many) {
  const suffix = count % 100 >= 11 && count % 100 <= 14 ? many : count % 10 === 1 ? one : count % 10 >= 2 && count % 10 <= 4 ? few : many;
  return `${count} ${suffix}`;
}

const stepCount = (count) => countNoun(count, 'шаг', 'шага', 'шагов');
const pageCount = (count) => countNoun(count, 'страница', 'страницы', 'страниц');
const moduleCount = (count) => countNoun(count, 'модуль', 'модуля', 'модулей');
const topicCount = (count) => countNoun(count, 'тема', 'темы', 'тем');
const courseCount = (count) => countNoun(count, 'курс', 'курса', 'курсов');

function displayStageTitle(title) { return title.replace(/^\d+\.\s*/, ''); }

const friendlySubmissionNote = '<p>Оформите результат в удобном для вас виде: например, в Google Таблицах, Excel, текстовом документе или другом понятном формате. Главное, чтобы структура работы хорошо читалась. Если делитесь ссылкой, убедитесь, что материал открывается для просмотра.</p>';

function makeSubmissionInstructionsFriendly(html) {
  return html
    .replace(/Формат предоставления и сдачи:/gi, 'Как оформить результат:')
    .replace(/Формат сдачи:/gi, 'Как оформить результат:')
    .replace(
      /<p\b[^>]*>(?:(?!<\/p>)[\s\S])*?приниматься не будут\.(?:(?!<\/p>)[\s\S])*?<\/p>/gi,
      friendlySubmissionNote,
    )
    .replace(
      /<(h3|p)\b[^>]*>(?:(?!<\/\1>)[\s\S])*?Инструкция, как в Google Таблицах дать доступ:(?:(?!<\/\1>)[\s\S])*?<\/\1>\s*<ol>[\s\S]*?<\/ol>/gi,
      '',
    )
    .replace(
      /<p\b[^>]*>(?:(?!<\/p>)[\s\S])*?Все последующие домашние задания(?:(?!<\/p>)[\s\S])*?<\/p>/gi,
      '<p>Этот шаблон можно использовать и для следующих заданий, если вам так удобнее.</p>',
    )
    .replace(
      /Используйте предоставленный\s*(?:<strong>\s*<\/strong>\s*)?шаблон для сдачи ДЗ/gi,
      'При желании используйте предоставленный шаблон для оформления работы',
    )
    .replace(/Необходимо скопировать файл себе:/gi, 'Если хотите работать в шаблоне, создайте свою копию:')
    .replace(
      /Созданный JSON прислать в Google Таблицах\./gi,
      'Результат можно передать удобным способом: приложить JSON-файл, вставить код в документ или поделиться ссылкой на материал.',
    )
    .replace(
      /Исправленную версию прислать в Google Таблице\./gi,
      'Исправленную версию можно передать JSON-файлом, вставить в документ или предоставить по ссылке.',
    )
    .replace(
      /<p\b[^>]*><strong>Как сдавать ДЗ:<\/strong><br\s*\/?>[\s\S]*?Google Таблиц[\s\S]*?<\/p>/gi,
      '<p><strong>Как оформить результат:</strong><br>Передайте JSON удобным способом: отдельным файлом, кодом в документе или ссылкой. Главное, чтобы весь JSON был виден целиком, сохранял форматирование и его можно было скопировать для проверки.</p>',
    )
    .replace(
      /<p>в гугл таблицах должны быть скриншоты выполненного задания\./gi,
      '<p>Добавьте скриншоты выполненного задания в удобный документ или приложите их отдельными файлами.',
    )
    .replace(
      /необходимо указать эти замечания в гугл таблицах\./gi,
      'добавьте эти замечания к работе в удобной форме.',
    )
    .replace(
      /<p\b[^>]*>(?:(?!<\/p>)[\s\S])*?Экспортируй коллекцию Postman(?:(?!<\/p>)[\s\S])*?Google Таблицы\.(?:(?!<\/p>)[\s\S])*?<\/p>/gi,
      '<p>Экспортируйте коллекцию Postman и приложите файл или ссылку на него удобным способом.</p>',
    );
}

function editorializeLessonHtml(courseSlug, pageNumber, html) {
  html = makeSubmissionInstructionsFriendly(html);
  if (courseSlug === 'manual-testing' && pageNumber === 61) {
    html = html.replace(
      'Программы вроде Microsoft Word или Excel: вся работа происходит локально на вашем устройстве.',
      '«1С:Предприятие» в режиме толстого клиента: интерфейс и значительная часть бизнес-логики выполняются на компьютере пользователя, а сервер или база данных используются для хранения и обмена данными.',
    );
    return html.replace(
      /<h3><span><strong>Как это связано с клиент-серверной архитектурой\?<\/strong><\/span><\/h3>/,
      `<section class="lesson-section client-comparison">
        <h2>Наглядный пример: Google Таблицы и Microsoft Excel</h2>
        <div class="lesson-method"><h3>Google Таблицы &mdash; преимущественно тонкий клиент</h3><p>Пользователь открывает таблицу в браузере, а хранение, синхронизация, совместное редактирование и значительная часть логики связаны с серверами Google. Браузер показывает интерфейс и передаёт действия пользователя серверу. Без связи с сервером возможности ограничены, хотя отдельный офлайн-режим существует.</p></div>
        <div class="lesson-method"><h3>Microsoft Excel для компьютера &mdash; преимущественно толстый клиент</h3><p>Программа устанавливается на компьютер, сама выполняет вычисления и может хранить файлы локально. С таблицами можно полноценно работать без интернета; сервер нужен только для дополнительных возможностей, например облачного хранения или совместного редактирования.</p></div>
        <div class="lesson-info"><p><strong>Главное различие:</strong> в Google Таблицах основная работа заметно зависит от сервера, а настольный Excel выполняет большую часть работы на компьютере пользователя. Это не абсолютные категории: Google Таблицы умеют работать офлайн, а Excel использует облачные функции. Тип клиента определяют по тому, где выполняется основная логика в конкретном режиме работы.</p></div>
      </section>

      <h3><span><strong>Как это связано с клиент-серверной архитектурой?</strong></span></h3>`,
    );
  }
  if (courseSlug === 'manual-testing' && pageNumber === 63) {
    const withoutChecklist = html.replace(
      /<p><strong>Что нужно уметь рассказать<\/strong>[\s\S]*?<p><strong>Всё остальное &mdash; для общего развития<\/strong><\/p>/,
      '',
    );
    return `<div class="lesson-info"><p><strong>Вся лекция &mdash; для общего развития.</strong></p></div>${withoutChecklist}`;
  }
  if (courseSlug === 'manual-testing' && pageNumber === 64) {
    return `<section class="editorial-intro frontend-backend-lesson">
      <p>Фронтенд и бэкенд &mdash; это разные части приложения. Фронтенд отвечает за интерфейс и действия пользователя, а бэкенд &mdash; за серверную логику, обработку и хранение данных. Они используют разные инструменты, но фреймворки и библиотеки встречаются с обеих сторон.</p>

      <h2>Что такое фреймворк и библиотека</h2>
      <p><strong>Фреймворк</strong> &mdash; готовый каркас, который задаёт структуру приложения и правила организации кода. <strong>Библиотека</strong> &mdash; набор инструментов для отдельных задач: разработчик сам решает, где и как их применять.</p>
      <div class="lesson-info"><p>Фреймворк &mdash; не синоним фронтенда. Существуют фронтенд- и бэкенд-фреймворки. Они решают разные задачи, но помогают быстрее и единообразнее создавать приложения.</p></div>

      <h2>Фронтенд (Frontend)</h2>
      <p>Фронтенд &mdash; часть приложения, которую видит пользователь и с которой взаимодействует: страницы, кнопки, формы, меню и сообщения.</p>
      <ul>
        <li><strong>HTML</strong> описывает структуру страницы.</li>
        <li><strong>CSS</strong> отвечает за внешний вид и расположение элементов.</li>
        <li><strong>JavaScript</strong> добавляет интерактивность и позволяет обращаться к серверу.</li>
      </ul>
      <div class="lesson-method"><h3>Инструменты фронтенда</h3><p><strong>Angular</strong> и <strong>Vue</strong> &mdash; примеры фронтенд-фреймворков. <strong>React</strong> &mdash; библиотека для построения пользовательских интерфейсов. С их помощью создают сложные интерфейсы и обновляют данные на странице без полной перезагрузки.</p></div>

      <h2>Бэкенд (Backend)</h2>
      <p>Бэкенд &mdash; внутренняя часть системы. Он принимает запросы, выполняет бизнес-логику, проверяет права доступа, работает с базой данных и возвращает ответ клиенту.</p>
      <ul>
        <li><strong>Java:</strong> Spring.</li>
        <li><strong>Python:</strong> Django и FastAPI.</li>
        <li><strong>JavaScript и TypeScript:</strong> Express и NestJS.</li>
        <li><strong>PHP:</strong> Laravel.</li>
        <li><strong>C#:</strong> ASP.NET Core.</li>
      </ul>
      <div class="lesson-info"><p><strong>Node.js</strong> сам по себе не является фреймворком: это среда выполнения JavaScript. На её основе работают бэкенд-фреймворки и библиотеки, например Express и NestJS.</p></div>

      <h2>Как фронтенд и бэкенд работают вместе</h2>
      <p>Например, при входе в аккаунт фронтенд получает логин и пароль и отправляет запрос. Бэкенд проверяет данные, обращается к базе, создаёт сессию и возвращает результат. После этого фронтенд показывает личный кабинет или сообщение об ошибке.</p>
      <p>Тестировщику важно понимать границу между частями системы: проблема с отображением чаще связана с фронтендом, неверный расчёт или ошибка доступа &mdash; с бэкендом, а неправильные данные могут появиться на любом участке обмена.</p>

      <p><strong>Что нужно уметь рассказать</strong><br>
      &ndash; Что такое фронтенд и бэкенд<br>
      &ndash; Как они взаимодействуют через запросы и ответы<br>
      &ndash; Почему фреймворки существуют и во фронтенде, и в бэкенде</p>
      <p><strong>Названия конкретных фреймворков &mdash; для общего развития</strong></p>
    </section>`;
  }
  if (courseSlug === 'manual-testing' && pageNumber === 123) {
    return html.replace(
      /<p>Мы уже <strong>изучали тему требований<\/strong>, и выполняя <strong>домашние задания<\/strong>, вы <strong>сами формировали требования<\/strong>\. На их основе вы создавали <strong>тестовую документацию<\/strong> и определяли, как система должна работать\./,
      '<p>Вы уже познакомились с темой требований и их основными источниками. Теперь разберём, как анализировать требования, находить в них пробелы и использовать их как основу для проверок.',
    );
  }
  if (courseSlug === 'mqa-base' && pageNumber === 36) {
    return html.replace('Купить билет один детский билет на текущую дату.', 'Купить один детский билет на текущую дату.');
  }
  if (courseSlug === 'mqa-base' && pageNumber === 41) {
    return `${html}<section class="lesson-section merged-lesson"><h2>Приоритет в баг-репортах</h2>
      <p>В баг-репорте приоритет показывает, в каком порядке команде стоит исправлять найденные ошибки. Он не описывает масштаб поломки — для этого используется серьёзность, — а помогает решить, чем заниматься раньше.</p>
      <div class="lesson-method"><p><strong>Высокий приоритет</strong> получают ошибки, заметно влияющие на ключевые сценарии или доверие пользователя. Например, после оплаты не приходит подтверждение либо при сохранении теряется часть введённых данных.</p></div>
      <div class="lesson-method"><p><strong>Средний приоритет</strong> подходит для ошибок, которые не блокируют основное действие, но делают его неочевидным или неудобным. Например, фильтр срабатывает со второго раза или данные обновляются только после перезагрузки.</p></div>
      <div class="lesson-method"><p><strong>Низкий приоритет</strong> используют для небольших неточностей, не влияющих на функциональность: неудачной формулировки уведомления или незначительного расхождения с макетом.</p></div>
      <div class="lesson-info"><p>Первичную оценку может поставить тестировщик, а команда или владелец продукта — изменить её с учётом сроков и бизнес-рисков. Главное, чтобы причина выбранного приоритета была понятна всем участникам.</p></div>
    </section>`;
  }
  if (courseSlug === 'mqa-base' && pageNumber === 52) {
    return html.replace(
      /<div class="lesson-method">\s*<p><strong>&mdash; Разные &ldquo;где&rdquo;\.<\/strong><\/p>[\s\S]*?<\/div>/,
      `<div class="lesson-method">
        <p><strong>&mdash; Разные &ldquo;где&rdquo;.</strong></p>
        <p>Иногда один тест-кейс постепенно захватывает несколько экранов, разделов или даже приложений. В результате в нём появляется несколько самостоятельных точек проверки, каждая из которых может работать или сломаться независимо.</p>
        <p>Например, тестировщик оформляет заказ, а затем переходит в личный кабинет и проверяет, появился ли этот заказ в истории покупок. На первый взгляд это один пользовательский путь, но фактически здесь проверяются две разные функции:</p>
        <ol><li>оформление заказа;</li><li>отображение созданного заказа в личном кабинете.</li></ol>
        <p>Первый тест-кейс может заканчиваться после успешного оформления: система приняла заказ, присвоила ему номер и показала страницу подтверждения.</p>
        <p>Для второго тест-кейса оформление заказа становится предусловием: в системе уже должен существовать заказ. После этого тестировщик открывает личный кабинет и проверяет его номер, состав, сумму и статус.</p>
        <p>Такое разделение помогает точнее определить причину ошибки. Если заказ успешно оформлен, но не появился в личном кабинете, сразу понятно: проблема находится не в оформлении, а в отображении или передаче данных.</p>
        <h3>Другие примеры</h3>
        <ul>
          <li><strong>Регистрация и профиль:</strong> отдельно проверить успешную регистрацию и отображение данных нового пользователя в профиле.</li>
          <li><strong>Каталог и корзина:</strong> отдельно проверить добавление товара и его отображение или изменение на странице корзины.</li>
          <li><strong>Создание объявления и каталог:</strong> отдельно проверить публикацию объявления и его появление в общем списке.</li>
          <li><strong>Панель администратора и сайт:</strong> отдельно проверить изменение цены и отображение новой цены в карточке товара.</li>
          <li><strong>Заказ и уведомление:</strong> отдельно проверить создание заказа и отправку письма или push-уведомления.</li>
        </ul>
        <h3>Когда разделять не обязательно</h3>
        <p>Не нужно автоматически создавать новый тест-кейс при каждом переходе между страницами. Если все экраны необходимы для достижения одной цели, сценарий может оставаться цельным.</p>
        <p>Например, восстановление пароля включает форму запроса, письмо, переход по ссылке, установку нового пароля и вход в систему. Несмотря на несколько экранов и каналов, это один связный сценарий &mdash; восстановление доступа.</p>
        <p>При необходимости его можно дополнительно разбить на точечные проверки, но цельный сквозной тест всё равно останется полезным.</p>
        <h3>Как понять, что проверку пора разделить</h3>
        <p>Задайте несколько вопросов:</p>
        <ul>
          <li>У частей сценария разные цели?</li>
          <li>Может ли одна часть работать, а другая &mdash; сломаться?</li>
          <li>Можно ли запускать вторую проверку независимо от первой?</li>
          <li>Нужны ли для частей разные предусловия или тестовые данные?</li>
          <li>Будет ли по результату непонятно, в каком разделе появилась ошибка?</li>
        </ul>
        <p>Если на несколько вопросов ответ &ldquo;да&rdquo;, проверки лучше разделить. Один тест-кейс должен проверять одну понятную цель. Сквозной пользовательский сценарий можно оставить отдельно, но он не должен заменять точечные проверки отдельных функций.</p>
      </div>`,
    );
  }
  if (courseSlug === 'mqa-base' && pageNumber === 73) {
    return `<section class="editorial-intro">
      <h2>Как проходить курс</h2>
      <p>Материалы расположены по нарастающей сложности: новые темы опираются на то, что вы уже прошли. Поэтому в первый раз двигайтесь по порядку, даже если отдельная тема кажется знакомой.</p>
      <div class="lesson-method"><h3>Сначала поймите основную мысль</h3><p>Не пытайтесь запомнить каждую формулировку. После лекции попробуйте своими словами ответить на два вопроса: что я узнал и где это пригодится тестировщику. Если можете объяснить тему без текста перед глазами, значит основа понятна.</p></div>
      <div class="lesson-method"><h3>Практику выполняйте самостоятельно</h3><p>Сначала сделайте собственную попытку и только потом сверяйтесь с примерами. Ошибочный первый вариант полезнее бездумно скопированного правильного ответа: он показывает, какое место нужно разобрать ещё раз.</p></div>
      <div class="lesson-method"><h3>Фиксируйте вопросы</h3><p>Если что-то непонятно, запишите конкретный вопрос и продолжайте, когда это не мешает следующей теме. Часть терминов станет понятнее позже, когда появится связанный пример или инструмент.</p></div>
      <div class="lesson-method"><h3>Возвращайтесь к сложным темам</h3><p>После практики перечитайте лекцию и сравните новое понимание с первым. Особенно полезно возвращаться к требованиям, тестовой документации, тест-дизайну, API и SQL: эти темы раскрываются постепенно.</p></div>
      <div class="lesson-method"><h3>Проверяйте себя объяснением</h3><p>Попробуйте рассказать изученное так, будто отвечаете коллеге или на собеседовании: дать определение, привести пример и объяснить, зачем это нужно. Если объяснение распадается, отметьте пробел и вернитесь к нужному фрагменту.</p></div>
      <div class="lesson-info"><p><strong>Ошибки и непонимание &mdash; нормальная часть обучения.</strong> Цель не в том, чтобы пройти страницы как можно быстрее, а в том, чтобы постепенно научиться применять материал в новых ситуациях.</p></div>
    </section>`;
  }
  return html;
}

const whyTestIntro = `<section class="editorial-intro principles-lesson">
  <h2>Зачем тестировать</h2>
  <p>Тестирование помогает обнаружить расхождение между тем, как продукт должен работать, и тем, что получает пользователь. Оно снижает неопределённость и помогает команде принять обоснованное решение о выпуске, но не превращает продукт в систему без единой ошибки.</p>
  <p>Семь принципов ниже объясняют, почему тестировщик выбирает приоритеты, начинает работу до появления готового кода и регулярно пересматривает проверки. Это не строгие инструкции на каждый случай, а ориентиры для принятия решений.</p>

  <figure class="course-visual"><img src="../../assets/testing-principles/seven-testing-principles.png" alt="Тестировщик рассматривает цифровой продукт, окружённый семью визуальными символами принципов тестирования" width="1536" height="1024" loading="lazy"><figcaption>Принципы помогают не пытаться проверить всё подряд, а выбирать проверки осознанно.</figcaption></figure>

  <h2>Семь принципов тестирования</h2>

  <h3>1. Исчерпывающее тестирование невозможно</h3>
  <p>У любой системы слишком много комбинаций данных, состояний, устройств и действий. Даже поле из нескольких символов может иметь огромное количество вариантов. Проверить абсолютно всё нельзя ни вручную, ни автотестами.</p>
  <div class="lesson-info"><p><strong>На практике:</strong> проверки выбирают по рискам и приоритетам. Используют классы эквивалентности, граничные значения, критические пользовательские пути и статистику реального использования.</p></div>

  <h3>2. Тестирование демонстрирует наличие дефектов, а не их отсутствие</h3>
  <p>Если проверка нашла ошибку, её существование подтверждено. Если все проверки прошли, это означает только то, что в проверенных условиях известные проблемы не проявились. Непроверенный сценарий всё ещё может содержать дефект.</p>
  <div class="lesson-info"><p><strong>На практике:</strong> корректная формулировка результата звучит как «критические сценарии проверены, известных блокирующих дефектов нет», а не «багов в продукте нет».</p></div>

  <h3>3. Заблуждение об отсутствии ошибок</h3>
  <p>Команда может идеально реализовать неправильное или ненужное требование. Приложение будет работать без технических сбоев, но пользователь не сможет решить свою задачу. Качество связано не только с кодом, но и с тем, подходит ли результат людям и бизнесу.</p>
  <div class="lesson-info"><p><strong>На практике:</strong> проверяют не только соответствие спецификации, но и смысл требования, понятность сценария и достижение ожидаемого результата.</p></div>

  <h3>4. Раннее тестирование сохраняет время и деньги</h3>
  <p>Ошибку в требовании или макете дешевле исправить до разработки. Если та же проблема попадёт в готовый код или production, придётся менять реализацию, обновлять тесты, повторять проверки и иногда исправлять данные пользователей.</p>
  <div class="lesson-info"><p><strong>На практике:</strong> тестировщик участвует в обсуждении требований, задаёт вопросы к макетам, проверяет критерии приёмки и заранее отмечает спорные случаи.</p></div>

  <h3>5. Принцип скопления или кластеризация дефектов</h3>
  <p>Большая часть ошибок часто находится в небольшом числе модулей. Причиной может быть сложная логика, частые изменения, слабая документация, большое количество интеграций или накопленный технический долг.</p>
  <div class="lesson-info"><p><strong>На практике:</strong> если в одном месте найдено несколько связанных проблем, этот участок проверяют глубже. При этом остальные части продукта не исключают из тестирования полностью.</p></div>

  <h3>6. Тестирование зависит от контекста</h3>
  <p>Для интернет-магазина, медицинской системы, игры и банковского приложения нельзя использовать одну и ту же стратегию. Отличаются риски, цена ошибки, аудитория, устройства, сроки, законодательные требования и допустимый уровень качества.</p>
  <div class="lesson-info"><p><strong>На практике:</strong> перед составлением проверок уточняют тип продукта, его пользователей, ключевые риски, окружение, частоту релизов и доступные ресурсы.</p></div>

  <h3>7. Парадокс пестицида</h3>
  <p>Один и тот же набор проверок хорошо находит уже известные типы проблем, но постепенно перестаёт открывать новые. Продукт меняется, а непройденные пути и необычные сочетания условий остаются за пределами привычной регрессии. Этот эффект традиционно называют парадоксом пестицида.</p>

  <figure class="course-visual course-meme"><img src="../../assets/testing-principles/pesticide-paradox.png" alt="Тестировщик повторяет одинаковые успешные проверки, пока ошибки остаются на другом непройденном пути" width="1536" height="1024" loading="lazy"><figcaption>Если всегда идти по одной и той же дорожке, новые дефекты могут остаться рядом незамеченными.</figcaption></figure>

  <div class="lesson-info"><p><strong>На практике:</strong> тест-кейсы пересматривают, добавляют новые данные и сценарии, применяют разные техники, исследовательское тестирование и анализ новых рисков. Автотесты также обновляют вместе с продуктом.</p></div>

  <h2>Как использовать принципы вместе</h2>
  <ul>
    <li>Не пытайтесь проверить всё - определяйте риски и приоритеты.</li>
    <li>Начинайте задавать вопросы ещё на этапе идеи, требования и макета.</li>
    <li>Не обещайте отсутствие ошибок - объясняйте, что именно проверено и какие риски остаются.</li>
    <li>Учитывайте назначение продукта и цену возможной ошибки.</li>
    <li>Пересматривайте регрессию после изменений и найденных дефектов.</li>
  </ul>
</section>`;

const courses = courseDefs.map((def) => {
  const structure = readJson(def.course);
  const pages = readJson(def.content);
  const summary = readJson(def.summary);
  if (!Array.isArray(pages)) throw new Error(`${def.content}: ожидался массив`);
  if (summary.pagesExported !== pages.length || summary.errors !== 0) {
    throw new Error(`${def.slug}: контрольные количества выгрузки не совпадают`);
  }

  const ordered = pages.map((page, index) => {
    let safeTitle = neutralizeBrand(page.content?.title || page.heading?.taskTitle || `Шаг ${index + 1}`);
    if (def.slug === 'mqa-base' && index + 1 === 1) safeTitle = 'Лекция «Семь принципов тестирования»';
    if (def.slug === 'mqa-base' && index + 1 === 41) safeTitle = 'Лекция «Приоритет в тестовой документации»';
    if (def.slug === 'mqa-base' && index + 1 === 73) safeTitle = 'Лекция «Как проходить курс»';
    const safeHtml = cleanLessonHeading(sanitizeHtml(page.content?.description || ''), safeTitle);
    const moduleName = def.slug === 'mqa-base' && index + 1 === 73 ? 'Старт и устройство продукта' : neutralizeBrand(page.moduleName);
    const chapterName = def.slug === 'mqa-base' && index + 1 === 73 ? 'Как проходить курс' : neutralizeBrand(page.chapterName);
    return {
      ...page,
      moduleName,
      chapterName,
      index,
      number: index + 1,
      file: `step-${String(index + 1).padStart(3, '0')}.html`,
      safeTitle,
      safeHtml: def.slug === 'mqa-base' && index === 0
        ? whyTestIntro
        : editorializeLessonHtml(def.slug, index + 1, safeHtml),
    };
  }).filter((page) => page.taskType !== 'multi_input' && page.taskType !== 'review_step');

  const modules = [];
  for (const page of ordered) {
    let module = modules.find((item) => item.position === page.modulePosition);
    if (!module) {
      module = { position: page.modulePosition, name: page.moduleName, chapters: [] };
      modules.push(module);
    }
    let chapter = module.chapters.find((item) => item.id === page.chapterId);
    if (!chapter) {
      chapter = { id: page.chapterId, position: page.chapterPosition, name: page.chapterName, pages: [] };
      module.chapters.push(chapter);
    }
    chapter.pages.push(page);
  }
  modules.sort((a, b) => a.position - b.position);
  for (const module of modules) module.chapters.sort((a, b) => a.position - b.position);

  return {
    ...def,
    description: neutralizeBrand(structure.courseInfo?.description?.split(/\n\s*\n/)[0]?.trim() || 'Учебные материалы курса.'),
    duration: neutralizeBrand(structure.courseInfo?.transitTime || ''),
    workload: neutralizeBrand(structure.courseInfo?.filling || ''),
    modules,
    pages: ordered,
    chapterCount: modules.reduce((sum, module) => sum + module.chapters.length, 0),
    summary,
  };
});

if (!process.argv.includes('--incremental')) fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

const totalSourcePages = courses.reduce((sum, course) => sum + course.pages.length, 0);
const totalChapters = courses.reduce((sum, course) => sum + course.chapterCount, 0);
const curriculum = buildCurriculum(courses);
const totalPages = curriculum.records.length;
const mainCourseHours = curriculum.stages.reduce((sum, stage) => sum + stage.hours, 0);
const totalCourseHours = mainCourseHours + introCourse.totalMinutes / 60;
const routeByUrl = new Map(curriculum?.records.map((record, index) => [record.url, { record, index }]) || []);
const routeBySourceKey = new Map(curriculum?.records.map((record) => [`${record.source.course === 'mqa-base' ? 'Q' : 'M'}${record.source.step}`, record]) || []);

const documentationExamples = [
  {
    slug: 'test-case',
    title: 'Тест-кейс: успешное оформление заказа',
    kind: 'Тест-кейс',
    lessonUrl: 'courses/mqa-base/step-003.html',
    teaser: 'Предусловия, тестовые данные, последовательность шагов и ожидаемый результат каждого действия.',
  },
  {
    slug: 'checklist',
    title: 'Чек-лист: проверка корзины и заказа',
    kind: 'Чек-лист',
    lessonUrl: 'courses/mqa-base/step-004.html',
    teaser: 'Компактный набор проверок без подробного сценария выполнения.',
  },
  {
    slug: 'bug-report',
    title: 'Баг-репорт: заказ создаётся дважды',
    kind: 'Баг-репорт',
    lessonUrl: 'courses/mqa-base/step-005.html',
    teaser: 'Заголовок, окружение, шаги воспроизведения, фактический и ожидаемый результаты.',
  },
];
const documentationExampleByLesson = new Map(documentationExamples.map((example) => [example.lessonUrl, example]));

function documentationSequence() {
  const steps = [
    ['Требование', 'Понять ожидаемое поведение'],
    ['Чек-лист', 'Определить набор проверок'],
    ['Тест-кейс', 'Подробно описать важный сценарий'],
    ['Выполнение', 'Сравнить результат с ожиданием'],
    ['Баг-репорт', 'Зафиксировать найденное отклонение'],
  ];
  return `<ol class="document-flow">${steps.map(([title, description], index) => `<li><span>${String(index + 1).padStart(2, '0')}</span><div><strong>${title}</strong><small>${description}</small></div></li>`).join('')}</ol>`;
}

function documentationExampleNav(activeSlug) {
  return `<nav class="example-switcher" aria-label="Примеры документации">${documentationExamples.map((example) => `<a${example.slug === activeSlug ? ' aria-current="page"' : ''} href="${example.slug}.html">${example.kind}</a>`).join('')}</nav>`;
}

function lessonExampleCallout(example) {
  return `<details class="lesson-example"><summary><span><small>Учебный пример</small><strong>Посмотреть: ${escapeHtml(example.kind.toLowerCase())}</strong></span><span aria-hidden="true">+</span></summary><div><p>${escapeHtml(example.teaser)}</p><a class="example-button" href="../../examples/${example.slug}.html">Открыть полный пример →</a></div></details>`;
}

function examplePageBody(example) {
  const sharedHead = `<div class="example-page-head"><nav class="breadcrumbs" aria-label="Хлебные крошки"><a href="../index.html">Главная</a><span>/</span><a href="index.html">Примеры документов</a><span>/</span><span>${escapeHtml(example.kind)}</span></nav><span class="eyebrow">Учебный пример · вымышленный продукт Demo Shop</span><h1>${escapeHtml(example.title)}</h1><p>${escapeHtml(example.teaser)}</p></div>${documentationExampleNav(example.slug)}`;
  if (example.slug === 'test-case') return `${sharedHead}<article class="document-example">
    <details><summary><strong>Пустой шаблон</strong><span>Что заполнять</span></summary><div class="document-panel"><button class="copy-document" type="button" data-copy-target="test-case-template">Скопировать шаблон</button><pre id="test-case-template">ID:\nНазвание:\nЦель проверки:\nПредусловия:\nТестовые данные:\nШаги и ожидаемые результаты:\nПостусловия:\nПриоритет:</pre></div></details>
    <details open><summary><strong>Заполненный пример</strong><span>Как выглядит документ</span></summary><div class="document-panel"><dl class="document-meta"><div><dt>ID</dt><dd>TC-ORDER-001</dd></div><div><dt>Приоритет</dt><dd>Высокий</dd></div><div><dt>Название</dt><dd>Успешное оформление заказа авторизованным пользователем</dd></div><div><dt>Цель</dt><dd>Убедиться, что пользователь может оформить один товар с доставкой курьером</dd></div><div><dt>Предусловия</dt><dd>Пользователь авторизован; товар «Беспроводная мышь» доступен; корзина пуста</dd></div><div><dt>Тестовые данные</dt><dd>Адрес: Учебная улица, 10; способ оплаты: при получении</dd></div></dl><div class="document-table-wrap"><table class="doc-table doc-steps"><thead><tr><th>№</th><th>Действие</th><th>Ожидаемый результат</th></tr></thead><tbody><tr><td data-label="Шаг">1</td><td data-label="Действие">Открыть карточку товара «Беспроводная мышь»</td><td data-label="Ожидаемый результат">Карточка открыта, товар доступен для заказа</td></tr><tr><td data-label="Шаг">2</td><td data-label="Действие">Нажать «Добавить в корзину»</td><td data-label="Ожидаемый результат">Товар добавлен, счётчик корзины равен 1</td></tr><tr><td data-label="Шаг">3</td><td data-label="Действие">Открыть корзину</td><td data-label="Ожидаемый результат">Отображается один товар, название и цена верны</td></tr><tr><td data-label="Шаг">4</td><td data-label="Действие">Нажать «Оформить заказ», указать адрес и оплату при получении</td><td data-label="Ожидаемый результат">Данные приняты, кнопка подтверждения доступна</td></tr><tr><td data-label="Шаг">5</td><td data-label="Действие">Нажать «Подтвердить заказ»</td><td data-label="Ожидаемый результат">Создан один заказ, показан его номер и статус «Принят»</td></tr></tbody></table></div><p><strong>Постусловие:</strong> удалить учебный заказ или пометить его как тестовый.</p></div></details>
    <details><summary><strong>Разбор структуры</strong><span>Зачем нужны поля</span></summary><div class="document-panel"><ul class="field-guide"><li><strong>Название</strong><span>Описывает проверку и ожидаемый итог без чтения шагов.</span></li><li><strong>Предусловия</strong><span>Фиксируют состояние системы до первого действия.</span></li><li><strong>Тестовые данные</strong><span>Позволяют повторить проверку в тех же условиях.</span></li><li><strong>Шаги</strong><span>Содержат по одному понятному действию в правильной последовательности.</span></li><li><strong>Ожидаемый результат</strong><span>Даёт критерий успешности для каждого шага.</span></li></ul></div></details>
  </article>`;
  if (example.slug === 'checklist') return `${sharedHead}<article class="document-example">
    <details><summary><strong>Пустой шаблон</strong><span>Что заполнять</span></summary><div class="document-panel"><button class="copy-document" type="button" data-copy-target="checklist-template">Скопировать шаблон</button><pre id="checklist-template">Раздел:\nПроверка:\nОжидаемый результат:\nПриоритет:\nСтатус:\nКомментарий:</pre></div></details>
    <details open><summary><strong>Заполненный пример</strong><span>Как выглядит документ</span></summary><div class="document-panel"><div class="document-table-wrap"><table class="doc-table doc-steps"><thead><tr><th>№</th><th>Проверка</th><th>Ожидаемый результат</th><th>Приоритет</th><th>Статус</th></tr></thead><tbody><tr><td data-label="№">1</td><td data-label="Проверка">Добавить доступный товар в пустую корзину</td><td data-label="Ожидание">Товар появился, количество равно 1</td><td data-label="Приоритет">Высокий</td><td data-label="Статус"><span class="doc-status passed">Пройдено</span></td></tr><tr><td data-label="№">2</td><td data-label="Проверка">Изменить количество товара с 1 на 2</td><td data-label="Ожидание">Количество и итоговая сумма пересчитаны</td><td data-label="Приоритет">Высокий</td><td data-label="Статус"><span class="doc-status passed">Пройдено</span></td></tr><tr><td data-label="№">3</td><td data-label="Проверка">Удалить единственный товар</td><td data-label="Ожидание">Корзина пуста, сумма равна 0</td><td data-label="Приоритет">Средний</td><td data-label="Статус"><span class="doc-status passed">Пройдено</span></td></tr><tr><td data-label="№">4</td><td data-label="Проверка">Дважды нажать подтверждение заказа при медленном ответе</td><td data-label="Ожидание">Создаётся только один заказ</td><td data-label="Приоритет">Высокий</td><td data-label="Статус"><span class="doc-status failed">Ошибка</span></td></tr><tr><td data-label="№">5</td><td data-label="Проверка">Оформить заказ без адреса доставки</td><td data-label="Ожидание">Показана подсказка, заказ не создан</td><td data-label="Приоритет">Высокий</td><td data-label="Статус"><span class="doc-status blocked">Не выполнено</span></td></tr></tbody></table></div></div></details>
    <details><summary><strong>Разбор структуры</strong><span>Чем отличается от тест-кейса</span></summary><div class="document-panel"><p>Чек-лист перечисляет <strong>что проверить</strong>, но обычно не расписывает каждый клик. Он удобен для знакомой функции и быстрой регрессии. Подробный тест-кейс нужен для сложного, критичного или редко выполняемого сценария.</p><ul class="field-guide"><li><strong>Проверка</strong><span>Короткая и однозначная формулировка одной идеи.</span></li><li><strong>Ожидаемый результат</strong><span>Критерий, по которому определяется статус.</span></li><li><strong>Статус</strong><span>Пройдено, ошибка, заблокировано или не выполнено.</span></li></ul></div></details>
  </article>`;
  return `${sharedHead}<article class="document-example">
    <details><summary><strong>Пустой шаблон</strong><span>Что заполнять</span></summary><div class="document-panel"><button class="copy-document" type="button" data-copy-target="bug-report-template">Скопировать шаблон</button><pre id="bug-report-template">Заголовок:\nОкружение:\nПредусловия:\nШаги воспроизведения:\nФактический результат:\nОжидаемый результат:\nСерьёзность:\nПриоритет:\nВложения:</pre></div></details>
    <details open><summary><strong>Заполненный пример</strong><span>Как выглядит документ</span></summary><div class="document-panel"><dl class="document-meta"><div><dt>ID</dt><dd>BUG-ORDER-014</dd></div><div><dt>Серьёзность</dt><dd>Высокая</dd></div><div><dt>Приоритет</dt><dd>Высокий</dd></div><div><dt>Заголовок</dt><dd>Двойное нажатие «Подтвердить заказ» создаёт два одинаковых заказа</dd></div><div><dt>Окружение</dt><dd>Test; сборка 2.4.0; Chrome 130; Windows 11</dd></div><div><dt>Предусловия</dt><dd>Пользователь авторизован; в корзине один доступный товар; заполнены данные доставки</dd></div></dl><h3>Шаги воспроизведения</h3><ol><li>Открыть корзину.</li><li>Перейти к оформлению заказа.</li><li>Дважды быстро нажать «Подтвердить заказ».</li><li>Открыть историю заказов.</li></ol><div class="result-pair"><section><span>Фактический результат</span><p>Созданы два заказа с одинаковым составом и разными номерами.</p></section><section><span>Ожидаемый результат</span><p>После первого нажатия кнопка блокируется и создаётся только один заказ.</p></section></div><p><strong>Вложения:</strong> видео воспроизведения и два идентификатора заказов без персональных данных.</p></div></details>
    <details><summary><strong>Разбор структуры</strong><span>Почему отчёт воспроизводим</span></summary><div class="document-panel"><ul class="field-guide"><li><strong>Заголовок</strong><span>Содержит действие, условие и наблюдаемую проблему.</span></li><li><strong>Окружение</strong><span>Показывает, где именно обнаружен дефект.</span></li><li><strong>Шаги</strong><span>Начинаются после предусловий и приводят к проблеме без лишних действий.</span></li><li><strong>Фактический результат</strong><span>Описывает наблюдаемое поведение без предположений о причине.</span></li><li><strong>Ожидаемый результат</strong><span>Фиксирует корректное поведение системы.</span></li></ul></div></details>
  </article>`;
}

function examplesHubBody() {
  return `<section class="examples-hero"><nav class="breadcrumbs" aria-label="Хлебные крошки"><a href="../index.html">Главная</a><span>/</span><span>Примеры документов</span></nav><span class="eyebrow">Учебная библиотека</span><h1>Тестовая документация<br>на одном сценарии</h1><p>Все примеры относятся к вымышленному интернет-магазину Demo Shop. Так проще увидеть не только форму каждого документа, но и последовательность: от идеи проверки до найденного дефекта.</p></section>${documentationSequence()}<section class="example-grid">${documentationExamples.map((example, index) => `<a class="example-card" href="${example.slug}.html"><span>${String(index + 1).padStart(2, '0')} · ${escapeHtml(example.kind)}</span><h2>${escapeHtml(example.title)}</h2><p>${escapeHtml(example.teaser)}</p><strong>Открыть пример →</strong></a>`).join('')}</section><aside class="privacy-note"><h2>Почему данные выглядят учебными</h2><p>Названия продукта, адреса, пользователи, номера задач и окружение вымышлены. Структура приближена к рабочей документации, но не раскрывает данные реальных проектов.</p></aside>`;
}

function routeHome() {
  const kindLabel = { lecture: 'Лекции', mixed: 'Лекции + практика', practice: 'Практика' };
  const outline = curriculum.stages.map((stage) => `<section class="module-block route-stage" id="${stage.id}">
    <header><span>${String(stage.number).padStart(2, '0')}</span><div><p>Этап ${stage.number}</p><h2>${escapeHtml(displayStageTitle(stage.title))}</h2></div><strong>${stage.hours} ч · ${stepCount(stage.topics.reduce((sum, topic) => sum + topic.items.length, 0))}</strong></header>
    <p class="stage-goal">${escapeHtml(stage.goal)} <strong>Результат:</strong> ${escapeHtml(stage.outcome)}</p>${stage.id === 'end-to-end' ? '<aside class="capstone"><h3>Итоговая работа</h3><p>Возьмите один знакомый веб-сценарий. Зафиксируйте требование и вопросы к нему, составьте проверки, выполните их в интерфейсе и при необходимости через API/БД, затем опишите один воспроизводимый дефект. Упражнения ниже взяты из разных исходных контекстов: используйте их как образцы отдельных действий, а итоговую цепочку соберите на одном выбранном сценарии.</p></aside>' : ''}
    <div class="chapter-list">${stage.topics.map((topic, topicIndex) => `<details id="${stage.id}-topic-${topicIndex + 1}"><summary><span>${escapeHtml(topic.title)} <small class="role-chip ${topic.kind}">${kindLabel[topic.kind]}</small></span><span class="chapter-toggle"><small>${topic.items.length}</small><span class="chapter-chevron" aria-hidden="true">▸</span></span></summary><ol>${topic.items.map((item) => `<li><a href="${item.url}"><span>${String(item.route.lessonOrder).padStart(3, '0')}</span><strong>${escapeHtml(item.title)}</strong><em>${item.alternativeTo ? 'Другой разбор' : escapeHtml(item.source.course === 'mqa-base' ? 'MQA Base' : 'Ручное тестирование')}</em></a></li>`).join('')}</ol></details>`).join('')}</div>
${stage.resource ? `    <aside class="capstone"><h3>${escapeHtml(stage.resource.title)}</h3><p>После лекций перейдите к интерактивным урокам и задачам по SQL.</p><a href="${escapeHtml(stage.resource.url)}">Открыть SQL Academy →</a></aside>` : ''}
  </section>`).join('');
  return `<section class="intro-course-card"><div><h1>${escapeHtml(introCourse.title)}</h1><p>${escapeHtml(introCourse.description)}</p></div><div class="intro-course-actions"><strong>${introCourse.totalMinutes / 60} часа</strong><a class="route-start" href="courses/${introCourse.slug}/">Открыть вводный курс →</a></div></section>
  <section class="home-intro route-intro" id="main-route"><div><span class="eyebrow">Основной курс QA · ${mainCourseHours} часов · ${stepCount(totalPages)}</span><h1>От знакомства с QA<br><span>до найденного дефекта</span></h1></div><div class="home-copy"><a class="route-start" href="${curriculum.records[0].url}">Перейти к основному курсу →</a><form class="search-hero" action="search.html" role="search"><label class="sr-only" for="home-search">Поиск по маршруту</label><input id="home-search" name="q" type="search" placeholder="Например, граничные значения" required><button>Найти</button></form></div></section>
  <nav class="route-jump" aria-label="Этапы маршрута">${curriculum.stages.map((stage) => `<a href="#${stage.id}">${escapeHtml(displayStageTitle(stage.title))}</a>`).join('')}</nav>
  <div class="outline route-outline">${outline}</div>
  <section id="archive" class="archive-section"><span class="eyebrow">Исходные материалы</span><h2>Архив исходных курсов</h2><p>Прежние структуры учебных материалов сохранены для ссылок и сверки; формы обратной связи и ревью исключены. Для обучения используйте единый маршрут выше.</p><div class="course-grid">${courses.map((course) => courseCard(course)).join('')}</div></section>`;
}

function salesLanding() {
  const program = curriculum.stages.map((stage) => {
    const count = stage.topics.reduce((sum, topic) => sum + topic.items.length, 0);
    return `<details class="program-stage"${stage.number === 1 ? ' open' : ''}><summary><span class="program-number">${String(stage.number).padStart(2, '0')}</span><span><strong>${escapeHtml(displayStageTitle(stage.title))}</strong><small>${escapeHtml(stage.goal)}</small></span><span class="program-count">${stage.hours} ч · ${stepCount(count)}</span><span class="program-plus" aria-hidden="true">+</span></summary><div class="program-body"><p><strong>После этапа:</strong> ${escapeHtml(stage.outcome)}</p><ul>${stage.topics.map((topic) => `<li>${escapeHtml(topic.title)}</li>`).join('')}</ul></div></details>`;
  }).join('');

  return `<section class="sales-hero">
    <div class="hero-copy"><span class="section-label">Курс ручного тестирования · с нуля</span><h1>Вкатитесь в IT <em>через тестирование</em></h1><p class="hero-lead">Последовательный маршрут от устройства IT-продукта и требований до тест-кейсов, API, SQL и самостоятельного разбора дефектов.</p><div class="hero-actions"><button type="button" class="button" data-interest>Узнать о старте курса</button><a class="text-link" href="#program">Посмотреть программу <span>↓</span></a></div><p class="hero-note">Запись откроется позже. Доступ к учебным материалам на этой странице не публикуется.</p></div>
    <div class="hero-visual" aria-label="Пример рабочего пространства тестировщика">
      <div class="visual-glow"></div><div class="browser-card"><div class="browser-bar"><i></i><i></i><i></i><span>checkout.example</span></div><div class="checkout-screen"><div class="screen-copy"><small>Оформление заказа</small><strong>Почти готово</strong><span></span><span></span><span class="short"></span></div><div class="screen-form"><span>Email</span><div>student@example.com</div><span>Промокод</span><div class="error-field">QA-START</div><button type="button" tabindex="-1">Оплатить</button></div></div></div>
      <div class="bug-card"><span>BUG-014</span><strong>Скидка не применяется</strong><small>Severity: Major · Priority: High</small></div><div class="check-card"><span>✓</span><p><strong>Ожидаемый результат</strong><br>Итоговая сумма пересчитана</p></div>
    </div>
  </section>

  <section class="trust-strip" aria-label="Ключевые особенности"><div><strong>${totalCourseHours} часа</strong><span>весь курс вместе с вводным блоком</span></div><div><strong>2 месяца</strong><span>при нагрузке около 10 часов в неделю</span></div><div><strong>До 3 месяцев</strong><span>при спокойном темпе около 7 часов в неделю</span></div><div><strong>Теория + практика</strong><span>знания сразу связываются с задачами</span></div></section>

  <section class="sales-section problem-section" id="results"><div class="section-heading"><span class="section-label">Не просто набор лекций</span><h2>Вы будете понимать, <em>что и зачем</em> проверяете</h2><p>Темы собраны в один маршрут по нарастающей сложности. Каждый этап опирается на предыдущий — без хаотичного переключения между инструментами.</p></div><div class="result-grid">
    <article><span>01</span><h3>Разобраться в продукте</h3><p>Понимать роли в IT-команде, путь запроса и место тестировщика в разработке.</p></article>
    <article><span>02</span><h3>Спроектировать проверки</h3><p>Анализировать требования, выбирать виды тестирования и применять техники тест-дизайна.</p></article>
    <article><span>03</span><h3>Описать результат</h3><p>Создавать чек-листы, тест-кейсы и воспроизводимые баг-репорты для команды.</p></article>
    <article><span>04</span><h3>Заглянуть глубже интерфейса</h3><p>Работать с HTTP, API, DevTools, Postman и SQL на уровне начинающего QA.</p></article>
  </div></section>

  <section class="sales-section program-section" id="program"><div class="section-heading split-heading"><div><span class="section-label">Программа</span><h2>От первого термина<br>до цельной проверки</h2></div><p>Программа объединяет вводную базу для новичка и основной QA-маршрут. Ниже — реальные этапы курса без маркетинговых модулей-заглушек.</p></div><div class="program-intro"><span>00</span><div><strong>${escapeHtml(introCourse.title)}</strong><small>${escapeHtml(introCourse.description)}</small></div><b>${introCourse.totalMinutes / 60} часа</b></div><div class="program-list">${program}</div></section>

  <section class="sales-section format-section" id="format"><div class="section-heading"><span class="section-label">Как устроено обучение</span><h2>Короткий цикл, который повторяется на каждом этапе</h2></div><div class="format-flow"><article><span>1</span><div><h3>Понять</h3><p>Спокойно разобрать термин, процесс или инструмент на понятном примере.</p></div></article><b>→</b><article><span>2</span><div><h3>Увидеть связь</h3><p>Понять, где знание используется в продукте и с какими рисками связано.</p></div></article><b>→</b><article><span>3</span><div><h3>Применить</h3><p>Закрепить материал проверкой, документом, запросом или разбором ситуации.</p></div></article></div><div class="workspace-panel"><div><span class="section-label">Внутри курса</span><h3>Один маршрут вместо десятков случайных источников</h3><p>Лекции, примеры и практические задания расположены в нужной очередности. Можно видеть текущий этап, возвращаться к теме и искать материал по названию или фразе.</p></div><div class="workspace-preview"><div class="workspace-top"><span>Ваш маршрут</span><b>37%</b></div><i><u></u></i><ol><li class="done"><span>✓</span> Требования</li><li class="current"><span>04</span> Тестовая документация</li><li><span>05</span> Тест-дизайн</li><li><span>06</span> Веб и API</li></ol></div></div></section>

  <section class="sales-section audience-section"><div class="audience-card fit"><span class="section-label">Курс подойдёт, если вы</span><h2>Хотите войти в QA осознанно</h2><ul><li>начинаете с нуля и хотите сначала понять устройство IT;</li><li>цените последовательную программу без скачков между темами;</li><li>готовы не только читать, но и разбирать примеры и задания;</li><li>хотите получить базу для первого собеседования на ручного тестировщика.</li></ul></div><div class="audience-card honest"><span class="section-label">Честно о формате</span><h2>Курс не обещает магии</h2><ul><li>результат потребует регулярного самостоятельного изучения;</li><li>одного просмотра материалов недостаточно без практики;</li><li>курс даёт систему знаний, но не гарантирует трудоустройство;</li><li>дата старта, стоимость и условия участия будут объявлены позже.</li></ul></div></section>

  <section class="sales-section faq-section" id="faq"><div class="section-heading"><span class="section-label">Частые вопросы</span><h2>Перед стартом</h2></div><div class="faq-list">
    <details><summary>Можно ли начать без опыта в IT?<span>+</span></summary><p>Да. Перед основным маршрутом есть короткий вводный курс: он объясняет, что такое программное обеспечение, из каких частей состоит цифровой продукт и что делает тестировщик.</p></details>
    <details><summary>Какие темы входят в программу?<span>+</span></summary><p>Требования, виды тестирования, тестовая документация, тест-дизайн, клиент-серверное взаимодействие, HTTP и API, DevTools, Postman, базы данных, SQL, сквозная практика и вопросы для собеседования.</p></details>
    <details><summary>Сколько длится обучение?<span>+</span></summary><p>Полная программа рассчитана примерно на ${totalCourseHours} часа. При нагрузке около 10 часов в неделю её можно пройти за 2 месяца; при спокойном темпе около 7 часов в неделю — максимум за 3 месяца.</p></details>
    <details><summary>Уже можно получить доступ к курсу?<span>+</span></summary><p>Пока нет. Эта страница знакомит с программой; доступы, формат участия и запись появятся после подготовки запуска.</p></details>
    <details><summary>Курс гарантирует трудоустройство?<span>+</span></summary><p>Нет. Он формирует системную базу ручного тестировщика и помогает подготовиться к техническим вопросам, но результат поиска работы зависит от практики, рынка и действий самого ученика.</p></details>
  </div></section>

  <section class="final-cta"><span class="section-label">Готовы начать с основ?</span><h2>Соберите знания о QA<br>в понятную систему</h2><p>Набор ещё не открыт. На следующем этапе здесь появятся дата старта, формат участия и запись.</p><button type="button" class="button button-light" data-interest>Узнать о старте курса</button></section>`;
}

write('index.html', shell({
  title: 'Курс QA',
  description: `${pageCount(totalPages)} учебных материалов по ручному тестированию и MQA Base.`,
  body: routeHome(),
}));

write('qa-course/index.html', landingShell({ body: salesLanding() }));

write('examples/index.html', shell({
  title: 'Примеры тестовой документации',
  description: 'Учебные примеры тест-кейса, чек-листа и баг-репорта на одном вымышленном сценарии.',
  depth: 1,
  body: examplesHubBody(),
}));
for (const example of documentationExamples) {
  write(`examples/${example.slug}.html`, shell({
    title: example.title,
    description: example.teaser,
    depth: 1,
    body: examplePageBody(example),
  }));
}

for (const course of courses) {
  const outline = course.modules.map((module) => `<section class="module-block">
    <header><span>${String(module.position).padStart(2, '0')}</span><div><p>Модуль</p><h2>${escapeHtml(module.name)}</h2></div><strong>${stepCount(module.chapters.reduce((sum, chapter) => sum + chapter.pages.length, 0))}</strong></header>
    <div class="chapter-list">${module.chapters.map((chapter) => `<details><summary><span>${escapeHtml(chapter.name)}</span><span class="chapter-toggle"><small>${chapter.pages.length}</small><span class="chapter-chevron" aria-hidden="true">▸</span></span></summary><ol>${chapter.pages.map((page) => `<li><a href="${page.file}"><span>${String(page.number).padStart(3, '0')}</span><strong>${escapeHtml(page.safeTitle)}</strong><em>${pageKind(page.taskType)}</em></a></li>`).join('')}</ol></details>`).join('')}</div>
  </section>`).join('');

  write(`courses/${course.slug}/index.html`, shell({
    title: course.title,
    description: course.description,
    depth: 2,
    current: course.slug,
    body: `<div class="course-head ${course.accent}"><nav class="breadcrumbs" aria-label="Хлебные крошки"><a href="../../index.html">Главная</a><span>/</span><span>${escapeHtml(course.title)}</span></nav>
      <span class="eyebrow">Архив исходного курса · ${moduleCount(course.modules.length)} · ${pageCount(course.pages.length)}</span><h1>${escapeHtml(course.title)}</h1><p>${escapeHtml(course.description)}</p><p><a href="../../index.html">Перейти к единому учебному маршруту →</a></p>
      <div class="course-meta">${course.duration ? `<span>Срок: ${escapeHtml(course.duration)}</span>` : ''}${course.workload ? `<span>Нагрузка: ${escapeHtml(course.workload)}</span>` : ''}</div>
    </div><div class="outline">${outline}</div>`,
  }));

  course.pages.forEach((page, index) => {
    const previous = course.pages[index - 1];
    const next = course.pages[index + 1];
    const chapterPages = course.modules.flatMap((module) => module.chapters).find((chapter) => chapter.id === page.chapterId)?.pages || [];
    const chapterPos = chapterPages.findIndex((item) => item.number === page.number) + 1;
    const currentUrl = `courses/${course.slug}/${page.file}`;
    const routePosition = routeByUrl.get(currentUrl);
    const followsRoute = Boolean(routePosition);
    const routeRecord = routePosition?.record;
    const routePrevious = routePosition ? curriculum.records[routePosition.index - 1] : null;
    const routeNext = routePosition ? curriculum.records[routePosition.index + 1] : null;
    const nextResource = routeRecord && routeNext?.route.stage !== routeRecord.route.stage
      ? curriculum.stages.find((stage) => stage.id === routeRecord.route.stage)?.resource
      : undefined;
    const alternativeBase = routeRecord?.alternativeTo ? routeBySourceKey.get(routeRecord.alternativeTo) : null;
    const documentationExample = documentationExampleByLesson.get(currentUrl);
    const usesUnifiedPracticeNumber = followsRoute && ['Основная практика документов', 'Дополнительные задания — по желанию'].includes(routeRecord.route.topic);
    const lessonHtml = usesUnifiedPracticeNumber
      ? page.safeHtml.replace(/^\s*<h1\b[^>]*>[\s\S]*?<\/h1>\s*/i, '')
      : page.safeHtml;
    const routePager = `<nav class="pager" aria-label="Навигация между шагами">${routePrevious ? `<a class="prev" href="../../${routePrevious.url}"><small>Назад · единый маршрут</small><span>← ${escapeHtml(routePrevious.title)}</span></a>` : '<span></span>'}${routeNext ? `<a class="next" href="../../${routeNext.url}"><small>Дальше · единый маршрут</small><span>${escapeHtml(routeNext.title)} →</span></a>` : '<a class="next" href="../../index.html"><small>Маршрут пройден</small><span>К этапам →</span></a>'}</nav>`;
    write(`courses/${course.slug}/${page.file}`, shell({
      title: followsRoute ? routeRecord.title : page.safeTitle,
      description: plainText(lessonHtml).slice(0, 155),
      depth: 2,
      current: course.slug,
      body: `<div class="reader-layout"><aside class="reader-rail"><a href="${followsRoute ? '../../index.html' : 'index.html'}">← ${followsRoute ? 'Единый маршрут' : 'Структура курса'}</a><div class="rail-index"><span>${String(followsRoute ? routePosition.index + 1 : page.number).padStart(3, '0')}</span><small>из ${followsRoute ? totalPages : course.pages.length}</small></div><p>${escapeHtml(followsRoute ? routeRecord.route.stageTitle : page.chapterName)}</p><div class="rail-progress" aria-label="Шаг ${followsRoute ? routePosition.index + 1 : chapterPos} из ${followsRoute ? totalPages : chapterPages.length}"><i style="width:${Math.round((followsRoute ? routePosition.index + 1 : chapterPos) / (followsRoute ? totalPages : chapterPages.length) * 100)}%"></i></div><small>${followsRoute ? `${routeRecord.route.topic} · ${pageKind(page.taskType)}` : `${chapterPos} / ${chapterPages.length} в теме`}</small></aside>
        <article class="lesson"><nav class="breadcrumbs" aria-label="Хлебные крошки"><a href="../../index.html">${followsRoute ? 'Единый маршрут' : 'Главная'}</a><span>/</span>${followsRoute ? `<a href="../../index.html#${routeRecord.route.stage}">${escapeHtml(routeRecord.route.stageTitle)}</a><span>/</span><span>${escapeHtml(routeRecord.route.topic)}</span>` : `<a href="index.html">${escapeHtml(course.title)}</a><span>/</span><span>${escapeHtml(page.moduleName)}</span><span>/</span><span>${escapeHtml(page.chapterName)}</span>`}</nav>
          <header class="lesson-head"><span class="type-chip">${pageKind(page.taskType)}</span><h1>${escapeHtml(followsRoute ? routeRecord.title : page.safeTitle)}</h1><p>${escapeHtml(page.moduleName)} · ${escapeHtml(page.chapterName)}</p>${alternativeBase ? `<p class="alternative-note">Другой разбор темы. <a href="../../${alternativeBase.url}">Основное объяснение: ${escapeHtml(alternativeBase.title)} →</a></p>` : ''}</header>${documentationExample ? `\n          ${lessonExampleCallout(documentationExample)}` : ''}
          <div class="lesson-content ${course.slug === 'mqa-base' && page.number === 84 ? 'numbered-attributes' : ''}">${lessonHtml || '<p>Текст для этого шага отсутствует в выгрузке.</p>'}</div>
${nextResource ? `          <p class="lesson-info"><a href="${escapeHtml(nextResource.url)}">${escapeHtml(nextResource.title)} →</a></p>` : ''}
          ${followsRoute ? routePager : `<nav class="pager" aria-label="Навигация между шагами">${previous ? `<a class="prev" href="${previous.file}"><small>Назад</small><span>← ${escapeHtml(previous.safeTitle)}</span></a>` : '<span></span>'}${next ? `<a class="next" href="${next.file}"><small>Дальше</small><span>${escapeHtml(next.safeTitle)} →</span></a>` : `<a class="next" href="index.html"><small>Готово</small><span>К структуре курса →</span></a>`}</nav>`}
          <p class="source-note">Источник: <a href="index.html">${escapeHtml(course.title)}</a> · ${escapeHtml(page.moduleName)} / ${escapeHtml(page.chapterName)} · исходный шаг ${page.number}.</p>
        </article></div>`,
    }));
  });
}

{
  const readyLessons = activeIntroBlocks.flatMap((block, blockIndex) => block.lessons.map((lesson) => ({ ...lesson, block, blockIndex })));
  const introOutline = activeIntroBlocks.map((block, blockIndex) => {
    const lessons = block.lessons.length ? `<ol>${block.lessons.map((lesson, lessonIndex) => `<li><a href="lesson-${String(readyLessons.findIndex((item) => item.slug === lesson.slug) + 1).padStart(2, '0')}.html"><span>${String(lessonIndex + 1).padStart(2, '0')}</span><strong>${escapeHtml(lesson.title)}</strong><em>${lesson.minutes} минут</em></a></li>`).join('')}</ol>` : '<p class="planned-block">Материалы будут добавлены после согласования первого блока.</p>';
    return `<section class="module-block intro-block"><header><span>${String(blockIndex + 1).padStart(2, '0')}</span><div><p>Блок ${blockIndex + 1}</p><h2>${escapeHtml(block.title)}</h2></div><strong>${block.minutes / 60} часа</strong></header><div class="chapter-list">${lessons}</div></section>`;
  }).join('');

  write(`courses/${introCourse.slug}/index.html`, shell({
    title: introCourse.title,
    description: introCourse.description,
    depth: 2,
    body: `<div class="course-head intro-head"><nav class="breadcrumbs" aria-label="Хлебные крошки"><a href="../../index.html">Главная</a><span>/</span><span>${escapeHtml(introCourse.title)}</span></nav><h1>${escapeHtml(introCourse.title)}</h1><p>${escapeHtml(introCourse.description)}</p></div><div class="outline intro-outline">${introOutline}</div>`,
  }));

  readyLessons.forEach((lesson, index) => {
    const previous = readyLessons[index - 1];
    const next = readyLessons[index + 1];
    const fileFor = (position) => `lesson-${String(position + 1).padStart(2, '0')}.html`;
    write(`courses/${introCourse.slug}/${fileFor(index)}`, shell({
      title: lesson.title,
      description: plainText(lesson.html).slice(0, 155),
      depth: 2,
      body: `<div class="reader-layout"><aside class="reader-rail"><a href="index.html">← Содержание курса</a><div class="rail-index"><span>${String(index + 1).padStart(2, '0')}</span><small>из ${readyLessons.length}</small></div><p>${escapeHtml(lesson.block.title)}</p><div class="rail-progress" aria-label="Лекция ${index + 1} из ${readyLessons.length}"><i style="width:${Math.round((index + 1) / readyLessons.length * 100)}%"></i></div><small>${lesson.minutes} минут · Лекция</small></aside><article class="lesson"><nav class="breadcrumbs" aria-label="Хлебные крошки"><a href="../../index.html">Главная</a><span>/</span><a href="index.html">${escapeHtml(introCourse.title)}</a><span>/</span><span>${escapeHtml(lesson.block.title)}</span></nav><header class="lesson-head"><h1>${escapeHtml(lesson.title)}</h1><p>Блок ${lesson.blockIndex + 1} · ${escapeHtml(lesson.block.title)}</p></header><div class="lesson-content">${lesson.html}</div><nav class="pager" aria-label="Навигация между лекциями">${previous ? `<a class="prev" href="${fileFor(index - 1)}"><small>Назад</small><span>← ${escapeHtml(previous.title)}</span></a>` : '<span></span>'}${next ? `<a class="next" href="${fileFor(index + 1)}"><small>Дальше</small><span>${escapeHtml(next.title)} →</span></a>` : '<a class="next" href="index.html"><small>Курс завершён</small><span>К содержанию курса →</span></a>'}</nav></article></div>`,
    }));
  });
}

const searchIndex = courses.flatMap((course) => course.pages.flatMap((page) => {
  const url = `courses/${course.slug}/${page.file}`;
  const place = routeByUrl.get(url)?.record;
  if (!place) return [];
  return [{
    course: 'Единый маршрут',
    courseSlug: course.slug,
    module: displayStageTitle(place.route.stageTitle),
    chapter: place.route.topic,
    stageId: place.route.stage,
    topicId: `${place.route.stage}-topic-${place.route.topicOrder}`,
    stageNumber: place.route.stageOrder,
    title: place.title,
    type: pageKind(page.taskType),
    url,
    text: plainText(page.safeHtml).slice(0, 12000),
  }];
}));
{
  searchIndex.sort((a, b) => routeByUrl.get(a.url).index - routeByUrl.get(b.url).index);
  const introSearchLessons = activeIntroBlocks.flatMap((block, blockIndex) => block.lessons.map((lesson) => ({ ...lesson, block, blockIndex })));
  const introSearch = introSearchLessons.map((lesson, lessonIndex) => ({
    course: introCourse.title,
    courseSlug: introCourse.slug,
    module: `Блок ${lesson.blockIndex + 1}. ${lesson.block.title}`,
    chapter: lesson.block.title,
    title: lesson.title,
    type: 'Вводная лекция',
    url: `courses/${introCourse.slug}/lesson-${String(lessonIndex + 1).padStart(2, '0')}.html`,
    text: plainText(lesson.html).slice(0, 12000),
  }));
  searchIndex.unshift(...introSearch);
}
write('assets/search-index.json', JSON.stringify(searchIndex));
if (isUnified) write('assets/route-map.json', JSON.stringify(curriculum.records, null, 2) + '\n');

write('search.html', shell({
  title: 'Поиск',
  description: 'Полнотекстовый поиск по единому маршруту тестирования.',
  body: `<section class="search-page"><span class="eyebrow">Поиск по ${searchIndex.length} материалам</span><h1>Что вы хотите найти?</h1><form id="search-form" class="search-large" role="search"><label class="sr-only" for="search-input">Поиск</label><input id="search-input" name="q" type="search" placeholder="Введите термин или фразу" autofocus><button>Найти</button></form><p id="search-status" class="search-status" aria-live="polite">Введите не меньше двух символов.</p><div id="search-results" class="search-results"></div></section>`,
}));

write('about.html', shell({
  title: 'О курсе',
  description: 'Как устроен курс QA.',
  body: `<article class="about"><span class="eyebrow">Курс QA</span><h1>Спокойное чтение,<br>без действий на платформе</h1><p>На сайте доступны вводный курс, основной QA-маршрут и архив исходных учебных материалов.</p><h2>Что сохранено</h2><ul><li>заголовки, текст, списки, таблицы и безопасные внешние ссылки;</li><li>вводный курс, основной маршрут «этап → тема → шаг» и архивная структура учебных материалов;</li><li>текстовые описания изображений без загрузки самих файлов.</li></ul><h2>Чего здесь нет</h2><p>Логинов, паролей, cookies, токенов, профилей учеников, комментариев, прогресса, ответов и решений. Формы обратной связи и шаги ревью исключены; ответы не отправляются.</p></article>`,
}));

write('404.html', fs.readFileSync(path.join(outDir, 'index.html'), 'utf8'));
write('.nojekyll', '');
write('assets/site.css', fs.readFileSync(path.join(root, 'site-src', 'site.css'), 'utf8'));
if (isUnified) write('assets/route.css', fs.readFileSync(path.join(root, 'site-src', 'route.css'), 'utf8'));
write('assets/site.js', fs.readFileSync(path.join(root, 'site-src', 'site.js'), 'utf8'));
write('assets/landing.css', fs.readFileSync(path.join(root, 'site-src', 'landing.css'), 'utf8'));
write('assets/landing.js', fs.readFileSync(path.join(root, 'site-src', 'landing.js'), 'utf8'));
const staticAssetsDir = path.join(root, 'site-src', 'assets');
if (fs.existsSync(staticAssetsDir)) fs.cpSync(staticAssetsDir, path.join(outDir, 'assets'), { recursive: true });

console.log(JSON.stringify({ environment: siteEnvironment, courses: courses.length, chapters: totalChapters, pages: totalPages, searchRecords: searchIndex.length, output: outDir }));
