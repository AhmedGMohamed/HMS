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
   * brand off the page.
   */
  pageMargins?: [number, number, number, number]
  /**
   * Resolved facility branding (S7). Absent — or with a `null` header/footer
   * half — emits exactly the legacy brand header/footer for that half.
   */
  facilityPdf?: PdfFacilityChrome
}

const DEFAULT_PAGE_MARGINS: [number, number, number, number] = [40, 50, 40, 40]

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
  const [marginLeft, marginTop, marginRight] = pageMargins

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

  const facilityHeaderAlignment = isRtl ? "right" : "left"
  const customHeaderBlock: Array<Record<string, unknown>> = []
  if (showFacilityLogo) {
    customHeaderBlock.push({
      image: facilityLogoDataUrl,
      fit: [40, 40],
      alignment: facilityHeaderAlignment,
    })
  }
  if (showFacilityName) {
    customHeaderBlock.push({
      text: facilityName,
      style: "facilityHeader",
      alignment: facilityHeaderAlignment,
      margin: [0, 0, 0, 0],
    })
  }
  for (const line of facilityInfoLines) {
    customHeaderBlock.push({
      text: line,
      alignment: facilityHeaderAlignment,
      fontSize: 8,
      color: "#94a3b8",
      margin: [0, 0, 0, 0],
    })
  }

  const headerBlock: Array<Record<string, unknown> | null> = suppressHeader
    ? []
    : useCustomHeader
      ? [...customHeaderBlock, subtitleLine ? subtitleLine : null].filter(Boolean)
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
  // do NOT flip in RTL); text inside a cell aligns by document direction
  // (the center zone stays centered).
  const facilityFooter = facilityPdf?.footer ?? null
  const facilityFooterDate = new Intl.DateTimeFormat(
    language === "ar" ? "ar-EG" : "en-GB",
    { day: "2-digit", month: "2-digit", year: "numeric" }
  ).format(new Date())

  const facilityZoneCell = (
    zone: FooterZone | undefined
  ): Record<string, unknown> => {
    const alignment =
      zone?.position === "center" ? "center" : isRtl ? "right" : "left"
    const stack: Array<Record<string, unknown>> = []
    if (zone?.wording?.trim()) {
      stack.push({
        text: zone.wording,
        style: "facilityFooterZone",
        alignment,
        margin: [0, 0, 0, 0],
      })
    }
    if (zone?.showSignatureLine) {
      stack.push({
        text: "____________________",
        style: "facilityFooterZone",
        alignment,
        margin: [0, 0, 0, 0],
      })
    }
    if (zone?.nameTitle?.trim()) {
      stack.push({
        text: zone.nameTitle,
        style: "facilityFooterZone",
        alignment,
        margin: [0, 0, 0, 0],
      })
    }
    if (zone?.showDate) {
      stack.push({
        text: facilityFooterDate,
        style: "facilityFooterZone",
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
          margin: [marginLeft, 18, marginRight, 0],
        }
      }

      return {
        columns: pageNumberFooter
          ? [
            { width: "*", ...footerBrandLine },
            { width: "auto", ...footerPageArea },
          ]
          : [{ width: "*", ...footerBrandLine }],
        margin: [marginLeft, 18, marginRight, 0],
      }
    }

  const content: unknown[] = [
    titleBlock,
    ...inputs.content,
    footerBlock
  ]

  return {
    header: {
      stack: headerBlock,
      margin: [marginLeft, marginTop - 10, 0, 0]
    },
    content,
    footer: footerBlock,
    pageSize: "A4",
    pageOrientation,
    pageMargins,
    defaultStyle: { fontSize: 9, noWrap: false },
    styles: {
      brand: { fontSize: 8, bold: true, color: "#475569" },
      title: { fontSize: 18, bold: true },
      subtitle: { fontSize: 14, bold: true, margin: [0, 10, 0, 5] },
      footer: { fontSize: 8, color: "#94a3b8" },
      zebraHeader: { fillColor: "#f0f0f0" },
      zebraRow: { fillColor: "#f9f9f9" },
      noBorders: {},
      facilityHeader: { fontSize: 11, bold: true, color: "#0f172a" },
      facilityFooterZone: { fontSize: 8, color: "#475569" },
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
