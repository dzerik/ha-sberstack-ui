const { tr } = await import("../../card-config.js" + new URL(import.meta.url).search);

// Older versions only carry is_own_loop in the list response.
export function originLabel(hass, device) {
  switch (device?.loop_status || (device?.is_own_loop && "legacy")) {
    case "confirmed": return tr(hass, "Из этого HA", "From this HA");
    case "legacy": return tr(hass, "Совпадение по реестру HA", "HA registry match");
    case "possible": return tr(hass, "Возможная петля", "Possible loop");
    case "ambiguous": return tr(hass, "Несколько совпадений", "Multiple matches");
    case "conflict": return tr(hass, "Расхождение ID", "Conflicting IDs");
    default: return "";
  }
}

export function originReason(hass, device) {
  const key = device?.loop_reason;
  if (["external_id", "serial_number", "id"].includes(key)) {
    return tr(hass, "Совпадает с ID экспорта", "Matches exported ID") + " · " + key;
  }
  switch (key) {
    case "vhub_model": return tr(hass, "Состав VHub совпал. Модель уникальна для этого типа устройств.",
      "VHub inventory matches. The model is unique in this category.");
    case "vhub_name": return tr(hass, "Состав VHub совпал. Сущность найдена по модели и имени.",
      "VHub inventory matches. Model and name identify the entity.");
    case "vhub_group": return tr(hass, "Состав VHub совпал. Подходят несколько сущностей HA.",
      "VHub inventory matches. Several HA entities are possible.");
    case "multiple_hubs": return tr(hass, "Одинаковый состав у нескольких мостов VHub.",
      "Several VHub bridges share this inventory.");
    case "legacy_registry": return tr(hass, "Марка моста и ID в реестре", "Bridge vendor and registry ID");
    case "hardware_marker": return tr(hass, "Совпала метка устройства", "Device marker matches");
    case "shared_hardware": return tr(hass, "У устройства несколько сущностей", "Multiple entities share this device");
    case "instance_marker": return tr(hass, "Совпала метка установки", "Installation marker matches");
    case "foreign_marker": return tr(hass, "Другая метка установки", "Different installation marker");
    case "different_ids": return tr(hass, "Идентификаторы расходятся", "Inconsistent identifiers");
    case "product": return tr(hass, "Совпали имя, тип и модель", "Name, category and model match");
    case "multiple_products": return tr(hass, "Несколько устройств с тем же именем, типом и моделью", "Several devices share this name, category and model");
    default: return "";
  }
}
