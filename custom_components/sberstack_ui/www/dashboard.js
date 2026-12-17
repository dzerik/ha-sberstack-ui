// Only ordinary Lovelace card containers are editable. A strategy owns its generated content.
function editable(container) {
  return (
    !!container && !container.strategy && (container.cards === undefined || Array.isArray(container.cards))
  );
}
export function destinations(config) {
  if (config?.strategy || !Array.isArray(config?.views)) return [];
  return config.views.flatMap((view, index) => {
    if (!view || view.strategy || view.panel) return [];
    if (view.type === 'sections' || (!view.type && Array.isArray(view.sections))) {
      if (!Array.isArray(view.sections)) return [];
      const sections = view.sections.flatMap((section, i) =>
        editable(section) && (!section.type || section.type === 'grid') ? [i] : [],
      );
      return sections.length ? [{ index, sections }] : [];
    }
    return [undefined, 'masonry', 'sidebar'].includes(view.type) && editable(view)
      ? [{ index, sections: null }]
      : [];
  });
}
export function appendCard(config, viewIndex, sectionIndex, card) {
  const dest = destinations(config).find((d) => d.index === viewIndex);
  if (!dest || !(dest.sections ? dest.sections.includes(sectionIndex) : sectionIndex === null))
    throw Error('Unsupported destination');
  const next = structuredClone(config);
  const view = next.views[viewIndex];
  const container = dest.sections ? view.sections[sectionIndex] : view;
  (container.cards ??= []).push(structuredClone(card));
  return next;
}
export async function saveCard({ hass, path, original, view, section, card, active, onWrite }) {
  const read = () => hass.callWS({ type: 'lovelace/config', url_path: path, force: true });
  const current = await read();
  if (!active()) return 'cancelled';
  if (JSON.stringify(current) !== JSON.stringify(original)) return 'conflict';
  const config = appendCard(current, view, section, card);
  onWrite();
  try {
    await hass.callWS({ type: 'lovelace/config/save', url_path: path, config });
  } catch {
    // The server may have committed the update before the connection closed.
  }
  if (!active()) return 'cancelled';
  try {
    const confirmed = await read();
    if (JSON.stringify(confirmed) === JSON.stringify(config)) return 'saved';
  } catch {
    /* No acknowledgement. Never retry a write. */
  }
  return 'unconfirmed';
}
