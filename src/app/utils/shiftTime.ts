// src/app/utils/shiftTime.ts
//
// `Employee.shift_start_time` / `shift_end_time` are Postgres TIME
// columns. Callers have historically handed the models JS `Date`
// objects (the DTO even declared them `Date`), which node-pg serializes
// as full timestamps ("2024-01-01T10:00:00.000+02:00") that TIME
// rejects. Normalize at the model boundary to an 'HH:mm:ss' string:
//   - "HH:mm" / "HH:mm:ss" strings are zero-padded to 'HH:mm:ss'
//   - `Date` values and ISO datetime strings use their local
//     wall-clock components (the same wall-clock pg would have used
//     when serializing the Date, minus the date/timezone parts)
//   - null/undefined pass through untouched
//   - anything else passes through so Postgres reports the syntax error

const TIME_RE = /^(\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?$/;
const ISO_DATETIME_RE = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/;

function pad2(value: number): string {
	return String(value).padStart(2, "0");
}

function formatLocalTime(date: Date): string {
	return `${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(
		date.getSeconds()
	)}`;
}

export function normalizeShiftTime(
	value: string | Date | null | undefined
): string | null | undefined {
	if (value === null || value === undefined) {
		return value as string | null | undefined;
	}
	if (value instanceof Date) {
		return formatLocalTime(value);
	}
	const trimmed = value.trim();
	const timeMatch = TIME_RE.exec(trimmed);
	if (timeMatch) {
		return `${pad2(Number(timeMatch[1]))}:${timeMatch[2]}:${
			timeMatch[3] ?? "00"
		}`;
	}
	if (ISO_DATETIME_RE.test(trimmed)) {
		const parsed = new Date(trimmed);
		if (!Number.isNaN(parsed.getTime())) {
			return formatLocalTime(parsed);
		}
	}
	// Let Postgres validate/report anything unrecognized.
	return value as string;
}
