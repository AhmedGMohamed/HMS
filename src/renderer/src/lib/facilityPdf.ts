import { useCallback, useMemo } from "react"

import type { PdfFacilityChrome } from "@/lib/pdfShell"
import {
  facilityLogoUrl,
  isFacilityConfigured,
  useFacilityStore,
} from "@/store/facilityStore"
import { pickFacilityName, type ReportType } from "@/types/facility"

/**
 * Facility PDF chrome acquisition (plan S8) — the single join point between
 * the facility store and the `pdfShell` `facilityPdf` option.
 *
 * `data` is the server-resolved chrome for `reportType` (override → default
 * → null, `enabled` kill switch already applied server-side), reshaped into
 * the shell's `PdfFacilityChrome`. It is `null` — meaning "emit exactly the
 * legacy chrome" — when the store has not loaded yet, when no resolved row
 * exists for the type, or when both resolved header and footer are null.
 *
 * `language` is the document language the builder passes to the shell
 * (some producers hardcode `"en"` for their body; the chrome must follow
 * that, not the UI language), used only to pick the facility name:
 * `ar → nameAr ?? nameEn`, `en → nameEn ?? nameAr`.
 *
 * Renderer-side §2.3 guard: an unconfigured facility (no name in either
 * language and no logo) forces `header: null` even if a header config is
 * set; a custom footer stays meaningful without facility identity.
 */

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

// Logo data-URL cache bookkeeping, keyed by `settings.logoUpdatedAt` (the
// store holds the data URL itself; this module remembers which logo version
// it belongs to so a replaced logo is re-fetched instead of served stale).
let cachedLogoVersion: string | null = null
let logoFetchInFlight: Promise<void> | null = null

type FacilityStoreState = ReturnType<typeof useFacilityStore.getState>

function buildFacilityChrome(
  state: Pick<
    FacilityStoreState,
    "settings" | "reports" | "logoDataUrl"
  >,
  reportType: ReportType,
  language: "en" | "ar"
): PdfFacilityChrome | null {
  const { settings, reports, logoDataUrl } = state
  if (!settings || !reports) return null
  const row = reports.find((r) => r.reportType === reportType)
  if (!row) return null
  const header = isFacilityConfigured(settings) ? row.headerConfig : null
  const footer = row.footerConfig
  if (!header && !footer) return null
  return {
    header,
    footer,
    facilityName:
      pickFacilityName(settings.nameEn, settings.nameAr, language) ?? "",
    phone: settings.phone,
    address: settings.address,
    taxRegistrationNo: settings.taxRegistrationNo,
    logoDataUrl,
  }
}

export function useFacilityPdfChrome(
  reportType: ReportType,
  language: "en" | "ar"
): {
  data: PdfFacilityChrome | null
  ensureLogoDataUrl: () => Promise<PdfFacilityChrome | null>
} {
  const settings = useFacilityStore((s) => s.settings)
  const reports = useFacilityStore((s) => s.reports)
  const logoDataUrl = useFacilityStore((s) => s.logoDataUrl)

  const data = useMemo<PdfFacilityChrome | null>(
    () =>
      buildFacilityChrome(
        { settings, reports, logoDataUrl },
        reportType,
        language
      ),
    [settings, reports, logoDataUrl, reportType, language]
  )

  /**
   * Loads the facility logo into the store cache when needed and resolves
   * with the freshest chrome built from the latest store state, so callers
   * must use the returned value instead of the render-time `data` they
   * captured (which predates both a pending boot fetch and the logo load).
   * Failures are swallowed (the logo is simply absent and the shell's
   * header guard omits the image).
   */
  const ensureLogoDataUrl =
    useCallback(async (): Promise<PdfFacilityChrome | null> => {
      if (!useFacilityStore.getState().loaded) {
        await useFacilityStore.getState().fetchFacility()
      }

      const { settings: currentSettings, logoDataUrl: cached } =
        useFacilityStore.getState()
      const url = facilityLogoUrl(currentSettings)
      const version = currentSettings?.logoUpdatedAt ?? null
      if (!url || !version) {
        return buildFacilityChrome(
          useFacilityStore.getState(),
          reportType,
          language
        )
      }
      if (cached && cachedLogoVersion === version) {
        return buildFacilityChrome(
          useFacilityStore.getState(),
          reportType,
          language
        )
      }
      if (logoFetchInFlight) {
        await logoFetchInFlight
        return buildFacilityChrome(
          useFacilityStore.getState(),
          reportType,
          language
        )
      }
      logoFetchInFlight = (async () => {
        try {
          const res = await fetch(url, { credentials: "same-origin" })
          if (!res.ok) return
          const blob = await res.blob()
          const fetched = await blobToDataUrl(blob)
          // The logo may have been replaced/removed while fetching; only
          // cache the result when it still matches the current version.
          if (
            useFacilityStore.getState().settings?.logoUpdatedAt !== version
          ) {
            return
          }
          cachedLogoVersion = version
          useFacilityStore.setState({ logoDataUrl: fetched })
        } catch {
          /* Swallowed by contract: no logo in the PDF header. */
        } finally {
          logoFetchInFlight = null
        }
      })()
      await logoFetchInFlight
      return buildFacilityChrome(
        useFacilityStore.getState(),
        reportType,
        language
      )
    }, [reportType, language])

  return { data, ensureLogoDataUrl }
}
