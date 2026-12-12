// src/app/utils/sortColumns.ts
//
// Shared sort-column resolution for list endpoints. Request input may
// select a key from a developer-authored whitelist map, but the raw key
// never reaches SQL — only the mapped fragment does. Unknown, absent, or
// prototype-chain keys (e.g. "toString", which a plain `map[key]` lookup
// or `key in map` check would resolve to an inherited Object.prototype
// member) fall back to the endpoint's default column instead of
// interpolating garbage into ORDER BY.

export function resolveSortColumn(
	map: Record<string, string>,
	key: string | undefined | null,
	fallbackKey: string
): { key: string; column: string } {
	const candidate = (key ?? "").trim();
	if (Object.prototype.hasOwnProperty.call(map, candidate)) {
		return { key: candidate, column: map[candidate] };
	}
	return { key: fallbackKey, column: map[fallbackKey] };
}
