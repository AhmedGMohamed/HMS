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

function headerColumns(
  doc: Record<string, unknown>
): HeaderColumn[] | null {
  const header = doc.header as {
    stack: Array<Record<string, unknown>>
  }
  const first = header.stack[0]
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
    const content = doc.content as unknown[]
    expect(content).toHaveLength(2)
    expect(content.every((node) => typeof node !== "function")).toBe(true)
  })

  it("full custom header chrome grows the top margin so the header stack fits", () => {
    const doc = buildDoc({
      header: fullHeader,
      footer: null,
      ...identity,
    })
    const margins = marginsOf(doc)
    const header = doc.header as {
      stack: Array<Record<string, unknown>>
      margin: Margins
    }

    expect(header.margin).toEqual([40, 10, 40, 0])

    // Two-column header row: left block (logo + name) stays left, info
    // lines hug the right border positionally.
    const columns = headerColumns(doc)
    expect(columns).toHaveLength(2)
    expect(columns?.[0]?.width).toBe("auto")
    expect(columns?.[1]?.width).toBe("*")
    expect(columns?.[0]?.stack[0]?.fit).toEqual([72, 48])
    const infoStack = columns?.[1]?.stack ?? []
    expect(infoStack).toHaveLength(3)
    expect(
      infoStack.every((node) => node.alignment === "right")
    ).toBe(true)
    expect(infoStack[infoStack.length - 1]?.alignment).toBe("right")

    // Header row height is the taller column, not the sum: left is logo
    // fit-box (48) + name line (11 * 1.2) = 61.2; right is 3 info lines
    // (8 * 1.2 each) = 28.8. Need = 10 inset + 61.2 + 10 gap = 81.2 -> 82.
    const rowHeight = Math.max(48 + 11 * 1.2, 3 * 8 * 1.2)
    expect(margins[1]).toBe(82)
    expect(header.margin[1] + rowHeight).toBeLessThanOrEqual(margins[1])
  })

  it("custom header without info renders a single left stack (no columns)", () => {
    const doc = buildDoc({
      header: { ...fullHeader, showFacilityInfo: false },
      footer: null,
      ...identity,
    })
    const margins = marginsOf(doc)
    const header = doc.header as {
      stack: Array<Record<string, unknown>>
      margin: Margins
    }

    expect(headerColumns(doc)).toBeNull()
    expect(header.stack).toHaveLength(2)
    expect(header.stack[0]?.fit).toEqual([72, 48])
    expect(header.stack[1]?.text).toBe(identity.facilityName)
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
