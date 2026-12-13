// Запускаем собранный интерфейс в DOM. Для геометрии и скорости нужен отдельный тест на телефоне.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import { JSDOM, VirtualConsole } from 'jsdom'
import { storageKey } from '../src/domain/storage.ts'

function mount(t, { hash = '', saved, blocked = false } = {}) {
  const folder = process.env.OFFLINE === '1' ? 'offline' : 'dist'
  const documentText = readFileSync(folder + '/index.html', 'utf8')
  const errors = []
  const console = new VirtualConsole()
  console.on('jsdomError', (error) => errors.push(error.message))
  console.on('error', (...args) => errors.push(String(args[0])))
  const dom = new JSDOM(documentText, {
    url: 'https://qadam.test/' + hash,
    runScripts: 'outside-only',
    virtualConsole: console,
  })
  const { window } = dom
  const { document } = window
  window.scrollTo = () => {}
  window.HTMLElement.prototype.scrollIntoView = () => {}
  if (saved) window.localStorage.setItem(storageKey, saved)
  if (blocked)
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new Error('blocked')
      },
    })
  const script = document.querySelector('script[type=module]')
  const code = script.src
    ? readFileSync(folder + script.getAttribute('src'), 'utf8')
    : script.textContent
  window.eval(code)
  t.after(async () => {
    await sleep(15)
    dom.window.close()
    assert.deepEqual(errors, [])
  })
  const pick = (selector) => document.querySelector(selector)
  const all = (selector) => [...document.querySelectorAll(selector)]
  const click = async (selector) => {
    const button = pick(selector)
    assert.ok(button, 'Не найден элемент ' + selector)
    button.click()
    await sleep(24)
  }
  const ready = async () => {
    for (let i = 0; i < 100 && !pick('main h1'); i++) await sleep(10)
    assert.ok(pick('main h1'))
    await sleep(25)
  }
  async function input(selector, value) {
    const target = pick(selector)
    assert.ok(target, selector)
    const proto =
      target instanceof window.HTMLInputElement
        ? window.HTMLInputElement.prototype
        : window.HTMLSelectElement.prototype
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(target, value)
    target.dispatchEvent(
      new window.Event(target.tagName === 'INPUT' ? 'input' : 'change', { bubbles: true }),
    )
    await sleep(25)
  }
  return { pick, all, click, window, ready, input }
}

test('Главная, RU → KK, ограничение выбора, сохранение черновика и продолжение', async (t) => {
  const app = mount(t)
  await app.ready()
  assert.equal(app.all('.sample').length, 6)
  await app.click('.hero-actions button')
  assert.ok(app.pick('.wizard-actions button').disabled)
  await app.click('.option.design')
  await app.click('.option.media')
  await app.click('.option.tech')
  assert.ok(app.pick('.option.eco').disabled)
  await app.click('.option.media')
  await app.click('.option.tech')
  await app.click('.wizard-actions button')
  await app.click('button[lang="kk"]')
  assert.equal(app.pick('html').lang, 'kk')
  assert.match(app.pick('h1').textContent, /жақсы/)
  await app.click('.unsure')
  const saved = app.window.localStorage.getItem(storageKey)
  const restored = mount(t, { saved })
  await restored.ready()
  assert.equal(restored.pick('html').lang, 'kk')
  await restored.click('.hero-actions button')
  assert.ok(restored.pick('.time'))
  await restored.click('.time button:first-child')
  await restored.click('.wizard-actions button')
  assert.match(restored.pick('article').textContent, /Қысқа нұсқа/)
  assert.equal(restored.all('.results article').length, 3)
  await restored.click('article .trial-bottom a')
  assert.match(restored.pick('.brief-main').textContent, /Жайық/)
  assert.equal(restored.all('.brief-main ol li').length, 2)
  await restored.click('.brief-nav a:last-child')
  assert.ok(restored.pick('.results'))
})

test('Объяснение подбора, сохранение профиля, смена времени, удаление', async (t) => {
  const a = mount(t)
  await a.ready()
  await a.click('.hero-actions button')
  await a.click('.option.tech')
  await a.click('.wizard-actions button')
  await a.click('.skills button:first-child')
  await a.click('.wizard-actions button')
  await a.click('.time button:nth-child(2)')
  await a.click('.wizard-actions button')
  assert.match(a.pick('.result-card').textContent, /решать задачи/i)
  await a.click('article .trial-bottom a')
  assert.equal(a.all('.brief-main ol li').length, 3)
  assert.match(a.pick('.brief-main').textContent, /книги нет/)
  const saved = a.window.localStorage.getItem(storageKey)
  const b = mount(t, { hash: '#/results', saved })
  await b.ready()
  assert.match(b.pick('.result-card').textContent, /библиотеки/)
  await b.click('.results button')
  await b.click('.wizard-actions button')
  await b.click('.wizard-actions button')
  await b.click('.time button:first-child')
  await b.click('.wizard-actions button')
  assert.match(b.pick('.result-card').textContent, /Короткая версия/)
  await b.click('.profile-button')
  await b.click('dialog .text-button')
  await b.click('dialog .bg-red-700')
  assert.equal(b.window.localStorage.getItem(storageKey), null)
  assert.ok(b.pick('.hero'))
})

test('Без localStorage работают просмотр примеров и подбор без регистрации', async (t) => {
  const a = mount(t, { blocked: true })
  await a.ready()
  assert.ok(a.pick('[role=alert]'))
  await a.click('.sample.design')
  assert.ok(a.pick('dialog .test-label'))
  await a.click('dialog .icon-button')
  await a.click('.hero-actions button')
  await a.click('.option.eco')
  await a.click('.wizard-actions button')
  await a.click('.unsure')
  await a.click('.wizard-actions button')
  await a.click('.time button:first-child')
  await a.click('.wizard-actions button')
  assert.match(a.pick('.result-card').textContent, /Эколог/)
})

test('Меню, ссылки на разделы, маркировка демо и локальные ресурсы', async (t) => {
  const a = mount(t, { hash: '#/results', saved: '{' })
  await a.ready()
  assert.ok(a.pick('.interests'))
  await a.click('.menu-button')
  assert.equal(a.pick('.menu-button').getAttribute('aria-expanded'), 'true')
  await a.click('nav a[href="#/catalog"]')
  assert.ok(a.pick('.filter-panel'))
  await a.click('nav a[href="#/"]')
  assert.ok(a.pick('#tasks'))
  assert.equal(a.pick('.menu-button').getAttribute('aria-expanded'), 'false')
  await a.click('.demo')
  assert.match(a.pick('dialog').textContent, /не поступали от организаций/)
  await a.click('dialog .icon-button')
  for (const element of a.all('img, script[src], link')) {
    const path = element.getAttribute('src') ?? element.getAttribute('href')
    assert.ok(path.startsWith('data:') || path.startsWith('/assets/'))
    if (process.env.OFFLINE === '1') assert.ok(path.startsWith('data:'))
  }
  assert.equal(a.all('input, textarea, iframe, form').length, 0)
})

test('Каталог без анкеты — поиск, фильтры, пустая выдача, сброс, избранное и восстановление', async (t) => {
  const a = mount(t, { hash: '#/catalog' })
  await a.ready()
  assert.equal(a.all('.trial').length, 12)
  assert.equal(a.all('.score-badge').length, 0)
  await a.input('input[type=search]', 'кодА')
  assert.equal(a.pick('.trial').dataset.id, 'library-bot')
  await a.input('select[aria-label="Направление"]', 'eco')
  assert.ok(a.pick('.empty-results'))
  await a.click('.empty-results button')
  assert.equal(a.all('.trial').length, 12)
  await a.input('select[aria-label="Сложность"]', 'advanced')
  await a.input('select[aria-label="Время"]', '15')
  assert.ok(a.pick('.empty-results'))
  await a.click('.found-row button')
  await a.input('select[aria-label="Сортировка"]', 'time')
  assert.match(a.pick('.trial-meta').textContent, /15/)
  await a.click('.trial[data-id="library-bot"] .bookmark-button')
  const saved = a.window.localStorage.getItem(storageKey)
  assert.deepEqual(JSON.parse(saved).favorites, ['library-bot'])
  assert.doesNotMatch(saved, /кодА/)
  const b = mount(t, { hash: '#/catalog', saved })
  await b.ready()
  await b.click('.saved-filter')
  assert.equal(b.all('.trial').length, 1)
  await b.click('.trial-bottom a')
  assert.equal(b.window.location.hash, '#/tasks/library-bot')
  await b.click('.bookmark-button')
  await b.click('.brief-nav a')
  assert.match(b.pick('.empty-results').textContent, /избранных/)
})

test('Прямое открытие и обновление, смена языка, начало и самопроверка без передачи работы', async (t) => {
  const a = mount(t, { hash: '#/tasks/rain-tank' })
  await a.ready()
  assert.match(a.pick('h1').textContent, /бак/)
  await a.click('.version-select a:last-child')
  assert.equal(a.all('.brief-main ol li').length, 2)
  await a.click('.brief-tools a.primary')
  assert.equal(a.window.location.hash, '#/tasks/rain-tank/short/start')
  const b = mount(t, { hash: a.window.location.hash })
  await b.ready()
  assert.equal(b.all('input[type=checkbox]').length, 2)
  await b.click('input[type=checkbox]')
  await b.click('button[lang="kk"]')
  assert.match(b.pick('h1').textContent, /Жаңбыр/)
  assert.match(b.pick('.self-status').textContent, /1 \/ 2/)
  assert.deepEqual(Object.keys(JSON.parse(b.window.localStorage.getItem(storageKey))).sort(), [
    'draft',
    'favorites',
    'language',
    'profile',
  ])
  const c = mount(t, { hash: '#/tasks/fake' })
  await c.ready()
  assert.match(c.pick('h1').textContent, /недоступно/)
})

test('Выбор сложности, 100 баллов и пересчёт на том же устройстве', async (t) => {
  const a = mount(t, { hash: '#/onboarding/interests' })
  await a.ready()
  await a.click('.option.tech')
  await a.click('.wizard-actions button')
  await a.click('.skills .option:first-child')
  await a.click('.skills .option:nth-child(3)')
  await a.click('.level-choice button:nth-child(3)')
  await a.click('.wizard-actions button')
  await a.click('.time button:nth-child(2)')
  await a.click('.wizard-actions button')
  assert.equal(a.all('.results .trial').length, 3)
  assert.equal(a.pick('.results .score-badge b').textContent, '100')
  await a.click('.library-heading button')
  await a.click('.wizard-actions button')
  await a.click('.level-choice button:nth-child(2)')
  await a.click('.wizard-actions button')
  await a.click('.wizard-actions button')
  assert.equal(a.pick('.trial[data-id="library-bot"] .score-badge b').textContent, '90')
  await a.click('.results-end a')
  assert.equal(a.pick('.trial').dataset.id, 'library-bot')
  assert.equal(a.pick('.trial-bottom .score-badge b').textContent, '90')
})

test('Все 12 адресов открываются без профиля, заголовки и инструкции переводятся на казахский', async (t) => {
  const a = mount(t, { hash: '#/catalog' })
  await a.ready()
  const links = a.all('.trial-bottom a').map((a) => a.hash)
  assert.equal(new Set(links).size, 12)
  for (const link of links) {
    a.window.location.hash = link
    await sleep(30)
    assert.ok(a.pick('.brief-main'), link)
    const title = a.pick('h1').textContent
    const plan = a.pick('.brief-main ol').textContent
    await a.click('button[lang="kk"]')
    assert.notEqual(a.pick('h1').textContent, title)
    assert.notEqual(a.pick('.brief-main ol').textContent, plan)
    assert.match(a.pick('.brief-main').textContent, /педагог/)
    assert.ok(a.pick('.brief-tools a.primary').hash.endsWith('/start'))
    await a.click('button[lang="ru"]')
  }
})
