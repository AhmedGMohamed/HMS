/**
 * Top-level PDF shell.
 *
 * The shell owns the page chrome — header strip (brand + future
 * logo), title, caller-supplied content, and footer (brand stub +
 * page number). Pages in the renderer pipe their own body content
 * into this shell and shell takes care of the rest.
 *
 * Single source of truth for:
 *   - page size (A4 portrait),
 *   - margins (raised top margin to make room for the header strip),
 *   - default font size,
 *   - cross-page branding (sidebar.brand key),
 *   - footer page numbering,
 *   - RTL alignment flips (delegated to `@digicole/pdfmake-rtl`).
 *
 * Pages (Patients, Reports, Vault, …) do not own any of the above.
 * Their print code generates a `content: unknown[]` array plus a
 * `title` string and hands them to `openPdfShellDoc(...)`.
 *
 * Future iteration hooks (logo image, footer brand stub, regulatory
 * text) are reserved as documented options on the inputs.
 */

import type { TFunction } from "i18next"

import { loadPdfMake } from "@/lib/pdfmake/pdfmakeLoader"
import type { FooterZone, PdfFooterConfig, PdfHeaderConfig } from "@/types/facility"

export interface PdfShellInputs {
  /** Body title — large bold text centred on the page below the
   *  header strip. e.g. "PATIENT BILL" / "فاتورة المريض". */
  title: string
  /** Caller-supplied pdfmake content nodes (post-title). */
  content: unknown[]
  /** Optional subtitle paragraphs (e.g. clinic subtitle). */
  brandSubtitle?: string
}

/**
 * Resolved facility chrome for one report (plan §2.3). `header`/`footer`
 * are the server-resolved configs (`null` = legacy chrome for that half);
 * identity fields are pre-picked by document language by the caller (S8).
 */
export interface PdfFacilityChrome {
  header: PdfHeaderConfig | null
  footer: PdfFooterConfig | null
  facilityName: string
  phone: string | null
  address: string | null
  taxRegistrationNo: string | null
  logoDataUrl: string | null
}

export interface PdfShellOptions {
  /** i18n function used for the brand line + page label. */
  t: TFunction
  /** Active locale; drives alignment flips. */
  language: "en" | "ar"
  /** When true, also renders a "Page X of Y" footer. Default true. */
  pageNumberFooter?: boolean
  /**
   * Page orientation. Default `portrait`; the clock-in report exports
   * landscape because its records table has too many columns for portrait.
   */
  pageOrientation?: "portrait" | "landscape"
  /**
   * Page margins `[left, top, right, bottom]` in pt. Default
   * `[40, 50, 40, 40]` (top is raised for the header strip). The header and
   * footer alignment follow these values so a custom margin cannot push the
   * brand off the page. With facility chrome, the top/bottom values act as
   * a floor: a custom header/footer that needs a taller band grows its
   * margin (see the estimator in `buildPdfShellDoc`).
   */
  pageMargins?: [number, number, number, number]
  /**
   * Resolved facility branding (S7). Absent — or with a `null` header/footer
   * half — emits exactly the legacy brand header/footer for that half.
   */
  facilityPdf?: PdfFacilityChrome
}

const DEFAULT_PAGE_MARGINS: [number, number, number, number] = [40, 50, 40, 40]

/** Inset between the page edge and a custom facility header strip. */
const HEADER_TOP_INSET = 10
/** Breathing room between a custom header strip and the body content. */
const HEADER_BOTTOM_GAP = 10
/** Top margin carried by the footer node itself (inside the bottom band). */
const FOOTER_TOP_MARGIN = 18
/** Breathing room between footer content and the body content. */
const FOOTER_BOTTOM_GAP = 8
/** Upper bound for either dynamically grown chrome band. */
const MAX_CUSTOM_CHROME_MARGIN = 200

/**
 * Build the full docDefinition. Layout, top → bottom:
 *   1. Header strip (brand mark + brand text).
 *   2. Title (large, bold, centred).
 *   3. Caller content (untouched).
 *   4. Footer (brand strip + optional page numbering).
 *
 * Returns the docDefinition object the caller pipes to
 * `pdfMake.createPdf(...).open()`.
 *
 * The shell owns fonts/margins/styles; callers should NOT override
 * them — if they need page-local styling, they should extend via
 * the namespaced `style` block under `styles.Xxx` keys rather than
 * poking at the top-level defaults.
 */
export function buildPdfShellDoc(
  inputs: PdfShellInputs,
  options: PdfShellOptions
): Record<string, unknown> {
  const {
    t,
    language,
    pageNumberFooter = true,
    pageOrientation = "portrait",
    pageMargins = DEFAULT_PAGE_MARGINS,
    facilityPdf,
  } = options
  const isRtl = language === "ar"
  const [marginLeft, marginTop, marginRight, marginBottom] = pageMargins

  /** Pdfmake node reference: a single header line with the brand.
   *  Future hook: replace text with `<HmsLogo>` SVG by passing an
   *  optional `brandLogo` field through `PdfShellOptions`. */
  const headerLine: Record<string, unknown> = {
    text: t("sidebar.brand"),
    alignment: isRtl ? "right" : "left",
    bold: true,
    fontSize: 8,
    color: "#475569",
    margin: [0, 0, 0, 0],
  }

  const subtitleLine: Record<string, unknown> | null = inputs.brandSubtitle
    ? {
        text: inputs.brandSubtitle,
        alignment: isRtl ? "right" : "left",
        fontSize: 8,
        color: "#94a3b8",
        margin: [0, 0, 0, 0],
      }
    : null
  
  // Facility header (S7): replaces ONLY the legacy brand line above when a
  // resolved header config exists AND something would actually render.
  // Explicit suppression (A4): a configured facility (name or logo present)
  // whose header toggles all resolve to nothing renders an EMPTY header —
  // the legacy brand line must not reappear. A facility with no identity
  // at all keeps the legacy brand header (unconfigured fallback).
  const facilityHeader = facilityPdf?.header ?? null
  const headerFontSize = facilityHeader?.fontSize ?? null
  const facilityNameFontSize = headerFontSize ?? 11
  const facilityInfoFontSize = headerFontSize
    ? Math.max(6, headerFontSize - 3)
    : 8
  const facilityLogoDataUrl = facilityPdf?.logoDataUrl ?? null
  const facilityName = facilityPdf?.facilityName ?? ""
  const facilityInfoLines = facilityHeader?.showFacilityInfo
    ? [
        facilityPdf?.phone ?? null,
        facilityPdf?.address ?? null,
        facilityPdf?.taxRegistrationNo ?? null,
      ].filter((line): line is string => !!line?.trim())
    : []
  const showFacilityLogo = !!(
    facilityHeader?.showLogo && facilityLogoDataUrl
  )
  const showFacilityName = !!(
    facilityHeader?.showName && facilityName.trim()
  )
  const hasRenderedHeaderElements =
    showFacilityLogo || showFacilityName || facilityInfoLines.length > 0
  const hasFacilityIdentity = !!facilityName.trim() || !!facilityLogoDataUrl
  const suppressHeader =
    !!facilityHeader && hasFacilityIdentity && !hasRenderedHeaderElements
  const useCustomHeader = !!facilityHeader && hasRenderedHeaderElements

  // Two-column header row (POSITIONAL, mirrors the footer zones): the
  // left block (logo + name) stays on the left and the info lines hug the
  // right page border, regardless of document direction. Only the text
  // rendering of the left block keeps the isRtl alignment handling. The
  // right column (and its caption label) renders only when there are info
  // lines to show.
  const facilityHeaderAlignment = isRtl ? "right" : "left"
  const facilityHeaderLeftBlock: Array<Record<string, unknown>> = []
  if (showFacilityLogo) {
    facilityHeaderLeftBlock.push({
      image: facilityLogoDataUrl,
      fit: [72, 48],
      alignment: facilityHeaderAlignment,
    })
  }
  if (showFacilityName) {
    facilityHeaderLeftBlock.push({
      text: facilityName,
      style: "facilityHeader",
      fontSize: facilityNameFontSize,
      alignment: facilityHeaderAlignment,
      margin: [0, 0, 0, 0],
    })
  }
  // The caption label leads the right column when info lines render.
  const facilityInfoLabel =
    facilityInfoLines.length > 0 ? t("common.facilityInfo") : ""
  const facilityHeaderInfoBlock: Array<Record<string, unknown>> =
    facilityInfoLines.length > 0
      ? [
          {
            text: facilityInfoLabel,
            alignment: "right",
            fontSize: facilityInfoFontSize,
            color: "#94a3b8",
            margin: [0, 0, 0, 0],
          },
          ...facilityInfoLines.map((line) => ({
            text: line,
            alignment: "right",
            fontSize: facilityInfoFontSize,
            color: "#94a3b8",
            margin: [0, 0, 0, 0],
          })),
        ]
      : []
  const customHeaderBlock: Array<Record<string, unknown>> = []
  if (facilityHeaderInfoBlock.length > 0) {
    customHeaderBlock.push({
      columns: [
        { width: "auto", stack: facilityHeaderLeftBlock },
        { width: "*", stack: facilityHeaderInfoBlock },
      ],
    })
  } else {
    customHeaderBlock.push(...facilityHeaderLeftBlock)
  }

  const headerBlock: Array<Record<string, unknown> | null> = suppressHeader
    ? []
    : useCustomHeader
      ? [...customHeaderBlock, subtitleLine ? subtitleLine : null].filter(
          Boolean
        )
      : [headerLine, subtitleLine ? subtitleLine : null].filter(Boolean)

  const titleBlock: Record<string, unknown> = {
    text: inputs.title,
    alignment: "center",
    fontSize: 16,
    bold: true,
    margin: [40, 0, 40, 16],
    color: "#0f172a",
  }

  const footerBrandLine: Record<string, unknown> = {
    text: t("sidebar.brand"),
    alignment: isRtl ? "right" : "left",
    fontSize: 8,
    color: "#94a3b8",
  }

  // Facility footer (S7): zone columns stay fixed left/center/right (they
  // do NOT flip in RTL); text inside a cell aligns POSITIONALLY —
  // left zone flush left, center centered, right zone flush right —
  // independent of document direction.
  const facilityFooter = facilityPdf?.footer ?? null
  const facilityFooterFontSize = facilityFooter?.fontSize ?? null
  const facilityFooterZoneFontSize = facilityFooterFontSize ?? 8
  const facilityFooterDate = new Intl.DateTimeFormat(
    language === "ar" ? "ar-EG" : "en-GB",
    { day: "2-digit", month: "2-digit", year: "numeric" }
  ).format(new Date())

  const facilityZoneCell = (
    zone: FooterZone | undefined
  ): Record<string, unknown> => {
    const alignment = zone?.position ?? "left"
    const stack: Array<Record<string, unknown>> = []
    if (zone?.wording?.trim()) {
      stack.push({
        text: zone.wording,
        style: "facilityFooterZone",
        fontSize: facilityFooterZoneFontSize,
        alignment,
        margin: [0, 0, 0, 0],
      })
    }
    if (zone?.showSignatureLine) {
      stack.push({
        text: "____________________",
        style: "facilityFooterZone",
        fontSize: facilityFooterZoneFontSize,
        alignment,
        margin: [0, 0, 0, 0],
      })
    }
    if (zone?.nameTitle?.trim()) {
      stack.push({
        text: zone.nameTitle,
        style: "facilityFooterZone",
        fontSize: facilityFooterZoneFontSize,
        alignment,
        margin: [0, 0, 0, 0],
      })
    }
    if (zone?.showDate) {
      stack.push({
        text: facilityFooterDate,
        style: "facilityFooterZone",
        fontSize: facilityFooterZoneFontSize,
        alignment,
        margin: [0, 0, 0, 0],
      })
    }
    return { stack }
  }

  const facilityZoneFor = (position: FooterZone["position"]) =>
    facilityFooter?.zones.find((zone) => zone.position === position)

  const footerBlock =
    (currentPage: number, totalPages: number): Record<string, unknown> => {
      const footerPageArea: Record<string, unknown> = {
        /* `common.*` is baked into i18next on boot, so the page label
           resolves no matter which page opened the PDF. The previous
           `patients.pdfShelf.page` key lived in a *lazy* namespace, so any
           export started from another module (Vault, Insurance) printed
           the raw key instead of "Page 1 of N". */
        text: t("common.pdfPage", {
          current: currentPage.toString(),
          total: totalPages.toString(),
        }),
        alignment: isRtl ? "left" : "right",
        fontSize: 8,
        color: "#94a3b8",
      }

      if (facilityFooter) {
        const footerCreditLine: Record<string, unknown> = {
          text: t("common.poweredBy") + " " + t("sidebar.brand"),
          alignment: isRtl ? "right" : "left",
          fontSize: 8,
          color: "#94a3b8",
        }

        return {
          stack: [
            {
              table: {
                widths: ["*", "*", "*"],
                body: [
                  [
                    facilityZoneCell(facilityZoneFor("left")),
                    facilityZoneCell(facilityZoneFor("center")),
                    facilityZoneCell(facilityZoneFor("right")),
                  ],
                ],
              },
              layout: "noBorders",
            },
            {
              columns: pageNumberFooter
                ? [
                    { width: "*", ...footerCreditLine },
                    { width: "auto", ...footerPageArea },
                  ]
                : [{ width: "*", ...footerCreditLine }],
            },
          ],
          margin: [marginLeft, FOOTER_TOP_MARGIN, marginRight, 0],
        }
      }

      return {
        columns: pageNumberFooter
          ? [
            { width: "*", ...footerBrandLine },
            { width: "auto", ...footerPageArea },
          ]
          : [{ width: "*", ...footerBrandLine }],
        margin: [marginLeft, FOOTER_TOP_MARGIN, marginRight, 0],
      }
    }

  // Dynamic chrome bands (facilityPdf only). pdfmake bounds the repeatable
  // header to pageMargins.top and the footer to pageMargins.bottom and
  // discards anything that paginates past the band, so a custom strip
  // taller than the legacy band must grow its margin. Line height is
  // approximated as fontSize * 1.2 (Roboto, no explicit lineHeight).
  const lineHeight = (fontSize: number) => fontSize * 1.2
  // Two-column header row: height is the TALLEST column, not the sum.
  // Wrap-aware: pdfmake squeezes the star column (and shrinks the auto
  // column once the star is at its longest-word minimum) when the row's
  // desired widths exceed the page, so long names/addresses wrap onto
  // extra lines that a one-line-per-text estimate would miss — and lines
  // past the band are discarded by the unbreakable header block. Widths
  // are estimated at a conservative 0.6em per character; the allocation
  // mirrors pdfmake's (auto at desired width, star takes the rest, or
  // star at its longest-word minimum and the auto takes the remainder).
  // Left: logo fit-box (48) + wrapped name lines. Right: wrapped label +
  // info lines (only when info lines render). The subtitle, when present,
  // stacks below the row and still adds its line height.
  const estTextWidth = (text: string, fontSize: number) =>
    text.length * fontSize * 0.6
  const estLongestWordWidth = (text: string, fontSize: number) =>
    text
      .split(/\s+/)
      .reduce((max, word) => Math.max(max, word.length), 0) *
    fontSize *
    0.6
  const estLines = (text: string, fontSize: number, columnWidth: number) => {
    if (!text.trim()) return 0
    const width = Math.max(
      columnWidth,
      estLongestWordWidth(text, fontSize),
      fontSize
    )
    return Math.max(1, Math.ceil(estTextWidth(text, fontSize) / width))
  }
  const pageWidthPt = pageOrientation === "landscape" ? 841.89 : 595.28
  const availableWidth = Math.max(0, pageWidthPt - marginLeft - marginRight)
  const leftDesiredWidth = Math.max(
    showFacilityLogo ? 72 : 0,
    showFacilityName ? estTextWidth(facilityName, facilityNameFontSize) : 0
  )
  const rightMinWidth =
    facilityInfoLines.length > 0
      ? Math.max(
          estLongestWordWidth(facilityInfoLabel, facilityInfoFontSize),
          ...facilityInfoLines.map((line) =>
            estLongestWordWidth(line, facilityInfoFontSize)
          )
        )
      : 0
  let leftColumnWidth: number
  let rightColumnWidth: number
  if (facilityInfoLines.length === 0) {
    // No right column: the left stack spans the full content width.
    leftColumnWidth = availableWidth
    rightColumnWidth = 0
  } else if (availableWidth - leftDesiredWidth < rightMinWidth) {
    // The star column cannot shrink below its longest word; it takes that
    // minimum and the auto left column takes the remainder.
    rightColumnWidth = Math.min(rightMinWidth, availableWidth)
    leftColumnWidth = Math.max(0, availableWidth - rightColumnWidth)
  } else {
    // Auto left sits at its desired width; the star right takes the rest.
    leftColumnWidth = Math.min(leftDesiredWidth, availableWidth)
    rightColumnWidth = Math.max(0, availableWidth - leftColumnWidth)
  }
  const headerLeftHeight =
    (showFacilityLogo ? 48 : 0) +
    (showFacilityName
      ? estLines(facilityName, facilityNameFontSize, leftColumnWidth) *
        lineHeight(facilityNameFontSize)
      : 0)
  const headerRightHeight =
    facilityInfoLines.length > 0
      ? (estLines(
          facilityInfoLabel,
          facilityInfoFontSize,
          rightColumnWidth
        ) +
          facilityInfoLines.reduce(
            (sum, line) =>
              sum + estLines(line, facilityInfoFontSize, rightColumnWidth),
            0
          )) *
        lineHeight(facilityInfoFontSize)
      : 0
  const headerNeed = useCustomHeader
    ? Math.min(
        MAX_CUSTOM_CHROME_MARGIN,
        HEADER_TOP_INSET +
          Math.max(headerLeftHeight, headerRightHeight) +
          (subtitleLine ? lineHeight(8) : 0) +
          HEADER_BOTTOM_GAP
      )
    : DEFAULT_PAGE_MARGINS[1]
  const footerZoneHeight = (zone: FooterZone | undefined): number => {
    if (!zone) return 0
    const zoneLineHeight = lineHeight(facilityFooterZoneFontSize)
    const wordingLines = zone.wording?.trim()
      ? Math.max(1, Math.ceil(zone.wording.trim().length / 40))
      : 0
    return (
      wordingLines * zoneLineHeight +
      (zone.showSignatureLine ? zoneLineHeight : 0) +
      (zone.nameTitle?.trim() ? zoneLineHeight : 0) +
      (zone.showDate ? zoneLineHeight : 0)
    )
  }
  const footerNeed = facilityFooter
    ? Math.min(
        MAX_CUSTOM_CHROME_MARGIN,
        Math.max(0, ...(facilityFooter.zones ?? []).map(footerZoneHeight)) +
          FOOTER_TOP_MARGIN +
          6 + // zone table padding
          12 + // credit row
          FOOTER_BOTTOM_GAP
      )
    : DEFAULT_PAGE_MARGINS[3]
  const effectivePageMargins: [number, number, number, number] = [
    marginLeft,
    Math.max(marginTop, DEFAULT_PAGE_MARGINS[1], Math.ceil(headerNeed)),
    marginRight,
    Math.max(marginBottom, DEFAULT_PAGE_MARGINS[3], Math.ceil(footerNeed)),
  ]

  const content: unknown[] = [titleBlock, ...inputs.content]

  return {
    header: {
      stack: headerBlock,
      margin: useCustomHeader
        ? [marginLeft, HEADER_TOP_INSET, marginRight, 0]
        : [marginLeft, effectivePageMargins[1] - 10, 0, 0],
    },
    content,
    footer: footerBlock,
    pageSize: "A4",
    pageOrientation,
    pageMargins: effectivePageMargins,
    defaultStyle: { fontSize: 9, noWrap: false },
    styles: {
      brand: { fontSize: 8, bold: true, color: "#475569" },
      title: { fontSize: 18, bold: true },
      subtitle: { fontSize: 14, bold: true, margin: [0, 10, 0, 5] },
      footer: { fontSize: 8, color: "#94a3b8" },
      zebraHeader: { fillColor: "#f0f0f0" },
      zebraRow: { fillColor: "#f9f9f9" },
      noBorders: {},
      facilityHeader: {
        fontSize: facilityNameFontSize,
        bold: true,
        color: "#0f172a",
      },
      facilityFooterZone: {
        fontSize: facilityFooterZoneFontSize,
        color: "#475569",
      },
    },
    /** pdfmake primitives; populated at runtime. The shell exposes
     *  these as placeholders so callers don't need to know about
     *  runtime counters. */
  } as Record<string, unknown>
}

/**
 * Convenience entry point: load `@digicole/pdfmake-rtl`, build the
 * docDefinition, and trigger `.open()` in a separate Electron
 * Chromium window (pdfmake's bootstrap HTML page).
 *
 * Errors from `loadPdfMake()` (UMD not registered) or pdfmake
 * (malformed docDefinition) surface via `throw` — callers wrap with
 * `try/catch` and surface a toast.
 */
export async function openPdfShellDoc(
  inputs: PdfShellInputs,
  options: PdfShellOptions
): Promise<void> {
  const pdfMake = await loadPdfMake()
  const docDefinition = buildPdfShellDoc(inputs, options)
  const doc = pdfMake.createPdf(docDefinition as unknown as Parameters<
    typeof pdfMake.createPdf
  >[0])
  doc.open()
}
