import { Request, Response } from "express";
import fs from "fs";
import path from "path";
import FacilitySettingsModel, {
	resolvePdfSettings
} from "../models/FacilitySettings.model.js";
import {
	facilitySettingsUpdateSchema,
	FooterConfig,
	pdfReportSettingsUpdateSchema,
	REPORT_TYPES,
	UpdatePdfReportSettingsDTO
} from "../utils/types/facility.js";
import {
	ensureUploadsDir,
	generateLogoFileName
} from "../utils/uploads.js";

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function isPng(buffer: Buffer): boolean {
	return PNG_SIGNATURE.every((byte, index) => buffer[index] === byte);
}

function isJpeg(buffer: Buffer): boolean {
	return (
		buffer.length >= 3 &&
		buffer[0] === 0xff &&
		buffer[1] === 0xd8 &&
		buffer[2] === 0xff
	);
}

function formatZodIssues(
	issues: { message: string }[]
): string {
	return issues.map((issue) => issue.message).join("; ");
}

function normalizeEtag(value: string): string {
	return value
		.trim()
		.replace(/^W\//, "")
		.replace(/^"(.*)"$/, "$1");
}

function ifNoneMatchMatches(
	header: string | string[] | undefined,
	etag: string
): boolean {
	if (!header) {
		return false;
	}

	const stored = normalizeEtag(etag);
	const values = Array.isArray(header) ? header : [header];
	return values.some((value) =>
		value.split(",").some((part) => normalizeEtag(part) === stored)
	);
}

export class FacilitySettingsController {
	async getSettings(_req: Request, res: Response) {
		try {
			const row = await FacilitySettingsModel.getFacilitySettings();
			res.json(FacilitySettingsModel.toPublicFacilityRow(row));
		} catch (error) {
			console.error("Error fetching facility settings:", error);
			res.status(500).json({ error: "Failed to fetch facility settings" });
		}
	}

	async updateSettings(req: Request, res: Response) {
		try {
			const parsed = facilitySettingsUpdateSchema.safeParse(req.body);
			if (!parsed.success) {
				res.status(400).json({
					error: `Invalid facility settings: ${formatZodIssues(parsed.error.issues)}`
				});
				return;
			}
			if (Object.keys(parsed.data).length === 0) {
				res.status(400).json({
					error: "Invalid facility settings: at least one field must be provided"
				});
				return;
			}

			const row = await FacilitySettingsModel.upsertFacilitySettings(
				parsed.data,
				req.user?.userId
			);
			res.json(FacilitySettingsModel.toPublicFacilityRow(row));
		} catch (error) {
			console.error("Error updating facility settings:", error);
			res.status(500).json({ error: "Failed to update facility settings" });
		}
	}

	async uploadLogo(req: Request, res: Response) {
		try {
			const file = req.file;
			if (!file || !file.buffer || file.buffer.length === 0) {
				res.status(400).json({ error: "No logo file provided" });
				return;
			}

			let fileName: string;
			if (isPng(file.buffer)) {
				fileName = generateLogoFileName("png");
			} else if (isJpeg(file.buffer)) {
				fileName = generateLogoFileName("jpg");
			} else {
				res.status(415).json({
					error: "Unsupported file type. Upload a PNG or JPG image."
				});
				return;
			}

			try {
				const uploadsDir = ensureUploadsDir();
				await fs.promises.writeFile(
					path.join(uploadsDir, fileName),
					file.buffer
				);
			} catch (writeError) {
				console.error("Error storing facility logo:", writeError);
				res.status(500).json({ error: "Failed to store logo" });
				return;
			}

			const row = await FacilitySettingsModel.setLogo(
				fileName,
				req.user?.userId
			);
			res.json({ has_logo: true, logo_updated_at: row.logo_updated_at });
		} catch (error) {
			console.error("Error uploading facility logo:", error);
			res.status(500).json({ error: "Failed to upload logo" });
		}
	}

	async deleteLogo(req: Request, res: Response) {
		try {
			await FacilitySettingsModel.clearLogo(req.user?.userId);
			res.status(204).send();
		} catch (error) {
			console.error("Error deleting facility logo:", error);
			res.status(500).json({ error: "Failed to delete logo" });
		}
	}

	async getLogo(req: Request, res: Response) {
		try {
			const meta = await FacilitySettingsModel.getLogoMeta();
			if (!meta) {
				res.status(404).json({ error: "No logo uploaded" });
				return;
			}

			const etag = `"${String(meta.logoUpdatedAt.getTime())}"`;

			res.set("ETag", etag);
			res.set("Cache-Control", "private, max-age=60, must-revalidate");
			res.set("Content-Type", meta.contentType);
			res.set("X-Content-Type-Options", "nosniff");
			res.set("Content-Disposition", "inline");

			if (ifNoneMatchMatches(req.headers["if-none-match"], etag)) {
				res.status(304).end();
				return;
			}

			// {root} form: an absolute Windows path 404s in Express 5 sendFile
			// (see app.ts). etag/cacheControl stay off so `send` does not
			// overwrite the headers set above.
			res.sendFile(path.basename(meta.logoPath), {
				root: path.dirname(meta.logoPath),
				etag: false,
				cacheControl: false
			});
		} catch (error) {
			console.error("Error fetching facility logo:", error);
			res.status(500).json({ error: "Failed to fetch logo" });
		}
	}

	async getPdfSettings(_req: Request, res: Response) {
		try {
			const [facilityRow, rows] = await Promise.all([
				FacilitySettingsModel.getFacilitySettings(),
				FacilitySettingsModel.getPdfReportSettings()
			]);
			res.json({
				facility: FacilitySettingsModel.toPublicFacilityRow(facilityRow),
				reports: resolvePdfSettings(rows)
			});
		} catch (error) {
			console.error("Error fetching PDF report settings:", error);
			res.status(500).json({ error: "Failed to fetch PDF report settings" });
		}
	}

	async updatePdfReportSetting(req: Request, res: Response) {
		try {
			const reportType = req.params.report_type;
			if (!(REPORT_TYPES as readonly string[]).includes(reportType)) {
				res.status(404).json({ error: "Unknown report type" });
				return;
			}

			const parsed = pdfReportSettingsUpdateSchema.safeParse(req.body);
			if (!parsed.success) {
				res.status(400).json({
					error: `Invalid pdf settings: ${formatZodIssues(parsed.error.issues)}`
				});
				return;
			}

			// zod infers footer zone `name_title` as optional; the DTO requires
			// it present (nullable), so normalize a missing value to null.
			const footerConfig = parsed.data.footer_config;
			// Preserve explicit null (inherit) vs absent (leave unchanged)
			// before the narrowing below; TS does not narrow the else branch.
			let footerConfigDto: FooterConfig | null | undefined =
				footerConfig === null ? null : undefined;
			if (footerConfig) {
				footerConfigDto = {
					zones: footerConfig.zones.map((zone) => ({
						position: zone.position,
						wording: zone.wording,
						show_signature_line: zone.show_signature_line,
						name_title: zone.name_title ?? null,
						show_date: zone.show_date
					})),
					// Preserve absent vs explicit null: absent stays omitted
					// so configs written before font_size existed are unchanged.
					...(footerConfig.font_size !== undefined
						? { font_size: footerConfig.font_size }
						: {})
				};
			}
			const dto: UpdatePdfReportSettingsDTO = {
				enabled: parsed.data.enabled,
				header_config: parsed.data.header_config,
				footer_config: footerConfigDto
			};

			const row = await FacilitySettingsModel.upsertPdfReportSetting(
				reportType,
				dto,
				req.user?.userId
			);
			res.json({
				report_type: row.report_type,
				enabled: row.enabled,
				header_config: row.header_config,
				footer_config: row.footer_config
			});
		} catch (error) {
			console.error("Error updating PDF report setting:", error);
			res.status(500).json({ error: "Failed to update PDF report settings" });
		}
	}
}

export default new FacilitySettingsController();
