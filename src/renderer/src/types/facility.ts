/**
 * Facility branding + PDF chrome shapes (camelCase renderer mirror of the
 * `/api/facility/*` wire contract — `lib/api.ts` converts snake_case keys
 * at the boundary, including nested header/footer config objects).
 *
 * `null` header/footer config on a report row means "inherit the default
 * row"; the server resolves that server-side (plan §2.3), so
 * `ResolvedReportChrome` rows returned by `GET /facility/pdf-settings`
 * already carry the effective config (or `null` = legacy chrome).
 */

export type ReportType =
  | "default"
  | "patient_bill"
  | "vault_report"
  | "insurance_company_report"
  | "insurance_patient_report"
  | "statistics_report"
  | "patient_report"
  | "patient_detail_report"
  | "nurse_report"
  | "doctor_report"
  | "employee_payments_report"
  | "clock_in_report"

export interface FooterZone {
  position: "left" | "center" | "right"
  wording: string
  showSignatureLine: boolean
  nameTitle: string | null
  showDate: boolean
}

export interface PdfFooterConfig {
  zones: FooterZone[]
  fontSize?: number | null
}

export interface PdfHeaderConfig {
  showLogo: boolean
  showName: boolean
  showFacilityInfo: boolean
  fontSize?: number | null
}

/** Locale-aware facility name: Arabic name in Arabic UI, else English, each falling back to the other. */
export function pickFacilityName(
  nameEn: string | null | undefined,
  nameAr: string | null | undefined,
  language: "en" | "ar"
): string | null {
  return language === "ar" ? (nameAr ?? nameEn ?? null) : (nameEn ?? nameAr ?? null)
}

export interface FacilitySettings {
  facilityId: number
  nameEn: string | null
  nameAr: string | null
  phone: string | null
  address: string | null
  taxRegistrationNo: string | null
  hasLogo: boolean
  logoUpdatedAt: string | null
}

/** PUT /facility/settings body: provided keys only; `null` clears a field. */
export interface UpdateFacilitySettingsDTO {
  nameEn?: string | null
  nameAr?: string | null
  phone?: string | null
  address?: string | null
  taxRegistrationNo?: string | null
}

export interface ResolvedReportChrome {
  reportType: ReportType
  enabled: boolean
  headerConfig: PdfHeaderConfig | null
  footerConfig: PdfFooterConfig | null
}

/** PUT /facility/pdf-settings/:report_type body. */
export interface UpdatePdfReportSettingDTO {
  enabled: boolean
  headerConfig: PdfHeaderConfig | null
  footerConfig: PdfFooterConfig | null
}
