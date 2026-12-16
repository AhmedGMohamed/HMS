import { z } from "zod";

// Keys inside the JSONB configs are snake_case on purpose: the renderer
// api.ts wrapper recursively toSnakes outgoing bodies and toCamels
// responses, so snake_case storage is symmetric and lossless (plan §2.2).

export interface HeaderConfig {
	show_logo: boolean;
	show_name: boolean;
	show_facility_info: boolean;
	font_size?: number | null;
}

export interface FooterZone {
	position: "left" | "center" | "right";
	wording: string;
	show_signature_line: boolean;
	name_title: string | null;
	show_date: boolean;
}

export interface FooterConfig {
	zones: FooterZone[];
	font_size?: number | null;
}

// Canonical report-type slugs, mirroring the PdfReportSettings CHECK
// constraint (plan §2.1). `default` is a writable row, not a report.
export const REPORT_TYPES = [
	"default",
	"patient_bill",
	"vault_report",
	"insurance_company_report",
	"insurance_patient_report",
	"statistics_report",
	"patient_report",
	"patient_detail_report",
	"nurse_report",
	"doctor_report",
	"employee_payments_report",
	"clock_in_report"
] as const;

export type ReportTypeSlug = (typeof REPORT_TYPES)[number];

export interface FacilitySettingsRow {
	facility_id: number;
	name_en: string | null;
	name_ar: string | null;
	phone: string | null;
	address: string | null;
	tax_registration_no: string | null;
	logo_path: string | null;
	logo_updated_at: Date | null;
	updated_at: Date;
	updated_by: number | null;
}

// API shape: logo_path never leaves the server (plan §4).
export interface FacilitySettingsPublic {
	facility_id: number;
	name_en: string | null;
	name_ar: string | null;
	phone: string | null;
	address: string | null;
	tax_registration_no: string | null;
	has_logo: boolean;
	logo_updated_at: Date | null;
}

export interface PdfReportSettingsRow {
	report_type: string;
	enabled: boolean;
	header_config: HeaderConfig | null;
	footer_config: FooterConfig | null;
	updated_at: Date;
	updated_by: number | null;
}

// Resolved view returned by GET /api/facility/pdf-settings:
// type override -> default -> null (plan §2.3).
export interface ResolvedPdfReportSetting {
	report_type: string;
	enabled: boolean;
	header_config: HeaderConfig | null;
	footer_config: FooterConfig | null;
}

export interface UpdateFacilitySettingsDTO {
	name_en?: string | null;
	name_ar?: string | null;
	phone?: string | null;
	address?: string | null;
	tax_registration_no?: string | null;
}

export interface UpdatePdfReportSettingsDTO {
	enabled?: boolean;
	header_config?: HeaderConfig | null;
	footer_config?: FooterConfig | null;
}

export const headerConfigSchema = z.strictObject({
	show_logo: z.boolean(),
	show_name: z.boolean(),
	show_facility_info: z.boolean(),
	font_size: z.number().int().min(6).max(24).nullable().optional()
});

export const footerZoneSchema = z.strictObject({
	position: z.enum(["left", "center", "right"]),
	wording: z.string().max(500),
	show_signature_line: z.boolean(),
	name_title: z.string().max(120).nullable(),
	show_date: z.boolean()
});

export const footerConfigSchema = z
	.strictObject({
		zones: z.array(footerZoneSchema).length(3),
		font_size: z.number().int().min(6).max(24).nullable().optional()
	})
	.refine(
		(f) => new Set(f.zones.map((zone) => zone.position)).size === 3,
		{ message: "zones must contain left, center and right exactly once" }
	);

// Max lengths mirror the FacilitySettings column widths (VARCHAR).
// Trim-to-empty strings normalize to null so "" never persists (A5).
const trimmedTextField = (max: number) =>
	z
		.string()
		.trim()
		.max(max)
		.transform((value) => (value === "" ? null : value))
		.nullable()
		.optional();

export const facilitySettingsUpdateSchema = z.strictObject({
	name_en: trimmedTextField(255),
	name_ar: trimmedTextField(255),
	phone: trimmedTextField(64),
	address: trimmedTextField(512),
	tax_registration_no: trimmedTextField(128)
});

export const pdfReportSettingsUpdateSchema = z.strictObject({
	enabled: z.boolean().optional(),
	header_config: headerConfigSchema.nullable().optional(),
	footer_config: footerConfigSchema.nullable().optional()
});
