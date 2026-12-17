# SberStack UI

Локальная панель Home Assistant для SBoom, Zvuk, SberHome и MQTT-SberGate. Откройте **SberStack** в боковом меню или перейдите на `/sberstack`.

Ветка 0.5.x объединяет навигацию и поиск разделов. В ней работают ссылки на прежние панели, а карточку `custom:sboom-card` по-прежнему можно установить отдельно. Таблица ниже описывает эту версию.

Для **1.0.0** запланирован [единый интерфейс всех четырёх интеграций](docs/superpowers/specs/2026-12-17-sberstack-ui-design.md). Плеер, карточки и редакторы войдут в SberStack UI. SBoom и Zvuk будут дополнять один раздел «Музыка». Старые адреса и `custom:sboom-card` в мажорной линейке не поддерживаются.

| Раздел | Когда появляется | Что можно открыть |
|---|---|---|
| Обзор | Всегда | Поиск разделов. Администратор также видит ссылку на настройки интеграций |
| Музыка | Загружен SBoom или Zvuk | Ссылка на доступную панель SBoom и статус подключения Zvuk. Для запуска по ID в Zvuk 0.1.0 нужен SBoom |
| Дом | Администратору при доступности панели SberHome | Импорт из Сбера в Home Assistant |
| Мост | Администратору при доступности панели MQTT-SberGate | Экспорт из Home Assistant в Сбер |

Если доступен один рабочий раздел, он открывается сразу. При нескольких разделах учитывается последняя страница пользователя в этом браузере. Прямые ссылки `/sberstack/overview`, `/sberstack/music`, `/sberstack/home` и `/sberstack/bridge` учитывают права и текущий набор интеграций.

## Установка для проверки

1. Скопируйте папку `custom_components/sberstack_ui` из репозитория в `config/custom_components/` тестового HA. Проверьте, что файл `manifest.json` находится непосредственно в `config/custom_components/sberstack_ui/`.
2. Перезапустите HA. Откройте «Настройки» → «Устройства и службы» → «Добавить интеграцию» и найдите **SberStack UI**. Подтвердите добавление. Данные для входа не требуются.
3. Откройте панель. При обновлении файлов перезапустите HA и обновите страницу браузера. Для отключения выберите запись SberStack UI в «Устройствах и службах» и отключите или удалите её.

Дополнительные ресурсы Lovelace и пакеты Node для HA не требуются. Проверено на HA 2026.10.4.

## Локальная галерея

В корне репозитория выполните `python3 -m http.server 8765 --bind 127.0.0.1`. Откройте [галерею](http://127.0.0.1:8765/examples/gallery.html) и проверьте смену темы, независимый поиск и переключение разделов. Примеры используют локальные демонстрационные данные. Остановить сервер можно сочетанием Ctrl+C.

## Проверки разработки

```sh
uv venv --python 3.14
uv pip install --group dev
.venv/bin/python -m pytest -q
.venv/bin/ruff check custom_components tests/test_panel.py
.venv/bin/ruff format --check custom_components tests/test_panel.py
npm ci
PLAYWRIGHT_SKIP_BROWSER_GC=1 npx playwright install chromium
npm test
```

Для браузерных тестов нужен Chromium версии, соответствующей Playwright из `package-lock.json`. При наличии этой версии в кэше шаг установки браузера можно пропустить. Проверки интерфейса выполняются без подключения к домашнему HA.

- [Архитектура и мажорный переход](docs/superpowers/specs/2026-12-17-sberstack-ui-design.md)
- [Девять карточек SberStack Cards в проекте 1.0](docs/superpowers/specs/2026-12-17-sberstack-ui-design.md#sberstack-cards) и [план реализации](docs/superpowers/plans/2026-12-17-sberstack-cards.md)
- [Общие компоненты и их интерфейсы](docs/ui-kit.md)
- [План первой панели и локальной галереи](docs/superpowers/plans/2026-12-17-sberstack-ui-foundation.md)
- [История проекта](CHANGELOG.md)
