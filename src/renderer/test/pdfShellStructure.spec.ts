import { describe, expect, it } from "vitest"
import type { TFunction } from "i18next"

import { toCamel } from "@/lib/caseKeys"
import {
  buildPdfShellDoc,
  type PdfFacilityChrome,
  type PdfShellOptions,
} from "@/lib/pdfShell"
import type {
  FooterZone,
  PdfFooterConfig,
  PdfHeaderConfig,
} from "@/types/facility"

type Margins = [number, number, number, number]

const t = ((key: string) => key) as unknown as TFunction

function buildDoc(
  facilityPdf?: PdfFacilityChrome,
  extraOptions: Partial<PdfShellOptions> = {}
) {
  return buildPdfShellDoc(
    { title: "Test Report", content: [{ text: "Body" }] },
    { t, language: "en", facilityPdf, ...extraOptions }
  )
}

function marginsOf(doc: Record<string, unknown>): Margins {
  return doc.pageMargins as Margins
}

type HeaderColumn = {
  width: string
  stack: Array<Record<string, unknown>>
}

type HeaderNode = {
  stack: Array<Record<string, unknown>>
  margin: Margins
}

function headerNodeOf(doc: Record<string, unknown>): HeaderNode {
  return doc.header as HeaderNode
}

function headerColumns(doc: Record<string, unknown>): HeaderColumn[] | null {
  const first = headerNodeOf(doc).stack[0]
  return Array.isArray(first?.columns)
    ? (first.columns as HeaderColumn[])
    : null
}

const identity = {
  facilityName: "Al Amal Hospital",
  phone: "0222222222",
  address: "12 Nile Street, Cairo, Egypt",
  taxRegistrationNo: "123-456-789",
  logoDataUrl: "data:image/png;base64,iVBORw0KGgo=",
}

function fullZone(position: FooterZone["position"]): FooterZone {
  return {
    position,
    wording: "Thank you for your visit. Please come again.",
    showSignatureLine: true,
    nameTitle: "Dr. A. Smith",
    showDate: true,
  }
}

function fullFooter(fontSize?: number | null): PdfFooterConfig {
  return {
    zones: [
      fullZone("left"),
      fullZone("center"),
      fullZone("right"),
    ],
    fontSize,
  }
}

const fullHeader: PdfHeaderConfig = {
  showLogo: true,
  showName: true,
  showFacilityInfo: true,
}

describe("buildPdfShellDoc structure", () => {
  it("legacy doc (no facilityPdf) keeps pageMargins exactly [40, 50, 40, 40]", () => {
    const doc = buildDoc()

    expect(marginsOf(doc)).toEqual([40, 50, 40, 40])
    // Legacy header stays a static node.
    expect(typeof doc.header).toBe("object")
    const content = doc.content as Array<Record<string, unknown>>
    expect(content).toHaveLength(2)
    // Legacy path is byte-identical: the title stays in the content flow.
    expect(content[0]?.text).toBe("Test Report")
    expect(content.every((node) => typeof node !== "function")).toBe(true)
  })

  it("full custom header chrome grows the top margin so the header stack fits", () => {
    const doc = buildDoc({
      header: fullHeader,
      footer: null,
      ...identity,
    })
    const margins = marginsOf(doc)
    // Custom header is a static node: the letterhead repeats unchanged on
    // every page.
    expect(typeof doc.header).toBe("object")
    const header = headerNodeOf(doc)
    expect(header.margin).toEqual([40, 10, 40, 0])

    // Two-column header row: left block (logo + name) stays left, the info
    // lines hug the right border positionally under a localized caption
    // label.
    const columns = headerColumns(doc)
    expect(columns).toHaveLength(2)
    expect(columns?.map((column) => column.width)).toEqual(["auto", "*"])
    expect(columns?.[0]?.stack[0]?.fit).toEqual([72, 48])
    expect(columns?.[0]?.stack[1]?.text).toBe(identity.facilityName)
    const infoStack = columns?.[1]?.stack ?? []
    // Caption label first, then the 3 info lines, all right-aligned and
    // muted at the info font size.
    expect(infoStack).toHaveLength(4)
    expect(infoStack[0]?.text).toBe("common.facilityInfo")
    expect(infoStack[0]?.fontSize).toBe(8)
    expect(infoStack[0]?.color).toBe("#94a3b8")
    expect(
      infoStack.every((node) => node.alignment === "right")
    ).toBe(true)
    expect(infoStack[infoStack.length - 1]?.alignment).toBe("right")

    // The report title stays in the content flow, ahead of the caller body.
    const content = doc.content as Array<Record<string, unknown>>
    expect(content).toHaveLength(2)
    expect(content[0]?.text).toBe("Test Report")
    expect(content[1]?.text).toBe("Body")

    // Estimator: two-column row height is the tallest column, not the sum.
    // Left is logo fit-box (48) + name line (11 * 1.2) = 61.2; right is the
    // label + 3 info lines (8 * 1.2 each) = 38.4. Need = 10 inset + 61.2 +
    // 10 gap = 81.2 -> 82.
    const rowHeight = Math.max(48 + 11 * 1.2, 4 * 8 * 1.2)
    expect(margins[1]).toBe(82)
    // Regression guard: the top band must cover inset + full row + gap,
    // otherwise pdfmake discards header lines past the band.
    expect(margins[1]).toBeGreaterThanOrEqual(
      Math.ceil(10 + rowHeight + 10)
    )
    expect(header.margin[1] + rowHeight).toBeLessThanOrEqual(margins[1])
  })

  it("long facility strings wrap: estimator covers the wrapped column heights", () => {
    const doc = buildPdfShellDoc(
      {
        title: "Patient Billing Statement Report",
        content: [{ text: "Body" }],
      },
      {
        t,
        language: "en",
        facilityPdf: {
          header: fullHeader,
          footer: null,
          facilityName:
            "Al Amal Specialist Hospital and Medical Center Cairo Egypt",
          phone: identity.phone,
          address:
            "12 Nile Street Corniche El Nil Garden City Cairo Egypt 11451 Building 7 Floor 3",
          taxRegistrationNo: identity.taxRegistrationNo,
          logoDataUrl: identity.logoDataUrl,
        },
      }
    )
    const margins = marginsOf(doc)

    // Wrap-aware estimate (0.6em/char, A4 portrait available 515.28pt):
    // the 58-char name desires 382.8 and the 79-char address desires 379.2.
    // The auto left column keeps its desired 382.8 and the star right
    // column takes the remaining 132.48 (>= its 91.2 longest word, the
    // label), so the address wraps to 3 lines: right column = label 1 +
    // phone 1 + address 3 + tax 1 = 6 lines * 9.6 = 57.6. The left column
    // still dominates at 48 + 13.2 = 61.2 -> need = 10 + 61.2 + 10 = 81.2
    // -> 82. Without wrap awareness the right column would read 4 lines
    // (38.4), so the guard below pins the row height the wrapped estimate
    // must cover (max(61.2, 57.6) = 61.2).
    const rowHeight = Math.max(48 + 11 * 1.2, 6 * 8 * 1.2)
    expect(margins[1]).toBe(82)
    expect(margins[1]).toBeGreaterThanOrEqual(
      Math.ceil(10 + rowHeight + 10)
    )

    // Static header node: the letterhead repeats unchanged.
    expect(typeof doc.header).toBe("object")
    const columns = headerColumns(doc) ?? []
    expect(columns).toHaveLength(2)
    const headerNodes = columns.flatMap((column) => column.stack)
    expect(headerNodes[0]?.fit).toEqual([72, 48])
    expect(
      headerNodes.some((node) =>
        String(node.text ?? "").includes("Al Amal Specialist")
      )
    ).toBe(true)
    expect(columns[1]?.stack[0]?.text).toBe("common.facilityInfo")

    // Title stays in the content flow.
    const content = doc.content as Array<Record<string, unknown>>
    expect(content[0]?.text).toBe("Patient Billing Statement Report")
  })

  it("wrapped info lines can outgrow the left column and grow the margin", () => {
    const doc = buildDoc({
      header: fullHeader,
      footer: null,
      facilityName:
        "Al Amal Specialist Hospital and Medical Center Cairo Egypt",
      phone: identity.phone,
      address:
        "12 Nile Street Corniche El Nil Garden City Cairo Egypt 11451 Building 7 Floor 3 Annex",
      taxRegistrationNo: identity.taxRegistrationNo,
      logoDataUrl: identity.logoDataUrl,
    })
    const margins = marginsOf(doc)

    // Same allocation as above (left 382.8, right 132.48), but the 85-char
    // address wraps to 4 lines: right = label 1 + address 4 + phone 1 +
    // tax 1 = 7 lines * 9.6 = 67.2, which now dominates the left column
    // (48 + 13.2 = 61.2) -> need = 10 + 67.2 + 10 = 87.2 -> 88.
    const rowHeight = Math.max(48 + 11 * 1.2, 7 * 8 * 1.2)
    expect(margins[1]).toBe(88)
    expect(margins[1]).toBeGreaterThanOrEqual(
      Math.ceil(10 + rowHeight + 10)
    )
  })

  it("custom header without info renders a single left stack (no columns)", () => {
    const doc = buildDoc({
      header: { ...fullHeader, showFacilityInfo: false },
      footer: null,
      ...identity,
    })
    const margins = marginsOf(doc)
    expect(typeof doc.header).toBe("object")
    const header = headerNodeOf(doc)

    expect(header.margin).toEqual([40, 10, 40, 0])
    expect(header.stack).toHaveLength(2)
    // No info lines -> no right column and no caption label.
    expect(headerColumns(doc)).toBeNull()
    expect(header.stack[0]?.fit).toEqual([72, 48])
    expect(header.stack[1]?.text).toBe(identity.facilityName)
    // The report title stays in the content flow.
    const content = doc.content as Array<Record<string, unknown>>
    expect(content).toHaveLength(2)
    expect(content[0]?.text).toBe("Test Report")
    // Top margin reflects only logo + name:
    // 10 inset + max(48 + 11 * 1.2, 0) + 10 gap = 81.2 -> 82.
    expect(margins[1]).toBe(82)
  })

  it("full custom footer chrome grows the bottom margin", () => {
    const doc = buildDoc({
      header: null,
      footer: fullFooter(),
      ...identity,
    })

    expect(marginsOf(doc)[3]).toBeGreaterThanOrEqual(60)
  })

  it("only-footer chrome keeps the top margin at 50 while the bottom grows", () => {
    const doc = buildDoc({
      header: null,
      footer: fullFooter(),
      ...identity,
    })
    const margins = marginsOf(doc)

    expect(margins[1]).toBe(50)
    expect(margins[3]).toBeGreaterThan(40)
    expect(margins[0]).toBe(40)
    expect(margins[2]).toBe(40)
  })

  it("header fontSize 14 grows the top margin beyond the default-size case", () => {
    const defaultDoc = buildDoc({
      header: fullHeader,
      footer: null,
      ...identity,
    })
    const sizedDoc = buildDoc({
      header: { ...fullHeader, fontSize: 14 },
      footer: null,
      ...identity,
    })

    expect(marginsOf(sizedDoc)[1]).toBeGreaterThan(marginsOf(defaultDoc)[1])

    const columns = headerColumns(sizedDoc) ?? []
    const headerNodes = columns.flatMap((column) => column.stack)
    const nameNode = headerNodes.find(
      (node) => node.text === "Al Amal Hospital"
    )
    expect(nameNode?.fontSize).toBe(14)
    const infoNode = headerNodes.find((node) => node.text === identity.phone)
    expect(infoNode?.fontSize).toBe(11)
    // Right-column caption follows the info fontSize semantics (11) and
    // sits right-aligned ahead of the info lines.
    const labelNode = headerNodes.find(
      (node) => node.text === "common.facilityInfo"
    )
    expect(labelNode?.fontSize).toBe(11)
    expect(labelNode?.alignment).toBe("right")
  })

  it("facility footer zone stacks align positionally (left/center/right)", () => {
    const doc = buildDoc({
      header: null,
      footer: fullFooter(),
      ...identity,
    })
    const footerFn = doc.footer as (
      currentPage: number,
      totalPages: number
    ) => {
      stack: Array<{
        table?: {
          body: Array<Array<{ stack: Array<Record<string, unknown>> }>>
        }
      }>
    }
    const footer = footerFn(1, 1)
    const cells = footer.stack[0]?.table?.body[0] ?? []
    const [leftCell, centerCell, rightCell] = cells

    expect(leftCell?.stack.length).toBeGreaterThan(0)
    expect(
      leftCell?.stack.every((node) => node.alignment === "left")
    ).toBe(true)
    expect(
      centerCell?.stack.every((node) => node.alignment === "center")
    ).toBe(true)
    expect(rightCell?.stack.length).toBeGreaterThan(0)
    expect(
      rightCell?.stack.every((node) => node.alignment === "right")
    ).toBe(true)
  })

  it("caseKeys round-trip: nested header_config converts to headerConfig.showFacilityInfo", () => {
    const camel = toCamel({
      header_config: { show_logo: true, show_facility_info: true },
    }) as { headerConfig: { showLogo: boolean; showFacilityInfo: boolean } }

    expect(camel.headerConfig.showLogo).toBe(true)
    expect(camel.headerConfig.showFacilityInfo).toBe(true)
  })
})
