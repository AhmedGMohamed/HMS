import {
	NotFoundError,
	ReportValidationError,
	clockStatusFor,
	enumerateDates,
	hoursBetween,
	inclusiveDayCount,
	likePattern,
	maxDate,
	minDate,
	numericKeys,
	numericKeysInRows,
	parseBooleanParam,
	parseDateOnly,
	parseDateRange,
	parseEnumParam,
	parseOptionalId,
	parsePaging,
	parseRequiredId,
	parseSearch,
	parseSort,
	rangeEndLocalDate,
	readWindowTotal,
	roundTo,
	safeDivide,
	stripWindowTotal,
	timeToMinutes,
	toDateOnlyString,
	toDbDateOnly,
	toNumber,
	toTimestampString,
	todayDateOnly
} from "../../models/reports/shared.js";

(process.env.NODE_ENV === "test" ? describe : xdescribe)(
	"reports/shared pure helpers",
	() => {
		it("error classes carry their names (and NotFoundError defaults its message)", () => {
			expect(new ReportValidationError("bad input").name).toBe(
				"ReportValidationError"
			);
			expect(new ReportValidationError("bad input").message).toBe(
				"bad input"
			);
			expect(new NotFoundError().name).toBe("NotFoundError");
			expect(new NotFoundError().message).toBe("Not found");
			expect(new NotFoundError("gone").message).toBe("gone");
		});

		it("parseDateOnly parses strict dates and trims whitespace", () => {
			const date = parseDateOnly(" 2026-02-28 ", "start_date");
			expect(date.getTime()).toBe(Date.UTC(2026, 1, 28));
		});

		it("parseDateOnly rejects bad shapes, non-strings and unreal dates", () => {
			expect(() => parseDateOnly("2026/02/28", "start_date")).toThrowError(
				ReportValidationError
			);
			expect(() => parseDateOnly(undefined, "start_date")).toThrowError(
				/start_date is required/
			);
			expect(() => parseDateOnly("2026-02-31", "end_date")).toThrowError(
				/end_date is not a real date/
			);
			expect(() => parseDateOnly("2026-13-01", "end_date")).toThrowError(
				ReportValidationError
			);
		});

		it("toDateOnlyString passes date-only strings through and formats Dates in UTC", () => {
			expect(toDateOnlyString("2026-01-05")).toBe("2026-01-05");
			expect(toDateOnlyString(" 2026-01-05 ")).toBe("2026-01-05");
			expect(
				toDateOnlyString(new Date(Date.UTC(2026, 0, 5, 23, 30)))
			).toBe("2026-01-05");
			expect(toDateOnlyString("not-a-date")).toBe("");
		});

		it("todayDateOnly returns the local calendar date", () => {
			const now = new Date();
			const expected = `${now.getFullYear()}-${String(
				now.getMonth() + 1
			).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
			expect(todayDateOnly()).toBe(expected);
		});

		it("toDbDateOnly normalizes DATE values from either parser shape", () => {
			expect(toDbDateOnly(null)).toBeNull();
			expect(toDbDateOnly(undefined)).toBeNull();
			expect(toDbDateOnly("")).toBeNull();
			expect(toDbDateOnly("2026-01-05")).toBe("2026-01-05");
			expect(toDbDateOnly("2026-01-05T00:00:00.000Z")).toBe("2026-01-05");
			expect(toDbDateOnly(new Date(2026, 0, 5))).toBe("2026-01-05");
			expect(toDbDateOnly(new Date(Number.NaN))).toBeNull();
			expect(toDbDateOnly("garbage")).toBeNull();
		});

		it("toTimestampString collapses Dates and raw text to ISO strings", () => {
			expect(toTimestampString(null)).toBeNull();
			expect(toTimestampString("")).toBeNull();
			expect(toTimestampString(new Date(Number.NaN))).toBeNull();
			const date = new Date("2026-01-05T10:00:00.000Z");
			expect(toTimestampString(date)).toBe(date.toISOString());
			expect(toTimestampString("2026-01-05 10:00:00")).toBe(
				"2026-01-05 10:00:00"
			);
		});

		it("parseDateRange validates and normalizes the pair", () => {
			expect(
				parseDateRange({ start_date: "2026-01-01", end_date: "2026-01-31" })
			).toEqual({ startDate: "2026-01-01", endDate: "2026-01-31" });
			expect(
				parseDateRange({ start_date: "2026-01-01", end_date: "2026-01-01" })
			).toEqual({ startDate: "2026-01-01", endDate: "2026-01-01" });
		});

		it("parseDateRange rejects inverted and missing ranges", () => {
			expect(() =>
				parseDateRange({ start_date: "2026-02-01", end_date: "2026-01-01" })
			).toThrowError(/start_date must be on or before end_date/);
			expect(() => parseDateRange({})).toThrowError(ReportValidationError);
		});

		it("day helpers count, enumerate and bound inclusive ranges", () => {
			expect(inclusiveDayCount("2026-01-01", "2026-01-01")).toBe(1);
			expect(inclusiveDayCount("2026-01-01", "2026-01-31")).toBe(31);
			expect(enumerateDates("2026-01-30", "2026-02-01")).toEqual([
				"2026-01-30",
				"2026-01-31",
				"2026-02-01"
			]);
			expect(maxDate("2026-01-01", "2026-02-01")).toBe("2026-02-01");
			expect(minDate("2026-01-01", "2026-02-01")).toBe("2026-01-01");
			const end = rangeEndLocalDate({
				startDate: "2026-01-01",
				endDate: "2026-01-31"
			});
			expect(end.getFullYear()).toBe(2026);
			expect(end.getMonth()).toBe(0);
			expect(end.getDate()).toBe(31);
		});

		it("parsePaging defaults, computes offset and rejects off-whitelist page sizes", () => {
			expect(parsePaging({})).toEqual({
				page: 1,
				pageSize: 25,
				offset: 0,
				limit: 25
			});
			expect(parsePaging({ page: "3", page_size: "50" })).toEqual({
				page: 3,
				pageSize: 50,
				offset: 100,
				limit: 50
			});
			expect(() => parsePaging({ page_size: "999" })).toThrowError(
				/page_size must be one of/
			);
			// Garbage page falls back to 1 rather than throwing.
			expect(parsePaging({ page: "abc" }).page).toBe(1);
		});

		it("readWindowTotal and stripWindowTotal handle window-count rows", () => {
			expect(readWindowTotal([])).toBe(0);
			expect(readWindowTotal([{ total_count: "42" }])).toBe(42);
			expect(readWindowTotal([{ total_count: "junk" }])).toBe(0);
			expect(
				stripWindowTotal([{ a: 1, total_count: 9 } as Record<string, unknown>])
			).toEqual([{ a: 1 }]);
		});

		it("parseSort resolves whitelisted columns with direction fallbacks", () => {
			const allowed = { name: "e.name", net: "net_payment" };
			expect(parseSort({ sort: "net", dir: "desc" }, allowed, "name")).toEqual({
				column: "net",
				direction: "desc",
				sql: "net_payment DESC"
			});
			expect(parseSort({}, allowed, "name")).toEqual({
				column: "name",
				direction: "asc",
				sql: "e.name ASC"
			});
			// Unknown/prototype keys and bad dirs fall back, never interpolate.
			expect(
				parseSort({ sort: "toString", dir: "sideways" }, allowed, "net", "desc")
			).toEqual({
				column: "net",
				direction: "desc",
				sql: "net_payment DESC"
			});
		});

		it("parseSearch trims, caps at 255 chars and nulls empties; likePattern wraps", () => {
			expect(parseSearch({})).toBeNull();
			expect(parseSearch({ search: "   " })).toBeNull();
			expect(parseSearch({ search: "  smith  " })).toBe("smith");
			expect(parseSearch({ search: "x".repeat(300) })!.length).toBe(255);
			expect(likePattern("smith")).toBe("%smith%");
		});

		it("parseEnumParam validates against the allowed list with fallback", () => {
			const allowed = ["a", "b"] as const;
			expect(parseEnumParam("b", allowed, "kind")).toBe("b");
			expect(parseEnumParam(undefined, allowed, "kind")).toBeNull();
			expect(parseEnumParam("", allowed, "kind", "a")).toBe("a");
			expect(() => parseEnumParam("c", allowed, "kind")).toThrowError(
				/kind must be one of a, b/
			);
		});

		it("parseOptionalId and parseRequiredId parse positive integers only", () => {
			expect(parseOptionalId(undefined, "id")).toBeNull();
			expect(parseOptionalId("", "id")).toBeNull();
			expect(parseOptionalId("7", "id")).toBe(7);
			expect(() => parseOptionalId("0", "id")).toThrowError(
				/id must be a positive integer/
			);
			expect(() => parseOptionalId("-2", "id")).toThrowError(
				ReportValidationError
			);
			expect(parseRequiredId("3", "patientId")).toBe(3);
			expect(() => parseRequiredId("abc", "patientId")).toThrowError(
				/patientId must be a positive integer/
			);
		});

		it("number coercion helpers collapse garbage to zero", () => {
			expect(toNumber("12.5")).toBe(12.5);
			expect(toNumber(null)).toBe(0);
			expect(toNumber("junk")).toBe(0);
			expect(
				numericKeys<Record<string, unknown>>(
					{ a: "1.5", b: "keep" },
					["a"]
				)
			).toEqual({ a: 1.5, b: "keep" });
			expect(
				numericKeysInRows<Record<string, unknown>>(
					[{ a: "2" }, { a: "3" }],
					["a"]
				)
			).toEqual([{ a: 2 }, { a: 3 }]);
			expect(roundTo("12.345")).toBe(12.35);
			expect(roundTo(1.2345, 1)).toBe(1.2);
		});

		it("safeDivide guards zero and non-finite denominators", () => {
			expect(safeDivide(10, 2)).toBe(5);
			expect(safeDivide(10, 0)).toBe(0);
			expect(safeDivide(Number.NaN, 2)).toBe(0);
		});

		it("parseBooleanParam accepts true/false/1/0 and falls back otherwise", () => {
			expect(parseBooleanParam("true")).toBeTrue();
			expect(parseBooleanParam("1")).toBeTrue();
			expect(parseBooleanParam("FALSE")).toBeFalse();
			expect(parseBooleanParam("0")).toBeFalse();
			expect(parseBooleanParam(undefined)).toBeFalse();
			expect(parseBooleanParam(undefined, true)).toBeTrue();
			expect(parseBooleanParam("junk", true)).toBeTrue();
		});

		it("timeToMinutes reads TIME strings, datetimes and local Dates", () => {
			expect(timeToMinutes("08:30:00")).toBe(510);
			expect(timeToMinutes("8:05")).toBe(485);
			expect(timeToMinutes("2026-01-05 09:15:00")).toBe(555);
			expect(timeToMinutes(new Date(2026, 0, 5, 7, 45))).toBe(465);
			expect(timeToMinutes(null)).toBeNull();
			expect(timeToMinutes("")).toBeNull();
			expect(timeToMinutes("garbage")).toBeNull();
			expect(timeToMinutes(new Date(Number.NaN))).toBeNull();
		});

		it("clockStatusFor reports missing and incomplete attendance", () => {
			expect(
				clockStatusFor({
					clockIn: null,
					clockOut: null,
					shiftStart: "08:00:00",
					shiftEnd: "17:00:00",
					payDeduction: 0
				})
			).toEqual({ status: "missing", late_minutes: 0, early_minutes: 0 });
			expect(
				clockStatusFor({
					clockIn: "08:00:00",
					clockOut: null,
					shiftStart: "08:00:00",
					shiftEnd: "17:00:00",
					payDeduction: 0
				}).status
			).toBe("incomplete");
		});

		it("clockStatusFor applies the 30-minute grace for late and early", () => {
			const base = {
				shiftStart: "08:00:00",
				shiftEnd: "17:00:00",
				payDeduction: 0
			};
			// Exactly at grace boundary: on time.
			expect(
				clockStatusFor({
					...base,
					clockIn: "08:30:00",
					clockOut: "17:00:00"
				})
			).toEqual({ status: "on_time", late_minutes: 0, early_minutes: 0 });
			expect(
				clockStatusFor({
					...base,
					clockIn: "08:31:00",
					clockOut: "17:00:00"
				})
			).toEqual({ status: "late", late_minutes: 1, early_minutes: 0 });
			expect(
				clockStatusFor({
					...base,
					clockIn: "08:00:00",
					clockOut: "16:29:00"
				})
			).toEqual({ status: "early", late_minutes: 0, early_minutes: 1 });
			expect(
				clockStatusFor({
					...base,
					clockIn: "08:00:00",
					clockOut: "17:00:00"
				}).status
			).toBe("on_time");
		});

		it("clockStatusFor without a shift falls back to the recorded deduction", () => {
			expect(
				clockStatusFor({
					clockIn: "08:00:00",
					clockOut: "17:00:00",
					shiftStart: null,
					shiftEnd: null,
					payDeduction: 25
				}).status
			).toBe("late");
			expect(
				clockStatusFor({
					clockIn: "08:00:00",
					clockOut: "17:00:00",
					shiftStart: null,
					shiftEnd: null,
					payDeduction: 0
				}).status
			).toBe("on_time");
		});

		it("hoursBetween rounds to 2 decimals and zeroes invalid/reversed ranges", () => {
			expect(
				hoursBetween("2026-01-01T08:00:00Z", "2026-01-01T10:30:00Z")
			).toBe(2.5);
			expect(
				hoursBetween("2026-01-01T10:00:00Z", "2026-01-01T08:00:00Z")
			).toBe(0);
			expect(hoursBetween(null, "2026-01-01T08:00:00Z")).toBe(0);
			expect(hoursBetween("junk", "2026-01-01T08:00:00Z")).toBe(0);
		});
	}
);
