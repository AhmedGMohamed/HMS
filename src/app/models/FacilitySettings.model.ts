import fs from "fs";
import { query } from "./database/connection.js";
import { resolveFacilityLogoFile } from "../utils/uploads.js";
import {
	FacilitySettingsPublic,
	FacilitySettingsRow,
	PdfReportSettingsRow,
	ResolvedPdfReportSetting,
	UpdateFacilitySettingsDTO,
	UpdatePdfReportSettingsDTO
} from "../utils/types/facility.js";

// Resolution semantics (plan §2.3), implemented once here:
//   if (!typeRow.enabled)   -> { header: null, footer: null }  (kill switch)
//   header = typeRow.header_config ?? (defaultRow.enabled ? defaultRow.header_config : null)
//   footer = typeRow.footer_config ?? (defaultRow.enabled ? defaultRow.footer_config : null)
// An inheriting type never inherits from a disabled default row.
// Exported as a pure function so jasmine tests target it directly.
export function resolvePdfSettings(
	rows: PdfReportSettingsRow[]
): ResolvedPdfReportSetting[] {
	const defaultRow = rows.find((row) => row.report_type === "default");

	return rows.map((row) => {
		if (!row.enabled) {
			return {
				report_type: row.report_type,
				enabled: row.enabled,
				header_config: null,
				footer_config: null
			};
		}

		const defaultHeader = defaultRow?.enabled
			? defaultRow.header_config
			: null;
		const defaultFooter = defaultRow?.enabled
			? defaultRow.footer_config
			: null;

		return {
			report_type: row.report_type,
			enabled: row.enabled,
			header_config: row.header_config ?? defaultHeader ?? null,
			footer_config: row.footer_config ?? defaultFooter ?? null
		};
	});
}

// Serialize setLogo/clearLogo so a concurrent replace/delete cannot
// unlink a freshly written file or race the previous-path lookup.
let logoOpQueue: Promise<void> = Promise.resolve();

function enqueueLogoOp<T>(op: () => Promise<T>): Promise<T> {
	const result = logoOpQueue.then(op);
	logoOpQueue = result.then(
		() => undefined,
		() => undefined
	);
	return result;
}

const FACILITY_TEXT_FIELDS = [
	"name_en",
	"name_ar",
	"phone",
	"address",
	"tax_registration_no"
] as const;

export class FacilitySettingsModel {
	async getFacilitySettings(): Promise<FacilitySettingsRow | null> {
		const result = await query(
			"SELECT * FROM FacilitySettings WHERE facility_id = 1;"
		);
		return result.rows[0] ?? null;
	}

	// Only provided keys are written: `undefined` leaves the column as-is,
	// an explicit `null` clears it.
	async upsertFacilitySettings(
		dto: UpdateFacilitySettingsDTO,
		updatedBy?: number | null
	): Promise<FacilitySettingsRow> {
		const providedKeys = FACILITY_TEXT_FIELDS.filter(
			(key) => dto[key] !== undefined
		);

		const columns: string[] = ["facility_id", ...providedKeys];
		const values: unknown[] = [1, ...providedKeys.map((key) => dto[key])];
		const updateSets: string[] = providedKeys.map(
			(key) => `${key} = EXCLUDED.${key}`
		);

		if (updatedBy !== undefined) {
			columns.push("updated_by");
			values.push(updatedBy);
			updateSets.push("updated_by = EXCLUDED.updated_by");
		}

		updateSets.push("updated_at = CURRENT_TIMESTAMP");

		const placeholders = columns.map((_, i) => `$${i + 1}`).join(", ");
		const sql = `
			INSERT INTO FacilitySettings (${columns.join(", ")})
			VALUES (${placeholders})
			ON CONFLICT (facility_id) DO UPDATE SET ${updateSets.join(", ")}
			RETURNING *;
		`;

		const result = await query(sql, values);
		return result.rows[0];
	}

	async getPdfReportSettings(): Promise<PdfReportSettingsRow[]> {
		const result = await query("SELECT * FROM PdfReportSettings;");
		return result.rows;
	}

	async getPdfReportSetting(
		reportType: string
	): Promise<PdfReportSettingsRow | null> {
		const result = await query(
			"SELECT * FROM PdfReportSettings WHERE report_type = $1;",
			[reportType]
		);
		return result.rows[0] ?? null;
	}

	// provided keys only; `undefined` = leave, explicit `null` = inherit.
	async upsertPdfReportSetting(
		reportType: string,
		dto: UpdatePdfReportSettingsDTO,
		updatedBy?: number | null
	): Promise<PdfReportSettingsRow> {
		const columns: string[] = ["report_type"];
		const values: unknown[] = [reportType];
		const updateSets: string[] = [];

		if (dto.enabled !== undefined) {
			columns.push("enabled");
			values.push(dto.enabled);
			updateSets.push("enabled = EXCLUDED.enabled");
		}
		if (dto.header_config !== undefined) {
			columns.push("header_config");
			values.push(
				dto.header_config === null
					? null
					: JSON.stringify(dto.header_config)
			);
			updateSets.push("header_config = EXCLUDED.header_config");
		}
		if (dto.footer_config !== undefined) {
			columns.push("footer_config");
			values.push(
				dto.footer_config === null
					? null
					: JSON.stringify(dto.footer_config)
			);
			updateSets.push("footer_config = EXCLUDED.footer_config");
		}
		if (updatedBy !== undefined) {
			columns.push("updated_by");
			values.push(updatedBy);
			updateSets.push("updated_by = EXCLUDED.updated_by");
		}

		updateSets.push("updated_at = CURRENT_TIMESTAMP");

		const placeholders = columns.map((_, i) => `$${i + 1}`).join(", ");
		const sql = `
			INSERT INTO PdfReportSettings (${columns.join(", ")})
			VALUES (${placeholders})
			ON CONFLICT (report_type) DO UPDATE SET ${updateSets.join(", ")}
			RETURNING *;
		`;

		const result = await query(sql, values);
		return result.rows[0];
	}

	// Strips logo_path (never leaves the server), adds has_logo. A missing
	// row yields the all-null "unconfigured" public shape (plan §4).
	toPublicFacilityRow(
		row: FacilitySettingsRow | null
	): FacilitySettingsPublic {
		if (!row) {
			return {
				facility_id: 1,
				name_en: null,
				name_ar: null,
				phone: null,
				address: null,
				tax_registration_no: null,
				has_logo: false,
				logo_updated_at: null
			};
		}

		return {
			facility_id: row.facility_id,
			name_en: row.name_en,
			name_ar: row.name_ar,
			phone: row.phone,
			address: row.address,
			tax_registration_no: row.tax_registration_no,
			has_logo: resolveFacilityLogoFile(row.logo_path) !== null,
			logo_updated_at: row.logo_updated_at
		};
	}

	// Resolves the stored file name against the uploads dir and verifies
	// the file still exists; a vanished file reads as "no logo" (self-heal).
	async getLogoMeta(): Promise<{
		logoPath: string;
		contentType: string;
		logoUpdatedAt: Date;
	} | null> {
		const row = await this.getFacilitySettings();
		const resolved = resolveFacilityLogoFile(row?.logo_path);
		if (!resolved) {
			return null;
		}

		if (!fs.existsSync(resolved.absPath)) {
			return null;
		}

		return {
			logoPath: resolved.absPath,
			contentType: resolved.contentType,
			logoUpdatedAt: row!.logo_updated_at ?? new Date(0)
		};
	}

	async setLogo(
		fileName: string,
		updatedBy?: number | null
	): Promise<FacilitySettingsRow> {
		return enqueueLogoOp(() => this.setLogoInternal(fileName, updatedBy));
	}

	private async setLogoInternal(
		fileName: string,
		updatedBy?: number | null
	): Promise<FacilitySettingsRow> {
		const previous = await this.getFacilitySettings();

		const columns: string[] = ["facility_id", "logo_path"];
		const values: unknown[] = [1, fileName];
		const updateSets: string[] = [
			"logo_path = EXCLUDED.logo_path",
			"logo_updated_at = CURRENT_TIMESTAMP"
		];

		if (updatedBy !== undefined) {
			columns.push("updated_by");
			values.push(updatedBy);
			updateSets.push("updated_by = EXCLUDED.updated_by");
		}

		updateSets.push("updated_at = CURRENT_TIMESTAMP");

		const placeholders = columns.map((_, i) => `$${i + 1}`).join(", ");
		const sql = `
			INSERT INTO FacilitySettings (${columns.join(", ")}, logo_updated_at)
			VALUES (${placeholders}, CURRENT_TIMESTAMP)
			ON CONFLICT (facility_id) DO UPDATE SET ${updateSets.join(", ")}
			RETURNING *;
		`;

		const result = await query(sql, values);

		// Previous logo (UUID replaces, incl. the old stale-extension case
		// of e.g. PNG replaced by JPG): best-effort unlink so replaces
		// don't accumulate orphaned files.
		const previousFile = resolveFacilityLogoFile(previous?.logo_path);
		if (previousFile && previous?.logo_path !== fileName) {
			try {
				fs.unlinkSync(previousFile.absPath);
			} catch {
				// best-effort: a missing file is not an error
			}
		}

		return result.rows[0];
	}

	async clearLogo(updatedBy?: number | null): Promise<void> {
		return enqueueLogoOp(() => this.clearLogoInternal(updatedBy));
	}

	private async clearLogoInternal(
		updatedBy?: number | null
	): Promise<void> {
		const previous = await this.getFacilitySettings();

		const updateSets: string[] = [
			"logo_path = NULL",
			"logo_updated_at = NULL",
			"updated_at = CURRENT_TIMESTAMP"
		];
		const values: unknown[] = [];

		if (updatedBy !== undefined) {
			values.push(updatedBy);
			updateSets.push(`updated_by = $${values.length}`);
		}

		await query(
			`UPDATE FacilitySettings SET ${updateSets.join(", ")} WHERE facility_id = 1;`,
			values
		);

		const previousFile = resolveFacilityLogoFile(previous?.logo_path);
		if (previousFile) {
			try {
				fs.unlinkSync(previousFile.absPath);
			} catch {
				// best-effort: a missing file is not an error
			}
		}
	}
}

export default new FacilitySettingsModel();
