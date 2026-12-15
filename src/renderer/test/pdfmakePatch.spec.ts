import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const bundlePath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../node_modules/@digicole/pdfmake-rtl/build/pdfmake.js"
);

if (!existsSync(bundlePath)) {
  throw new Error(
    `@digicole/pdfmake-rtl bundle not found. Tried: ${bundlePath}`
  );
}

const bundle = readFileSync(bundlePath, "utf8");

describe("pdfmake-rtl patch guard", () => {
  it("contains the mirrorDigitRuns helper", () => {
    expect(bundle).toContain("mirrorDigitRuns");
  });

  it("contains exactly three Patched (HMS) markers", () => {
    const occurrences = bundle.split("Patched (HMS)").length - 1;
    expect(occurrences).toBe(3);
  });

  it("does not contain the pre-patch rtlInlines grouping code", () => {
    expect(bundle).not.toContain("rtlInlines");
  });
});
