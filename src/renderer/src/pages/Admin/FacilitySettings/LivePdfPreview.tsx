import { useEffect, useMemo, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Spinner } from "@/components/ui/spinner"
import { useFacilityPdfChrome } from "@/lib/facilityPdf"
import { loadPdfMake } from "@/lib/pdfmake/pdfmakeLoader"
import { buildPdfShellDoc, type PdfFacilityChrome } from "@/lib/pdfShell"
import { isFacilityConfigured, useFacilityStore } from "@/store/facilityStore"
import { useUIStore } from "@/store/uiStore"
import {
  pickFacilityName,
  type ReportType,
  type ResolvedReportChrome,
  type UpdatePdfReportSettingDTO,
} from "@/types/facility"

export interface LivePdfPreviewProps {
  reportType: ReportType
  /** Draft row being edited; `null` halves preview the default row. */
  draft: UpdatePdfReportSettingDTO
  /** Server-resolved `default` row, used when a draft half is `null`. */
  defaultReport: ResolvedReportChrome | null
  reportTypeLabel: string
}

/**
 * Live preview of the draft PDF chrome: rebuilds the shell doc (debounced
 * ~300 ms) with the *draft* config resolved the same way the server
 * resolves saved rows (draft override → default row → `null` = legacy),
 * renders it to a blob URL in an `<iframe>`, and revokes the previous
 * URL whenever a new build replaces it (and on unmount).
 */
export function LivePdfPreview({
  reportType,
  draft,
  defaultReport,
  reportTypeLabel,
}: LivePdfPreviewProps) {
  const { t } = useTranslation()
  const language = useUIStore((s) => s.language)
  const settings = useFacilityStore((s) => s.settings)
  const logoDataUrl = useFacilityStore((s) => s.logoDataUrl)

  // Reuse S8's logo loader so the preview header can show the real logo;
  // the saved-row chrome it returns is intentionally unused here — the
  // preview chrome below is built from the draft instead.
  const { ensureLogoDataUrl } = useFacilityPdfChrome(reportType, language)
  useEffect(() => {
    void ensureLogoDataUrl()
  }, [ensureLogoDataUrl, settings])

  const chrome = useMemo<PdfFacilityChrome>(() => {
    const facilityName =
      pickFacilityName(settings?.nameEn, settings?.nameAr, language) ?? ""
    const identity = {
      facilityName,
      phone: settings?.phone ?? null,
      address: settings?.address ?? null,
      taxRegistrationNo: settings?.taxRegistrationNo ?? null,
      logoDataUrl,
    }

    if (!draft.enabled) {
      return { header: null, footer: null, ...identity }
    }

    const headerConfig =
      reportType === "default"
        ? draft.headerConfig
        : (draft.headerConfig ?? defaultReport?.headerConfig ?? null)
    const footerConfig =
      reportType === "default"
        ? draft.footerConfig
        : (draft.footerConfig ?? defaultReport?.footerConfig ?? null)

    // Mirror the renderer-side guard: an unconfigured facility never
    // shows a custom header (the shell would have nothing to render).
    const header =
      settings && isFacilityConfigured(settings) ? headerConfig : null

    return { header, footer: footerConfig, ...identity }
  }, [draft, defaultReport, language, logoDataUrl, reportType, settings])

  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [buildFailed, setBuildFailed] = useState(false)
  const previewUrlRef = useRef<string | null>(null)
  const buildIdRef = useRef(0)

  useEffect(() => {
    const buildId = ++buildIdRef.current
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const pdfMake = await loadPdfMake()
          if (buildId !== buildIdRef.current) return

          const docDefinition = buildPdfShellDoc(
            {
              title: reportTypeLabel,
              content: [
                {
                  text: t("facility.pdf.preview.sampleText"),
                  margin: [0, 0, 0, 12],
                },
              ],
            },
            {
              t,
              language,
              pageOrientation:
                reportType === "clock_in_report" ? "landscape" : "portrait",
              facilityPdf: chrome,
            }
          )

          const blob = await new Promise<Blob>((resolve) => {
            pdfMake.createPdf(docDefinition).getBlob(resolve)
          })
          if (buildId !== buildIdRef.current) return

          const url = URL.createObjectURL(blob)
          const previousUrl = previewUrlRef.current
          previewUrlRef.current = url
          setPreviewUrl(url)
          setBuildFailed(false)
          if (previousUrl) URL.revokeObjectURL(previousUrl)
        } catch {
          if (buildId === buildIdRef.current) setBuildFailed(true)
        }
      })()
    }, 300)

    return () => clearTimeout(timer)
  }, [chrome, language, reportType, reportTypeLabel, t])

  // Revoke the live object URL on unmount.
  useEffect(() => {
    return () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
    }
  }, [])

  // The card stretches to the grid row height (set by the taller PDF
  // settings editor beside it); the flex column chain lets the iframe
  // fill the remaining card height and scroll internally when the
  // rendered page is taller. The 600px floor is the previous fixed
  // preview height, kept for short/stacked layouts.
  return (
    <Card className="h-full">
      <CardHeader>
        <CardTitle as="h2">{t("facility.pdf.preview.title")}</CardTitle>
      </CardHeader>
      <CardContent className="flex min-h-0 flex-1 flex-col space-y-3">
        {buildFailed ? (
          <p className="text-sm text-destructive">
            {t("facility.messages.error")}
          </p>
        ) : null}
        <div className="min-h-[600px] flex-1">
          {previewUrl ? (
            <iframe
              title={t("facility.pdf.preview.title")}
              src={previewUrl}
              className="block h-full w-full rounded-md border border-border bg-background"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center rounded-md border border-border">
              <Spinner />
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
