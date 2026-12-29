"""Запускає всі перевірки: python3 tests/run_all.py
1) звірка JS-логіки з еталонами сервера (потрібен Node 18+),
2) браузерні перевірки основних функцій (потрібні Python-пакет playwright і Chromium: pip install playwright; playwright install chromium),
3) перевірки синхронізації на імітованій хмарі,
4) календар новин: скрипт оновлення (Node) і вкладка в браузері."""
import subprocess, sys
from pathlib import Path

here = Path(__file__).resolve().parent
steps = [("Звірка з еталонами (Node)", ["node", str(here / "parity.test.js")]),
         ("Браузер: основні функції", [sys.executable, str(here / "e2e_core.py")]),
         ("Браузер: синхронізація", [sys.executable, str(here / "e2e_sync.py")]),
         ("Формули й налаштування розбору (Node)", ["node", str(here / "review_cfg.test.js")]),
         ("Браузер: розбір місяця, панель, вставка, таблиця", [sys.executable, str(here / "e2e_review.py")]),
         ("Бектести: перевірка даних і статистика (Node)", ["node", str(here / "backtest.test.js")]),
         ("Браузер: бектести (база, API, інтерфейс, копія, хмара)", [sys.executable, str(here / "e2e_backtest.py")]),
         ("Калькулятори: активи, налаштування, розрахунок лота (Node)", ["node", str(here / "calc.test.js")]),
         ("Браузер: калькулятори (активи, інтерфейс, телефон, копія, хмара)", [sys.executable, str(here / "e2e_calc.py")]),
         ("Калькулятори: 18 інструментів, математика й перевірка полів (Node)", ["node", str(here / "calc-tools.test.js")]),
         ("Браузер: калькулятори (форми, результати, спільні налаштування, бектест, телефон)", [sys.executable, str(here / "e2e_calc_tools.py")]),
         ("Браузер: вхід і реєстрація (справжній SDK Firebase, емулятор)", [sys.executable, str(here / "e2e_auth.py")]),
         ("Календар: скрипт оновлення (Node)", ["node", str(here / "fetch_news.test.js")]),
         ("Браузер: календар новин", [sys.executable, str(here / "e2e_calendar.py")])]
bad = 0
for title, cmd in steps:
    print(f"\n######## {title}")
    r = subprocess.run(cmd)
    bad += r.returncode != 0
print("\nУСЕ ПРОЙШЛО" if not bad else f"\nПровалених блоків: {bad}")
sys.exit(1 if bad else 0)
