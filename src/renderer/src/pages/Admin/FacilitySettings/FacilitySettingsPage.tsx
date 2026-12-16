import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import type { TFunction } from "i18next"

import { Spinner } from "@/components/ui/spinner"
import { PageHeader } from "@/components/common/PageHeader"
import { useEnsureNamespace } from "@/hooks/useEnsureNamespace"
import { useFacilityStore } from "@/store/facilityStore"
import type {
  ReportType,
  ResolvedReportChrome,
  UpdatePdfReportSettingDTO,
} from "@/types/facility"

import { FacilityIdentitySection } from "@/pages/Admin/FacilitySettings/FacilityIdentitySection"
import { FacilityLogoSection } from "@/pages/Admin/FacilitySettings/FacilityLogoSection"
import { LivePdfPreview } from "@/pages/Admin/FacilitySettings/LivePdfPreview"
import { PdfSettingsEditor } from "@/pages/Admin/FacilitySettings/PdfSettingsEditor"

function buildReportTypeLabels(
  t: TFunction
): Record<ReportType, string> {
  return {
    default: t("facility.reportTypes.default"),
    patient_bill: t("facility.reportTypes.patient_bill"),
    vault_report: t("facility.reportTypes.vault_report"),
    insurance_company_report: t(
      "facility.reportTypes.insurance_company_report"
    ),
    insurance_patient_report: t(
      "facility.reportTypes.insurance_patient_report"
    ),
    statistics_report: t("facility.reportTypes.statistics_report"),
    patient_report: t("facility.reportTypes.patient_report"),
    patient_detail_report: t("facility.reportTypes.patient_detail_report"),
    nurse_report: t("facility.reportTypes.nurse_report"),
    doctor_report: t("facility.reportTypes.doctor_report"),
    employee_payments_report: t(
      "facility.reportTypes.employee_payments_report"
    ),
    clock_in_report: t("facility.reportTypes.clock_in_report"),
  }
}

function configsEqual(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
}

/**
 * Seed the editor draft for a report type from the store's resolved rows.
 *
 * The API only exposes the *resolved* view (override → default → null), so
 * a non-default row whose resolved config is deep-equal to the default
 * row's is treated as inheriting (`null` draft half); anything else is an
 * override. The draft is local state afterwards — saves/resets update it
 * explicitly instead of re-deriving from refreshed rows, so a just-reset
 * half stays in "inherit" instead of flipping back when the refresh
 * resolves it to the default config again.
 */
function deriveDraft(
  reports: ResolvedReportChrome[],
  reportType: ReportType
): UpdatePdfReportSettingDTO {
  const row = reports.find((r) => r.reportType === reportType)
  if (!row) return { enabled: true, headerConfig: null, footerConfig: null }
  if (reportType === "default") {
    return {
      enabled: row.enabled,
      headerConfig: row.headerConfig,
      footerConfig: row.footerConfig,
    }
  }
  const defaultRow = reports.find((r) => r.reportType === "default")
  return {
    enabled: row.enabled,
    headerConfig: configsEqual(row.headerConfig, defaultRow?.headerConfig)
      ? null
      : row.headerConfig,
    footerConfig: configsEqual(row.footerConfig, defaultRow?.footerConfig)
      ? null
      : row.footerConfig,
  }
}

/**
 * Admin — Facility Settings.
 *
 * Composition + draft orchestration: identity and logo sections are
 * self-contained; this page owns the PDF editor's selected report type
 * and draft row so the editor, its save/reset actions, and the live
 * preview all observe the same in-progress edits.
 */
export default function FacilitySettingsPage() {
  useEnsureNamespace("facility")
  const { t } = useTranslation()

  const fetchFacility = useFacilityStore((s) => s.fetchFacility)
  const reports = useFacilityStore((s) => s.reports)
  const loaded = useFacilityStore((s) => s.loaded)

  const [selectedType, setSelectedType] = useState<ReportType>("default")
  // The draft is derived from the resolved rows until the user edits; the
  // edit override is keyed by report type so it survives the store refresh
  // that follows a save/reset (a re-derive at that point would resolve a
  // just-reset `null` half back to the default config and flip its
  // inherit/override badge), while switching types re-derives fresh.
  const [draftOverride, setDraftOverride] = useState<{
    type: ReportType
    draft: UpdatePdfReportSettingDTO
  } | null>(null)

  useEffect(() => {
    void fetchFacility()
  }, [fetchFacility])

  const derivedDraft = reports ? deriveDraft(reports, selectedType) : null
  const draft =
    draftOverride?.type === selectedType ? draftOverride.draft : derivedDraft
  const handleDraftChange = (next: UpdatePdfReportSettingDTO) =>
    setDraftOverride({ type: selectedType, draft: next })

  const reportTypeLabels = buildReportTypeLabels(t)
  const defaultReport =
    reports?.find((r) => r.reportType === "default") ?? null

  return (
    <div className="space-y-6">
      <PageHeader title={t("facility.page.title")} />

      <FacilityIdentitySection />
      <FacilityLogoSection />

      {draft ? (
        <div className="grid items-stretch gap-6 xl:grid-cols-2">
          <PdfSettingsEditor
            selectedType={selectedType}
            onSelectedTypeChange={setSelectedType}
            draft={draft}
            onDraftChange={handleDraftChange}
            defaultReport={defaultReport}
            reportTypeLabels={reportTypeLabels}
          />
          <LivePdfPreview
            reportType={selectedType}
            draft={draft}
            defaultReport={defaultReport}
            reportTypeLabel={reportTypeLabels[selectedType]}
          />
        </div>
      ) : (
        <div className="flex items-center gap-2 rounded-xl border border-border p-6 text-sm text-muted-foreground">
          {loaded ? (
            <span>{t("facility.messages.error")}</span>
          ) : (
            <>
              <Spinner />
              <span>{t("common.loading")}</span>
            </>
          )}
        </div>
      )}
    </div>
  )
}
