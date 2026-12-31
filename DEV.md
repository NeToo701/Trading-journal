# Для розробки: як усе влаштовано

Цей файл написано, щоб будь-хто (людина або ШІ в новому чаті) міг продовжити роботу без попереднього контексту.

## Ідея

Інтерфейс журналу взято з сайту «Розбір ринку» (`static/journal/*`) **без змін логіки**. На сайті він говорить із сервером запитами
`JR.api.get("/journals/1/entries")`. Тут ці самі запити обробляє «локальний сервер» у браузері (`lib/jl-api.js`) над IndexedDB.
Тому інтерфейс (`js/jr-*.js`) майже збігається з сайтом, а правки сайту легко переносяться.

Відмінності від файлів сайту:
- `js/jr-core.js`: `JR.api = JL.api` замість `fetch`.
- `js/jr-entries.js`, `js/jr-review.js`: файли беруться з `m.url` (blob-адреса), а не `/api/journal/media/<id>`.
- `js/journal.js`: без входу/сайтової навігації, експорт CSV будується в браузері, підказка про резервну копію, оновлення екрана після змін із хмари.
- `js/jr-account.js` (новий): вікно «Акаунт і дані» (вхід, реєстрація, копії).
- `js/jr-calendar.js` + `lib/jl-news.js` (нові): вкладка «Календар новин», порт `static/calendar.js` і `app/news/*` сайту (див. нижче).
- `index.html`, `manifest.webmanifest`, `sw.js`: власні, шляхи відносні (працює в підпапці GitHub Pages).

## Модулі `lib/` (порядок підключення в `index.html` важливий)

| Файл | Що робить | Відповідник на сайті (Python) |
|---|---|---|
| `jl-util.js` | `ApiError`, `pyRound` (округлення як у Python), `pySum` (сума як у Python 3.12+), `pyFloat` (`float()` як у Python), дати, ISO-тиждень, CSV читання/запис, CRC32, читання/запис ZIP, `sniff` (тип файла за вмістом), `safeFilename` | частини `journal.py`, `journal_stats.py` |
| `jl-schema.js` | ринки, типи полів, ліміти, `defaultFields`, `cleanFields`, `cleanEntry` | `journal.py` |
| `jl-stats.js` | `JL.stats.compute(entries, group, from, to)` | `journal_stats.py` |
| `jl-import.js` | розпізнавання колонок, CSV, Notion ZIP, `Converter` | `journal_import.py` |
| `jl-db.js` | IndexedDB `journal-app-v1`: `tx(stores, mode, fn)`, `nextId`, `meta` | `journal.py` (SQLite) |
| `jl-api.js` | маршрутизатор, ті самі маршрути, що `journal_api.py` | `journal_api.py`, `JournalStore` |
| `jl-backtest.js` | бектести: `JL.bt` (`cleanCol`, `cleanTrade`, `order`, `compute`), чисті функції без бази | немає |
| `jl-calc.js` | калькулятори: `JL.calc` (`cleanAsset`, `cleanPrefs`, `mergeAssets`, `sizeLots`), чисті функції без бази | немає |
| `jl-calc-tools.js` | 18 калькуляторів (усі, крім лотів) як описи: `JL.calcTools` (`TOOLS`, `GROUPS`, `byId`, `liqPrice`, `maxLevForStop`, `gridLevels`, `simulate`, `rng`), чисті функції без DOM | немає |
| `jl-backup.js` | резервна копія ZIP: `backupCreate`, `backupRestore` | немає |
| `jl-sync.js` | черга, синхронізація, злиття | немає |
| `jl-firebase.js` | Firebase Auth + Firestore (`JL.cloud`) | немає |

### Числа як у Python
Логіка статистики й перевірок порівнюється з Python-кодом сайту побіжно. Тому в JS є `pyRound` (банківське округлення), `pySum`,
`pyFloat`. Не заміняй їх на `Math.round`/`reduce`/`Number()`: це дасть розбіжності в останніх знаках, які тест `parity.test.js` одразу покаже.

## Модель даних (IndexedDB `journal-app-v1`, версія 2)

- `journals` (ключ `id`): `{id, name, market, currency, fields[], created_at, _u}`
- `entries` (ключ `id`, індекс `journal_id`): `{id, journal_id, data{}, opened, created_at, updated_at, _u}`
- `reviews` (ключ `key` = `"<jid>|<РРРР-ММ>"`): `{key, journal_id, month, data{}, updated_at, _u}`
- `media` (ключ `id`, індекс `entry_id`): `{id, entry_id, journal_id, field, name, mime, size, created_at, _u}`
- `blobs` (ключ = `media.id`): сам файл (Blob)
- `bt_cols` (ключ `id`): колекція бектесту `{id, name, note, risk_pct|null, created_at, _u}`
- `calc` (ключ `key` рядком): активи й налаштування калькуляторів. `asset|СИМВОЛ` це змінений вбудований (EURUSD, GBPUSD, XAUUSD, вбудовані лежать у `JL.calc.DEFAULT_ASSETS`) або власний актив `{symbol, name, kind, contract_size, pip_size, quote_ccy, digits, min_lot, lot_step, max_lot, commission, hidden}`; `prefs` це депозит, ризик, плече, валюта рахунку, вибраний актив і курси `{acc_ccy, deposit, risk_mode, risk_pct, risk_money, leverage, symbol, rates}`. Скидання вбудованого активу видаляє запис. Версія бази 3.
- `bt_trades` (ключ `id`, індекс `col_id`): угода бектесту `{id, col_id, date|"", symbol, direction, setup, r, note, created_at, _u}`; `r` це результат у R
- Скріншоти угоди бектесту лежать у спільному сховищі `media`: `entry_id` = id угоди, `journal_id: null`, `bt: 1`, `field: "shots"`; лише зображення, спільна квота. Маршрути `GET|POST /backtest-trades/:id/media`, видалення через `DELETE /media/:id`. Видалення угоди чи колекції (API і `removeLocal` у синхронізації) каскадом прибирає їхні скріншоти.
- `outbox` (ключ `"<kind>/<id>"`): `{key, kind, id, op: "put"|"del", ts}`: що ще не відправлено в хмару
- `meta`: `cloudUid`, `cursor`, `lastSync`, `lastBackup`

`_u` це мілісекунди зміни за годинником пристрою: за ним працює правило «пізніше перемагає». Ідентифікатори числові й зростають:
`max(last+1, Date.now()*1000 + rand(1000))` (безпечні для JS-чисел).

Будь-яка зміна даних проходить через `lib/jl-api.js` і ставить `_u` та позначку в `outbox` (`t.mark(kind, id, op)`). Нову функцію, яка пише в базу,
робити так само, інакше зміна не потрапить у хмару. Усередині транзакції IndexedDB можна чекати лише на виклики `t.*` (не на `fetch`, `DecompressionStream` тощо).

## Синхронізація (`lib/jl-sync.js`)

Хмара підключається через об'єкт `JL.cloud` (`user()`, `onUser(fn)`, `adapter()`), `adapter()` дає `{push(docs), pull(cursor, limit)}`.
Формат документа: `{kind, rid, deleted, u, data: JSON-рядок|null, blob: base64|null}`, `kind` один із `journals|entries|reviews|media|bt_cols|bt_trades`.

`run()`: 1) `pull`: сторінками за курсором, кожен документ іде в `applyRemote` за правилами пізніше-перемагає (також для видалень: «надгробки»);
2) `push`: пакети з `outbox` (до 100 документів чи 5 МБ), фото стискаються до 640 КБ (`shrink`), відео не відправляються; після успіху запис із `outbox` видаляється, лише якщо його не змінили за цей час.
Якщо локально новіше, ніж у хмарі, запис ставиться в `outbox` повторно (виправлення хмари).

`attach(uid)`: перший вхід на пристрої: усе локальне ставиться в чергу (злиття). Інший акаунт на пристрої з даними: подія `conflict` (UI питає про видалення).

### Firestore
`users/{uid}/items/{kind}_{rid}` з полями `kind, rid, deleted, u, data, blob, srv` (`srv` = `serverTimestamp()`, за ним курсор).
Курсор у адаптері: `"сек.наносек"`; сторінки в межах одного запуску йдуть через `startAfter(snapshot)`, новий запуск через `where srv >= курсор` (документи з однаковим `srv` не губляться, повтори безпечні, бо застосування документа ідемпотентне).
Документ Firestore ≤ 1 МБ, тому фото ≤ 640 КБ (base64 ≈ 853 КБ). Без Firebase Storage (він платний). Правила: `firestore.rules`.

Що **не** перевірялося: реальні запити до Firestore на серверах Google. Вхід перевірено справжнім SDK з емулятором (`tests/e2e_auth.py`), решту до межі `adapter()` на імітованій хмарі. Якщо при першому реальному запуску щось не так, дивись текст помилки у вікні «Акаунт і дані»: `MSG` у `jl-firebase.js` перекладає коди помилок Firebase.

## Календар новин

- Дані: `data/news.json` = `{fetched_at, source, events: [сирі записи faireconomy]}`. Його пише `scripts/fetch-news.js` у GitHub Actions
  (`.github/workflows/pages.yml`, копія в `scripts/news-workflow.yml`): розклад `7,37 * * * *`, потім збирається `_site` без `tests/`, `scripts/`, `*.md` і викладається через `deploy-pages` (Pages Source = GitHub Actions).
  При збої джерела скрипт бере попередній `news.json` із вже опублікованого сайту (`PREV_URL`) і не валить запуск (лише `::warning::`).
- Браузер читає файл через `JL.news.load` (`cache: "no-store"`; сервіс-воркер працює network-first, тому офлайн лишаються останні дані). Розбір сирих записів
  (`parseFaireconomy`), `describe` (глосарій назв і підказок), ідентифікатор події (SHA-1) і `view` портовані з Python і звірені в `parity.test.js`
  (порядок за повним часом разом із дробовими секундами, як у Python).
- Немає файлу або він порожній: `load` повертає `missing`, і вкладка показує порожній стан із підказкою (без вигаданих подій). Застаріле (> 6 год) і пошкоджене розрізняються повідомленнями.
- `jr-calendar.js`: стан у localStorage (`journal.cal.v1`, `journal.alerts.v1`, `journal.alerts.seen.v1`); маршрути `#journal` (типово) і `#calendar`: перемикається `hidden` на `#jr-shell` і `#calendar-view`.
- Тести: `tests/fetch_news.test.js` (скрипт на локальному сервері), `tests/e2e_calendar.py` (підміна `data/news.json` через `route`; сервіс-воркер у тих тестах заблоковано, бо він обходить `route`).
- Джерело неофіційне; якщо воно зникне, достатньо змінити `FEED_URLS` у скрипті й `parseFaireconomy` (формат записів: title, country, date, impact, forecast, previous).

## Відмінності від сайту, додані пізніше (окремі від паритету)

- **`JL.defaultFields` не чіпати**: його звіряє `parity.test.js` із Python-кодом сайту. Усе власне накладається в `lib/jl-schema.js` у `JL.appDefaultFields` (нові журнали):
  чотири питання розбору (`by_rules`, `tp_after_stop`, `re_enter`, `re_enter_why`) за замовчуванням `hidden` (не у формі запису, але є в розборі місяця), а «Ключові помилки» мають нові назви (`JL.PRO_MISTAKES`, до 40 символів).
- **Міграція старих журналів**: `JL.migrateJournals()` (`lib/jl-api.js`), викликається при старті й після приходу даних з хмари. Позначка `schema_v` лежить у самому записі журналу (синхронізується). v2 ховає ті чотири питання й перейменовує помилки в списку та в збережених записах (`JL.MISTAKE_RENAMES`). Запускається один раз на журнал, тому поле, повернуте користувачем у форму, знову не ховається. Нова зміна схеми: підняти `JL.SCHEMA_V` і додати крок у міграцію.
- **Налаштування «Розбору місяця»** (`lib/jl-review.js`, `js/jr-review-cfg.js`, `js/jr-review.js`): конфіг `journal.review_cfg` = `{blocks, metrics, month_fields, pos_fields}`, API `GET|PUT /journals/:id/review-config`. `JL.reviewCfg.normalize` доповнює збережене відсутніми готовими елементами (нові готові статистики з'являються самі), `clean` суворо перевіряє те, що прийшло з інтерфейсу.
  Значення полів висновку лежать у `reviews.data[key]` (ключі власних полів `m_xxxxxxxx`), питання по угоді це звичайні поля журналу (нові створюються при збереженні через `PUT /fields`), відповіді пишуться в сам запис.
- **Формули** (`lib/jl-formula.js`): власний розбір і обчислення без `eval`/`new Function` (CSP). Змінні = ключі `summary` зі статистики місяця (`JL.formula.VARS`), підсумки по полях `sum/avg/min/max/count/countif([Назва поля])` рахує `JL.reviewCfg.makeFieldAgg` із закритих угод місяця. Порожнє значення й ділення на нуль дають `null` («—»). Тести: `tests/review_cfg.test.js`.
- **Згортання меню**: клас `is-rail-collapsed` на `<body>`, вибір у `localStorage` (`journal.side.collapsed.v1`), діє лише від 921px.
- **Календар**: у фільтрі валют завжди є USD і GBP (`ALWAYS_CUR` у `jr-calendar.js`); фунт один раз додається до вже збережених налаштувань (позначка `gbp` у `journal.cal.v1`).
- **Перегляд фото на весь екран** (`E.lightbox` у `js/jr-entries.js`): діалог на весь екран зі зумом (коліщатко, кнопки, щипок, «1:1»), пересуванням, гортанням; приймає й ще не збережені файли (адреси `blob:`).
- **Бектести** (розділ `#backtest`): `lib/jl-backtest.js` (перевірка й статистика), маршрути `/backtests*` та `/backtest-trades/:id` у `lib/jl-api.js`, інтерфейс `js/jr-backtest.js`.
  Колекція це окремий бектест, угода має мінімум полів (дата, інструмент, напрямок, сетап, результат у R, нотатка). Порядок угод: за датою, якщо дата є в усіх, інакше за порядком додавання. Беззбиток: до ±0,05 R, як у журналі.
  Версію бази піднято до 2 (`jl-db.js`): `onupgradeneeded` створює лише відсутні сховища й скидає курсор хмари, щоб підтягнути нові види записів з інших пристроїв. Синхронізація, резервна копія й `clearAll` знають про `bt_cols` і `bt_trades` (у копіях без цих масивів відновлення працює як раніше).
  Нові види записів у синхронізації: додати в `STORE` і `ALL` у `jl-sync.js`, у `removeLocal`, у `jl-backup.js`.
- **Калькулятори** (розділ `#calc`): `lib/jl-calc.js` (перевірка активів і налаштувань, `sizeLots`), маршрути `/calc/assets*` і `/calc/prefs` у `lib/jl-api.js`, інтерфейс `js/jr-calc.js` (`JR.calc`). Список калькуляторів це масив `TOOLS` у `jr-calc.js`, новий калькулятор це функція `render` у ньому. Актив для будь-якого калькулятора вибирається через `JR.calc.assetField(onChange)` (список, «Параметри», «+ Новий»), вибраний символ лежить у `S.symbol`.
  Вбудовані активи не копіюються в базу: запис `asset|EURUSD` з'являється лише після зміни параметрів і видаляється при скиданні (це видалення синхронізується). Ключ запису має вигляд `asset|СИМВОЛ` (символ лише `A-Z0-9._-`, бо він іде в ідентифікатор документа Firestore), синхронізація приймає тільки такі ключі й `prefs`. `sizeLots` повертає `{ok, missing, errors, warnings, result}`: `missing` (ще не заповнено) інтерфейс показує підказкою, `errors` позначає поля. Лот округлюється вниз до кроку, комісія входить у ризик на лот. Версію бази піднято до 3 (сховище `calc`).
- **Інші калькулятори** (`lib/jl-calc-tools.js`): кожен це опис `{id, group, title, hint, intro, fields[], compute(v, ctx), view(res, F, ctx), fromBacktest?, actions?}`. `compute` чиста: повертає `{ok:false, missing, errors}` або `{ok:true, ...числа}`, `view` повертає `{big, tiles, tables, warnings, note}` (F це форматувальники інтерфейсу). Форму й результат будує одна функція `renderGeneric` у `jr-calc.js`, тож новий калькулятор це лише новий опис у масиві `TOOLS` і назва групи в `GROUPS`.
  Поля: `kind` (`num`, `text`, `ccy`, `seg`, `asset`, `hidden`), `def` (значення за замовчуванням), `keep:true` (запам'ятати в localStorage `journal.calc.vals.v1`), `pref` (`deposit`, `leverage`, `acc_ccy`, `rate`: поле читає й пише спільні синхронізовані налаштування, тому депозит чи плече однакові в усіх калькуляторах), `show(v, ctx)` (умова показу), `label` може бути функцією, `heading` (підзаголовок перед полем), `wide`. Ідентифікатори в DOM: поля `#cg-<ключ>`, перемикачі `name="cg-<калькулятор>-<ключ>"`, велике значення `#cc-bigv`, плитки `#cc-t-<id>`, таблиці `#cc-tbl-<id>`, кнопки дій `#cg-act-<id>`, вибір бектесту `#cg-bt`.
  Монте-Карло детермінована за `seed` (mulberry32): приховане поле `seed`, кнопка «Нова симуляція» збільшує його. Ліквідація: лонг `вхід·(1 − 1/плече − додана маржа/номінал)/(1 − mmr)`, шорт `вхід·(1 + 1/плече + …)/(1 + mmr)`.
- **Вхід і налаштування бази** (`js/jr-account.js`, `lib/jl-firebase.js`): `firebase-config.js` сайту має перевагу над налаштуваннями пристрою (localStorage `journal.firebase.v1`). `JL.cloud.configFile(cfg)` складає готовий файл для репозиторію. `JL.cloud.ready()` чекає, поки Firebase визначить, чи є збережений вхід; після цього `JR.account.maybeGate()` один раз на пристрої показує форму входу (localStorage `journal.gate.v1`). Використовується `initializeAuth` без модуля спливних вікон, бо `getAuth` на телефонах підвантажує скрипт, який забороняє CSP. Читання йде через `getDocsFromServer`: звичайний `getDocs` без зв'язку віддає порожній кеш без помилки.
- **Збірка архіву оновлення**: `firebase-config.js` виключати завжди (`-x '*/firebase-config.js'`), інакше оновлення затре налаштування користувача. Для тестів `tests/e2e_lib.py` сам створює порожній файл зі зразка.
- **`tests/e2e_auth.py`**: справжній SDK (`npm i firebase@10.14.1 firebase-tools` у папці `FB_TEST_DIR`) і емулятор Authentication. Без пакетів пропускається.
- **Winrate**: `JL.winrate(wins, losses, total)` у `lib/jl-util.js` повертає `{rate, base}`; режим береться з localStorage `journal.winrate.be.v1` (`JL.winrateIncludesBE`), у Node його немає, тож діє значення за замовчуванням (без беззбиткових). Статистика журналу й бектестів віддає `win_rate` і `wr_base` (база відсотка), інтерфейс показує `wins/wr_base`. Еталон Python у `parity.test.js` порівнюється в режимі «з беззбитковими».
- **Теми** (`js/theme.js`, змінні в `assets/style.css`): режими `system`, `light`, `dark` (нейтральна), `blue`; атрибут `data-theme` на `<html>`, збереження в localStorage `analyst.theme.v1`, `meta theme-color` оновлюється під тему. Нова тема це блок `:root[data-theme="..."]` зі змінними, значення в `VALID` і `BAR` у `theme.js` та радіокнопка в `index.html`.
- Тести: `tests/e2e_review.py` (розбір, редактор, міграція, панель, вставка, перегляд фото, прокрутка таблиці), `tests/review_cfg.test.js`, `tests/backtest.test.js` і `tests/e2e_backtest.py` (бектести: база, API, інтерфейс, телефон, копія, хмара), `tests/calc.test.js` і `tests/e2e_calc.py` (калькулятори: розрахунок лота, активи, налаштування, інтерфейс, телефон, копія, хмара), `tests/calc-tools.test.js` (математика, перевірка полів і показ усіх 18 інших калькуляторів) і `tests/e2e_calc_tools.py` (їхні форми, перемикачі, спільні налаштування, бектест, Монте-Карло, телефон, теми).

## Тести (`python3 tests/run_all.py`)

1. `tests/parity.test.js` (Node 18+, ~3000 звірок): ті самі входи через JS і через Python-код сайту, відповіді мають збігатися точно. Еталони в `tests/fixtures/parity.json.gz`, їх генерує `tests/gen_fixtures.py` проти коду сайту: `python3 tests/gen_fixtures.py /шлях/до/backend` (потрібен лише якщо змінилась логіка на сайті).
2. `tests/e2e_core.py` (Playwright + Chromium): інтерфейс, локальний API, файли, імпорт CSV/ZIP, експорт, резервні копії, робота без інтернету, відсутність помилок консолі й порушень CSP.
3. `tests/e2e_sync.py`: синхронізація на імітованій хмарі між кількома «пристроями» (окремі профілі браузера): передача, конфлікти, видалення, черга після перезавантаження, злиття при першому вході, інший акаунт, стиснення фото, сторінки.

4. `tests/fetch_news.test.js` і `tests/e2e_calendar.py`: див. розділ «Календар новин».

Підготовка: `pip install playwright && playwright install chromium`. Тести самі піднімають `python3 -m http.server`.

## Налагодження
- Локально: `./tests/serve.sh` і відкрити `http://127.0.0.1:8765/index.html`.
- Сторінка під CSP (мета-тег у `index.html`): стилі лише з файлів, без інлайн-стилів у розмітці й без `eval`. Для Firebase дозволено `gstatic.com`, `*.googleapis.com`, `*.firebaseio.com`.
- Скинути все: DevTools → Application → Storage → Clear site data.

## Відомі відмінності від сайту
- Пошук за текстом шукає по JSON запису без пробілів після `:` і `,` (у Python з пробілами): на практиці різниці немає.
- Імпорт: заголовок колонки, що дослівно збігається з назвою поля журналу, зіставляється автоматично (власний експорт). Це доповнення відносно сайту.
- Читання CSV: UTF-16 розпізнається лише з позначкою порядку байтів (виправлено так само й на сайті: раніше таблиці Windows-1251 могли читатися як сміття).

## Ідеї на потім
- Вхід через Google (потрібні Authorized domains і `signInWithPopup`).
- Відео в хмару (Firebase Storage, тариф Blaze).
- Шифрування записів паролем на стороні пристрою.
- Видалення старих «надгробків» із хмари.

## Дизайн «Порядок» (з оновлення 10)

- **Каркас** (`index.html`, `assets/style.css`): від 921px `<body>` це сітка «меню | вміст | панель угоди», прокручується лише `.jr-main` / `.cal`. Меню складається з трьох шматків у першому стовпці: `.rail-top` (розділи), `.jr-side` поточного розділу (журнали, колекції, калькулятори), `.rail-foot` (найближча новина, вигляд, акаунт). `.jr-shell` має `display: contents`. До 920px гортається документ, `.jr-side` і `.rail-foot` стають висувною панеллю (`body.jr-side-open`, `JR.side()`), розділи внизу (`.mb`), «+» (`#mb-add`) додає запис або угоду бектесту.
- **Кольори**: зелений і червоний лише для результату угоди; усе, що натискається, акцентне (`--acc`). Набір змінних однаковий у трьох темах; блок `prefers-color-scheme: dark` має повторювати темну тему.
- **Ширина вмісту**: елементи всередині `.jr-main` реагують на ширину самого вмісту (`@container main`), а не вікна, бо поруч може бути відкрита панель угоди.
- **Спільні частини** (`js/jr-core.js`): `JR.head` (верх екрана з меню «…»), `JR.menu`, `JR.seg` (повзунок `.th` додається сам), `JR.chart` (крива з підказкою), `JR.bars` (рядки «плюс праворуч, мінус ліворуч»), `JR.kpi`, `JR.count`, `JR.swap`, `JR.thumb` (зменшені копії скріншотів для списку), `JR.onBack` (Esc і кнопка «Назад» на Android).
- **Записи** (`js/jr-entries.js`): стовпці списку беруться з «У таблиці» в полях журналу, але напрямок стоїть біля інструмента, а гроші й відсотки в одному стовпці. Підсумки місяців рахує API (`months` у відповіді `GET /journals/:id/entries`), бо список підвантажується частинами. `E.open(id)` відкриває панель угоди, `E.edit(id|null)` форму. Поле потрапляє на крок форми за таблицею `STEP`; невідомі й власні поля йдуть на «Результат».
- **Приховані поля**: форма переносить їхні значення без змін (`kept` у `E.edit`). До оновлення 10 редагування запису стирало відповіді розбору місяця, якщо питання сховані з форми.
- **Списки до 6 варіантів** у формі показуються кнопками (`F.input`, тип `select`), довші лишаються `<select>`. У тестах: `pick(pg, ключ, значення)`, `put(...)`, `menu(pg, "#jr-export")` з `tests/e2e_lib.py`.
- **Анімації** вимикаються разом із `prefers-reduced-motion`.
- **Випуск оновлення**: підняти `CACHE` у `sw.js` і `?v=` біля скриптів та стилів у `index.html` (щоб після оновлення сайту нова сторінка не підхопила старий CSS або JS з кешу браузера).
