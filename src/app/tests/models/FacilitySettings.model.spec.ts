import {
	FacilitySettingsModel,
	resolvePdfSettings
} from "../../models/FacilitySettings.model.js";
import { query } from "../../models/database/connection.js";
import {
	FacilitySettingsRow,
	FooterConfig,
	HeaderConfig,
	PdfReportSettingsRow,
	REPORT_TYPES
} from "../../utils/types/facility.js";
import {
	generateLogoFileName,
	resolveFacilityLogoFile
} from "../../utils/uploads.js";
import { TestData, dbHelper } from "../helpers/db.helper.js";

const HEADER_A: HeaderConfig = {
	show_logo: true,
	show_name: true,
	show_facility_info: false
};
const HEADER_B: HeaderConfig = {
	show_logo: false,
	show_name: true,
	show_facility_info: true
};

function footerWith(wording: string): FooterConfig {
	return {
		zones: [
			{
				position: "left",
				wording,
				show_signature_line: false,
				name_title: null,
				show_date: false
			},
			{
				position: "center",
				wording,
				show_signature_line: true,
				name_title: "Dr. X — Manager",
				show_date: false
			},
			{
				position: "right",
				wording,
				show_signature_line: false,
				name_title: null,
				show_date: true
			}
		]
	};
}

const FOOTER_A = footerWith("default footer");
const FOOTER_B = footerWith("bill footer");

function pdfRow(
	reportType: string,
	overrides: Partial<PdfReportSettingsRow> = {}
): PdfReportSettingsRow {
	return {
		report_type: reportType,
		enabled: true,
		header_config: null,
		footer_config: null,
		updated_at: new Date(0),
		updated_by: null,
		...overrides
	};
}

describe("FacilitySettingsModel", () => {
	beforeAll(() => {
		expect(process.env.NODE_ENV).toBe("test");
	});

	describe("resolvePdfSettings (pure)", () => {
		interface ResolveCase {
			name: string;
			rows: PdfReportSettingsRow[];
			reportType: string;
			header: HeaderConfig | null;
			footer: FooterConfig | null;
		}

		const cases: ResolveCase[] = [
			{
				name: "uses the per-type override over the default for both configs",
				rows: [
					pdfRow("default", {
						header_config: HEADER_A,
						footer_config: FOOTER_A
					}),
					pdfRow("patient_bill", {
						header_config: HEADER_B,
						footer_config: FOOTER_B
					})
				],
				reportType: "patient_bill",
				header: HEADER_B,
				footer: FOOTER_B
			},
			{
				name: "inherits both configs from default when the type carries nulls",
				rows: [
					pdfRow("default", {
						header_config: HEADER_A,
						footer_config: FOOTER_A
					}),
					pdfRow("patient_bill")
				],
				reportType: "patient_bill",
				header: HEADER_A,
				footer: FOOTER_A
			},
			{
				name: "resolves to null (legacy chrome) when type and default configs are all null",
				rows: [pdfRow("default"), pdfRow("patient_bill")],
				reportType: "patient_bill",
				header: null,
				footer: null
			},
			{
				name: "inherits per-config: header override wins while footer inherits default",
				rows: [
					pdfRow("default", {
						header_config: HEADER_A,
						footer_config: FOOTER_A
					}),
					pdfRow("patient_bill", { header_config: HEADER_B })
				],
				reportType: "patient_bill",
				header: HEADER_B,
				footer: FOOTER_A
			},
			{
				name: "per-type enabled:false is a kill switch forcing both configs to null",
				rows: [
					pdfRow("default", {
						header_config: HEADER_A,
						footer_config: FOOTER_A
					}),
					pdfRow("patient_bill", {
						enabled: false,
						header_config: HEADER_B,
						footer_config: FOOTER_B
					})
				],
				reportType: "patient_bill",
				header: null,
				footer: null
			},
			{
				name: "does not inherit from a disabled default row (inheriting type resolves to null)",
				rows: [
					pdfRow("default", {
						enabled: false,
						header_config: HEADER_A,
						footer_config: FOOTER_A
					}),
					pdfRow("patient_bill")
				],
				reportType: "patient_bill",
				header: null,
				footer: null
			},
			{
				name: "a type with its own override still resolves when default is disabled",
				rows: [
					pdfRow("default", {
						enabled: false,
						header_config: HEADER_A,
						footer_config: FOOTER_A
					}),
					pdfRow("patient_bill", {
						header_config: HEADER_B,
						footer_config: FOOTER_B
					})
				],
				reportType: "patient_bill",
				header: HEADER_B,
				footer: FOOTER_B
			},
			{
				name: "the default row resolves to its own configs",
				rows: [
					pdfRow("default", {
						header_config: HEADER_A,
						footer_config: FOOTER_A
					}),
					pdfRow("patient_bill", {
						header_config: HEADER_B,
						footer_config: FOOTER_B
					})
				],
				reportType: "default",
				header: HEADER_A,
				footer: FOOTER_A
			},
			{
				name: "a missing default row resolves inheriting types to null instead of throwing",
				rows: [pdfRow("patient_bill")],
				reportType: "patient_bill",
				header: null,
				footer: null
			},
			{
				name: "an unknown slug in the rows is tolerated and keeps its own override",
				rows: [
					pdfRow("totally_unknown_type", {
						header_config: HEADER_B,
						footer_config: FOOTER_B
					})
				],
				reportType: "totally_unknown_type",
				header: HEADER_B,
				footer: FOOTER_B
			},
			{
				name: "an unknown slug with null configs inherits the default like any other type",
				rows: [
					pdfRow("default", {
						header_config: HEADER_A,
						footer_config: FOOTER_A
					}),
					pdfRow("totally_unknown_type")
				],
				reportType: "totally_unknown_type",
				header: HEADER_A,
				footer: FOOTER_A
			}
		];

		for (const testCase of cases) {
			it(testCase.name, () => {
				const resolved = resolvePdfSettings(testCase.rows).find(
					(row) => row.report_type === testCase.reportType
				);
				expect(resolved).toBeDefined();
				expect(resolved!.header_config).toEqual(testCase.header);
				expect(resolved!.footer_config).toEqual(testCase.footer);
			});
		}

		it("preserves the enabled flag on resolved rows", () => {
			const resolved = resolvePdfSettings([
				pdfRow("patient_bill", { enabled: false })
			]);
			expect(resolved[0].enabled).toBeFalse();
		});

	});

	describe("toPublicFacilityRow (pure)", () => {
		const model = new FacilitySettingsModel();
		const logoUpdatedAt = new Date("2026-12-15T10:00:00.000Z");

		function facilityRow(
			overrides: Partial<FacilitySettingsRow> = {}
		): FacilitySettingsRow {
			return {
				facility_id: 1,
				name_en: "Al Amal Hospital",
				name_ar: null,
				phone: "0222222222",
				address: "Cairo, Egypt",
				tax_registration_no: "123-456-789",
				logo_path: "facility-logo.png",
				logo_updated_at: logoUpdatedAt,
				updated_at: logoUpdatedAt,
				updated_by: 1,
				...overrides
			};
		}

		it("maps a missing row to the all-null unconfigured shape", () => {
			const pub = model.toPublicFacilityRow(null);
			expect(pub).toEqual({
				facility_id: 1,
				name_en: null,
				name_ar: null,
				phone: null,
				address: null,
				tax_registration_no: null,
				has_logo: false,
				logo_updated_at: null
			});
			expect("logo_path" in pub).toBeFalse();
		});

		it("hides logo_path and exposes has_logo when a logo is stored", () => {
			const pub = model.toPublicFacilityRow(facilityRow());
			expect(pub.has_logo).toBeTrue();
			expect(pub.logo_updated_at).toBe(logoUpdatedAt);
			expect(pub.name_en).toBe("Al Amal Hospital");
			expect("logo_path" in pub).toBeFalse();
			expect(
				(pub as unknown as Record<string, unknown>).logo_path
			).toBeUndefined();
		});

		it("reports has_logo=false for a poisoned logo_path outside the allowlist", () => {
			const pub = model.toPublicFacilityRow(
				facilityRow({ logo_path: "../../secret.txt" })
			);
			expect(pub.has_logo).toBeFalse();
		});

		it("reports has_logo=false when logo_path is null", () => {
			const pub = model.toPublicFacilityRow(
				facilityRow({ logo_path: null, logo_updated_at: null })
			);
			expect(pub.has_logo).toBeFalse();
			expect(pub.logo_updated_at).toBeNull();
		});
	});

	describe("resolveFacilityLogoFile (pure)", () => {
		const uuidPng = "123e4567-e89b-42d3-a456-426614174000.png";
		const uuidJpg = "123e4567-e89b-42d3-a456-426614174000.jpg";

		it("accepts UUID .png/.jpg names with the matching content type", () => {
			const png = resolveFacilityLogoFile(uuidPng);
			expect(png).not.toBeNull();
			expect(png!.contentType).toBe("image/png");
			expect(png!.absPath.endsWith(uuidPng)).toBeTrue();

			const jpg = resolveFacilityLogoFile(uuidJpg);
			expect(jpg).not.toBeNull();
			expect(jpg!.contentType).toBe("image/jpeg");
			expect(jpg!.absPath.endsWith(uuidJpg)).toBeTrue();
		});

		it("still accepts the two legacy fixed names (case-insensitive)", () => {
			expect(resolveFacilityLogoFile("facility-logo.png")!.contentType).toBe(
				"image/png"
			);
			expect(resolveFacilityLogoFile("facility-logo.jpg")!.contentType).toBe(
				"image/jpeg"
			);
			expect(resolveFacilityLogoFile("FACILITY-LOGO.PNG")!.contentType).toBe(
				"image/png"
			);
		});

		it("rejects traversal, unsupported extensions, and empty names", () => {
			expect(resolveFacilityLogoFile("../../secret.txt")).toBeNull();
			expect(resolveFacilityLogoFile("facility-logo.gif")).toBeNull();
			expect(resolveFacilityLogoFile("")).toBeNull();
			expect(resolveFacilityLogoFile(null)).toBeNull();
			expect(resolveFacilityLogoFile(undefined)).toBeNull();
		});

		it("generateLogoFileName produces a UUID name with the given extension", () => {
			const pattern =
				/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg)$/;
			expect(generateLogoFileName("png")).toMatch(pattern);
			expect(generateLogoFileName("png").endsWith(".png")).toBeTrue();
			expect(generateLogoFileName("jpg")).toMatch(pattern);
			expect(generateLogoFileName("jpg").endsWith(".jpg")).toBeTrue();
			expect(generateLogoFileName("png")).not.toBe(generateLogoFileName("png"));
		});
	});

	describe("DB-backed upserts", () => {
		let model: FacilitySettingsModel;
		let data: TestData;

		beforeEach(async () => {
			model = new FacilitySettingsModel();
			await dbHelper.clearDatabase();
			data = await dbHelper.seedDatabase();
			await dbHelper.seedPdfReportSettings();
		});

		it("upsertFacilitySettings inserts the singleton, then updates it in place", async () => {
			expect(await model.getFacilitySettings()).toBeNull();

			const inserted = await model.upsertFacilitySettings(
				{ name_en: "Al Amal Hospital", phone: "0222222222" },
				data.users.admin.user_id
			);
			expect(inserted.facility_id).toBe(1);
			expect(inserted.name_en).toBe("Al Amal Hospital");
			expect(inserted.phone).toBe("0222222222");
			expect(inserted.name_ar).toBeNull();
			expect(inserted.updated_by).toBe(data.users.admin.user_id);

			const updated = await model.upsertFacilitySettings({
				phone: "0333333333"
			});
			expect(updated.phone).toBe("0333333333");
			// undefined = leave the column as-is
			expect(updated.name_en).toBe("Al Amal Hospital");

			const count = await query(
				"SELECT COUNT(*)::int AS count FROM FacilitySettings"
			);
			expect(count.rows[0].count).toBe(1);
		});

		it("treats a poisoned logo_path as not configured (getLogoMeta null)", async () => {
			await model.upsertFacilitySettings({ name_en: "Al Amal Hospital" });
			await query(
				"UPDATE FacilitySettings SET logo_path = '../../secret.txt', logo_updated_at = CURRENT_TIMESTAMP WHERE facility_id = 1;"
			);
			expect(await model.getLogoMeta()).toBeNull();
			const row = await model.getFacilitySettings();
			expect(model.toPublicFacilityRow(row).has_logo).toBeFalse();
		});

		it("upsertFacilitySettings treats an explicit null as clear", async () => {
			await model.upsertFacilitySettings({
				name_en: "Al Amal Hospital",
				phone: "0222222222"
			});

			const cleared = await model.upsertFacilitySettings({
				name_en: null
			});
			expect(cleared.name_en).toBeNull();
			expect(cleared.phone).toBe("0222222222");
		});

		it("getPdfReportSettings returns the 12 seeded rows (default + 11 slugs)", async () => {
			const rows = await model.getPdfReportSettings();
			expect(rows.length).toBe(REPORT_TYPES.length);
			for (const slug of REPORT_TYPES) {
				expect(rows.map((row) => row.report_type)).toContain(slug);
			}
			expect(
				rows.every(
					(row) =>
						row.enabled === true &&
						row.header_config === null &&
						row.footer_config === null
				)
			).toBeTrue();
		});

		it("upsertPdfReportSetting writes overrides, leaves undefined keys, and resets via explicit null", async () => {
			const overridden = await model.upsertPdfReportSetting(
				"patient_bill",
				{ header_config: HEADER_B, footer_config: FOOTER_B },
				data.users.admin.user_id
			);
			expect(overridden.header_config).toEqual(HEADER_B);
			expect(overridden.footer_config).toEqual(FOOTER_B);

			const enabledOnly = await model.upsertPdfReportSetting(
				"patient_bill",
				{ enabled: false }
			);
			expect(enabledOnly.enabled).toBeFalse();
			// undefined = leave unchanged
			expect(enabledOnly.header_config).toEqual(HEADER_B);
			expect(enabledOnly.footer_config).toEqual(FOOTER_B);

			const reset = await model.upsertPdfReportSetting("patient_bill", {
				header_config: null
			});
			expect(reset.header_config).toBeNull();
			expect(reset.footer_config).toEqual(FOOTER_B);
		});

		it("upsertPdfReportSetting inserts when the seeded row is absent", async () => {
			await query(
				"DELETE FROM PdfReportSettings WHERE report_type = 'vault_report'"
			);
			expect(await model.getPdfReportSetting("vault_report")).toBeNull();

			const inserted = await model.upsertPdfReportSetting("vault_report", {
				header_config: HEADER_A
			});
			expect(inserted.report_type).toBe("vault_report");
			expect(inserted.enabled).toBeTrue();
			expect(inserted.header_config).toEqual(HEADER_A);
			expect(inserted.footer_config).toBeNull();
		});
	});

	afterAll(async () => {
		await dbHelper.clearDatabase();
	});
});
