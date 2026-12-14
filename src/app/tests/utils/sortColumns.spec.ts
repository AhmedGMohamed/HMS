// src/app/tests/utils/sortColumns.spec.ts
import { resolveSortColumn } from "../../utils/sortColumns.js";

describe("resolveSortColumn", () => {
	const MAP = { name: "p.name", created: "p.created_at" } as const;

	it("resolves a valid key to its mapped column", () => {
		expect(resolveSortColumn(MAP, "created", "name")).toEqual({
			key: "created",
			column: "p.created_at"
		});
	});

	it("trims whitespace around the key", () => {
		expect(resolveSortColumn(MAP, "  created  ", "name").key).toBe("created");
	});

	it("falls back to the default column for unknown keys", () => {
		expect(resolveSortColumn(MAP, "bogus", "name")).toEqual({
			key: "name",
			column: "p.name"
		});
		expect(resolveSortColumn(MAP, "p.name; DROP TABLE Bill", "name")).toEqual({
			key: "name",
			column: "p.name"
		});
	});

	it("falls back for absent or blank keys", () => {
		for (const key of [undefined, null, "", "   "]) {
			expect(resolveSortColumn(MAP, key, "name").key).toBe("name");
		}
	});

	it("treats keys case-sensitively", () => {
		expect(resolveSortColumn(MAP, "Created", "name")).toEqual({
			key: "name",
			column: "p.name"
		});
	});

	it("falls back for prototype-chain keys instead of resolving inherited members", () => {
		for (const key of ["toString", "constructor", "__proto__", "hasOwnProperty"]) {
			const resolved = resolveSortColumn(MAP, key, "name");
			expect(resolved.key).toBe("name");
			expect(resolved.column).toBe("p.name");
			expect(resolved.column).not.toContain("function");
		}
	});
});
