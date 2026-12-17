# SberStack UI

Общая панель и карточки Home Assistant для SBoom, Zvuk, SberHome и MQTT-SberGate.

**Статус** — архитектура согласована. Подготовлен план первой поставки. Устанавливаемой версии пока нет.

- [Архитектура и совместимость](docs/superpowers/specs/2026-12-17-sberstack-ui-design.md)
- [Общие компоненты и их интерфейсы](docs/ui-kit.md)
- [План первой панели и локальной галереи](docs/superpowers/plans/2026-12-17-sberstack-ui-foundation.md)

Музыкальный плеер будет первым общим разделом. SberHome отвечает за импорт устройств из Сбера в Home Assistant, MQTT-SberGate — за экспорт сущностей в обратную сторону. Эти операции останутся независимыми.

[История проекта](CHANGELOG.md)
