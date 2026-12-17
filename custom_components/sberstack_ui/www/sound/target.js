export function targetFields(entryId, pairId) {
  if (pairId != null) {
    return entryId == null && typeof pairId === 'string' && /^[0-9a-f]{24}$/.test(pairId)
      ? { pair_id: pairId }
      : null;
  }
  return typeof entryId === 'string' && entryId.trim() ? { entry_id: entryId } : null;
}
