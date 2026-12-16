import fs from "fs";
import os from "os";
import path from "path";
import jwt from "jsonwebtoken";
import request from "supertest";
import { createApp } from "../../app.js";
import FacilitySettingsModel from "../../models/FacilitySettings.model.js";
import { dbHelper, TestData } from "../helpers/db.helper.js";

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const UUID_LOGO_PATTERN =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg)$/;

function pngBuffer(size = 128): Buffer {
	const buffer = Buffer.alloc(size);
	PNG_MAGIC.forEach((byte, index) => {
		buffer[index] = byte;
	});
	return buffer;
}

function footerZone(position: string, wording = "") {
	return {
		position,
		wording,
		show_signature_line: false,
		name_title: null,
		show_date: false
	};
}

function footerConfig(wording: string) {
	return {
		zones: [
			footerZone("left", wording),
			footerZone("center", wording),
			footerZone("right", wording)
		]
	};
}

const DEFAULT_HEADER = {
	show_logo: true,
	show_name: true,
	show_facility_info: true
};
const BILL_HEADER = {
	show_logo: false,
	show_name: true,
	show_facility_info: false
};

(process.env.NODE_ENV === "test" ? describe : xdescribe)(
	"Facility routes e2e",
	() => {
		const app = createApp();
		let data: TestData;
		let adminToken: string;
		let settingsToken: string;
		let plainToken: string;
		let uploadsDir: string;
		let previousUploadsDir: string | undefined;

		const sign = (
			userId: number,
			username: string,
			role: string,
			permissions: string[]
		) =>
			jwt.sign(
				{ userId, username, role, permissions },
				process.env.JWT_SECRET || "your-secret-key"
			);

		beforeAll(() => {
			// getUploadsDir() reads UPLOADS_DIR lazily per call, so
			// pointing it at a scratch dir here isolates the logo
			// lifecycle from any real uploads directory.
			previousUploadsDir = process.env.UPLOADS_DIR;
			uploadsDir = fs.mkdtempSync(path.join(os.tmpdir(), "hms-facility-"));
			process.env.UPLOADS_DIR = uploadsDir;
		});

		afterAll(async () => {
			if (previousUploadsDir === undefined) {
				delete process.env.UPLOADS_DIR;
			} else {
				process.env.UPLOADS_DIR = previousUploadsDir;
			}
			fs.rmSync(uploadsDir, { recursive: true, force: true });
			await dbHelper.clearDatabase();
		});

		beforeEach(async () => {
			await dbHelper.clearDatabase();
			data = await dbHelper.seedDatabase();
			await dbHelper.seedPdfReportSettings();
			adminToken = sign(data.users.admin.user_id, "admin", "Admin", []);
			settingsToken = sign(data.users.user.user_id, "user", "User", [
				"manage_settings"
			]);
			plainToken = sign(data.users.user.user_id, "user", "User", []);

			fs.rmSync(uploadsDir, { recursive: true, force: true });
			fs.mkdirSync(uploadsDir, { recursive: true });
		});

		const as = (token: string) => (req: request.Test) =>
			req.set("Authorization", `Bearer ${token}`);
		const admin = (req: request.Test) => as(adminToken)(req);
		const settingsMgr = (req: request.Test) => as(settingsToken)(req);
		const plain = (req: request.Test) => as(plainToken)(req);

		describe("authentication and permissions", () => {
			it("returns 401 for every endpoint without a token", async () => {
				const attempts: request.Test[] = [
					request(app).get("/api/facility/settings"),
					request(app)
						.put("/api/facility/settings")
						.send({ name_en: "Nope" }),
					request(app).get("/api/facility/pdf-settings"),
					request(app)
						.put("/api/facility/pdf-settings/patient_bill")
						.send({ enabled: true }),
					request(app).post("/api/facility/logo").field("note", "x"),
					request(app).delete("/api/facility/logo"),
					request(app).get("/api/facility/logo")
				];
				for (const attempt of attempts) {
					const res = await attempt;
					expect(res.status).toBe(401);
				}
			});

			it("returns 403 for a non-privileged user without manage_settings on all four write endpoints", async () => {
				const putSettings = await plain(
					request(app)
						.put("/api/facility/settings")
						.send({ name_en: "Denied" })
				);
				expect(putSettings.status).toBe(403);

				const putPdf = await plain(
					request(app)
						.put("/api/facility/pdf-settings/patient_bill")
						.send({ enabled: true })
				);
				expect(putPdf.status).toBe(403);

				const postLogo = await plain(
					request(app)
						.post("/api/facility/logo")
						.attach("logo", pngBuffer(), "logo.png")
				);
				expect(postLogo.status).toBe(403);

				const deleteLogo = await plain(
					request(app).delete("/api/facility/logo")
				);
				expect(deleteLogo.status).toBe(403);
			});
		});

		describe("PUT /settings", () => {
			it("trims strings, returns the public shape, and is readable by any authenticated user", async () => {
				const res = await settingsMgr(
					request(app)
						.put("/api/facility/settings")
						.send({
							name_en: "  Al Amal Hospital  ",
							name_ar: "  مستشفى الأمل  ",
							phone: "  0222222222  ",
							address: "  Cairo, Egypt  ",
							tax_registration_no: "  123-456-789  "
						})
				);
				expect(res.status).toBe(200);
				expect(res.body.name_en).toBe("Al Amal Hospital");
				expect(res.body.name_ar).toBe("مستشفى الأمل");
				expect(res.body.phone).toBe("0222222222");
				expect(res.body.address).toBe("Cairo, Egypt");
				expect(res.body.tax_registration_no).toBe("123-456-789");
				expect(res.body.has_logo).toBeFalse();
				expect("logo_path" in res.body).toBeFalse();

				const fetched = await plain(
					request(app).get("/api/facility/settings")
				);
				expect(fetched.status).toBe(200);
				expect(fetched.body.name_en).toBe("Al Amal Hospital");
			});

			it("returns 400 for unknown keys, over-length strings, and an empty body", async () => {
				const unknownKey = await admin(
					request(app)
						.put("/api/facility/settings")
						.send({ name_en: "Al Amal", bogus_field: "x" })
				);
				expect(unknownKey.status).toBe(400);
				expect(unknownKey.body.error).toContain(
					"Invalid facility settings"
				);

				const overLength = await admin(
					request(app)
						.put("/api/facility/settings")
						.send({ name_en: "a".repeat(256) })
				);
				expect(overLength.status).toBe(400);
				expect(overLength.body.error).toContain(
					"Invalid facility settings"
				);

				const empty = await admin(
					request(app).put("/api/facility/settings").send({})
				);
				expect(empty.status).toBe(400);
				expect(empty.body.error).toContain("Invalid facility settings");

				const fetched = await admin(
					request(app).get("/api/facility/settings")
				);
				expect(fetched.body.name_en).toBeNull();
			});
		});

		describe("PUT /pdf-settings/:report_type", () => {
			it("writes the default row, per-type overrides, explicit-null reset inheritance, and the enabled kill switch", async () => {
				const defaultRes = await admin(
					request(app)
						.put("/api/facility/pdf-settings/default")
						.send({
							header_config: DEFAULT_HEADER,
							footer_config: footerConfig("default footer")
						})
				);
				expect(defaultRes.status).toBe(200);
				expect(defaultRes.body.report_type).toBe("default");
				expect(defaultRes.body.header_config).toEqual(DEFAULT_HEADER);

				const overrideRes = await admin(
					request(app)
						.put("/api/facility/pdf-settings/patient_bill")
						.send({
							enabled: true,
							header_config: BILL_HEADER,
							footer_config: footerConfig("bill footer")
						})
				);
				expect(overrideRes.status).toBe(200);
				expect(overrideRes.body.report_type).toBe("patient_bill");
				expect(overrideRes.body.header_config).toEqual(BILL_HEADER);
				expect(overrideRes.body.footer_config).toEqual(
					footerConfig("bill footer")
				);

				let resolved = await admin(
					request(app).get("/api/facility/pdf-settings")
				);
				expect(resolved.status).toBe(200);
				expect(resolved.body.facility.has_logo).toBeFalse();
				let bill = resolved.body.reports.find(
					(row: { report_type: string }) =>
						row.report_type === "patient_bill"
				);
				expect(bill.header_config).toEqual(BILL_HEADER);

				// Explicit nulls reset the type to inheriting the default.
				const resetRes = await admin(
					request(app)
						.put("/api/facility/pdf-settings/patient_bill")
						.send({ header_config: null, footer_config: null })
				);
				expect(resetRes.status).toBe(200);
				expect(resetRes.body.header_config).toBeNull();
				expect(resetRes.body.footer_config).toBeNull();

				resolved = await admin(
					request(app).get("/api/facility/pdf-settings")
				);
				bill = resolved.body.reports.find(
					(row: { report_type: string }) =>
						row.report_type === "patient_bill"
				);
				expect(bill.header_config).toEqual(DEFAULT_HEADER);
				expect(bill.footer_config).toEqual(
					footerConfig("default footer")
				);

				// enabled:false forces the legacy (null) chrome on GET.
				const disabledRes = await admin(
					request(app)
						.put("/api/facility/pdf-settings/patient_bill")
						.send({ enabled: false, header_config: BILL_HEADER })
				);
				expect(disabledRes.status).toBe(200);
				resolved = await admin(
					request(app).get("/api/facility/pdf-settings")
				);
				bill = resolved.body.reports.find(
					(row: { report_type: string }) =>
						row.report_type === "patient_bill"
				);
				expect(bill.header_config).toBeNull();
				expect(bill.footer_config).toBeNull();
			});

			it("returns 400 for a 2-zone footer, duplicate zone positions, an invalid position, and unknown keys", async () => {
				const badBodies = [
					{
						footer_config: {
							zones: [footerZone("left"), footerZone("center")]
						}
					},
					{
						footer_config: {
							zones: [
								footerZone("left"),
								footerZone("left"),
								footerZone("right")
							]
						}
					},
					{
						footer_config: {
							zones: [
								footerZone("left"),
								footerZone("middle"),
								footerZone("right")
							]
						}
					},
					{
						header_config: { ...BILL_HEADER, bogus_key: true }
					}
				];
				for (const body of badBodies) {
					const res = await admin(
						request(app)
							.put("/api/facility/pdf-settings/patient_bill")
							.send(body)
					);
					expect(res.status).toBe(400);
					expect(res.body.error).toContain("Invalid pdf settings");
				}
			});

			it("accepts font_size in header and footer configs (round-trips) and rejects out-of-range values", async () => {
				const res = await admin(
					request(app)
						.put("/api/facility/pdf-settings/patient_bill")
						.send({
							enabled: true,
							header_config: { ...DEFAULT_HEADER, font_size: 14 },
							footer_config: {
								...footerConfig("font footer"),
								font_size: 14
							}
						})
				);
				expect(res.status).toBe(200);
				expect(res.body.header_config.font_size).toBe(14);
				expect(res.body.footer_config.font_size).toBe(14);

				const resolved = await admin(
					request(app).get("/api/facility/pdf-settings")
				);
				expect(resolved.status).toBe(200);
				const bill = resolved.body.reports.find(
					(row: { report_type: string }) =>
						row.report_type === "patient_bill"
				);
				expect(bill.header_config.font_size).toBe(14);
				expect(bill.footer_config.font_size).toBe(14);

				const badBodies = [
					{
						header_config: { ...DEFAULT_HEADER, font_size: 5 }
					},
					{
						header_config: { ...DEFAULT_HEADER, font_size: 25 }
					},
					{
						footer_config: {
							...footerConfig("font footer"),
							font_size: 5
						}
					},
					{
						footer_config: {
							...footerConfig("font footer"),
							font_size: 25
						}
					}
				];
				for (const body of badBodies) {
					const bad = await admin(
						request(app)
							.put("/api/facility/pdf-settings/patient_bill")
							.send(body)
					);
					expect(bad.status).toBe(400);
					expect(bad.body.error).toContain("Invalid pdf settings");
				}
			});

			it("returns 404 for an unknown report type slug", async () => {
				const res = await admin(
					request(app)
						.put("/api/facility/pdf-settings/not_a_report")
						.send({ enabled: true })
				);
				expect(res.status).toBe(404);
				expect(res.body.error).toBe("Unknown report type");
			});
		});

		describe("logo lifecycle", () => {
			it("POST /logo rejects no file (400), a text file (415), and a >5 MB file (413)", async () => {
				const noFile = await settingsMgr(
					request(app)
						.post("/api/facility/logo")
						.field("note", "no file attached")
				);
				expect(noFile.status).toBe(400);
				expect(noFile.body.error).toBe("No logo file provided");

				const textFile = await settingsMgr(
					request(app)
						.post("/api/facility/logo")
						.attach(
							"logo",
							Buffer.from("this is not an image", "utf8"),
							"notes.txt"
						)
				);
				expect(textFile.status).toBe(415);
				expect(textFile.body.error).toContain("Unsupported file type");

				const oversized = pngBuffer(5 * 1024 * 1024 + 1);
				const tooLarge = await settingsMgr(
					request(app)
						.post("/api/facility/logo")
						.attach("logo", oversized, "big.png")
				);
				expect(tooLarge.status).toBe(413);
				expect(tooLarge.body.error).toBe("Logo exceeds the 5 MB limit");

				const fetched = await admin(request(app).get("/api/facility/logo"));
				expect(fetched.status).toBe(404);
			});

			it("POST /logo stores a PNG (200); GET serves it with an ETag and answers 304 to If-None-Match", async () => {
				const png = pngBuffer(256);
				const uploaded = await settingsMgr(
					request(app)
						.post("/api/facility/logo")
						.attach("logo", png, "logo.png")
				);
				expect(uploaded.status).toBe(200);
				expect(uploaded.body.has_logo).toBeTrue();
				expect(uploaded.body.logo_updated_at).toBeTruthy();
				const stored = await FacilitySettingsModel.getFacilitySettings();
				expect(stored?.logo_path ?? "").toMatch(UUID_LOGO_PATTERN);
				expect(
					fs.existsSync(path.join(uploadsDir, stored!.logo_path!))
				).toBeTrue();

				const fetched = await plain(request(app).get("/api/facility/logo"));
				expect(fetched.status).toBe(200);
				expect(fetched.headers["content-type"]).toContain("image/png");
				expect(fetched.headers["content-length"]).toBe(
					String(png.length)
				);
				const etag = fetched.headers.etag;
				expect(etag).toBeTruthy();

				const cached = await plain(
					request(app)
						.get("/api/facility/logo")
						.set("If-None-Match", etag as string)
				);
				expect(cached.status).toBe(304);
			});

			it("second POST /logo replaces the UUID file, leaving exactly one logo on disk", async () => {
				const first = await settingsMgr(
					request(app)
						.post("/api/facility/logo")
						.attach("logo", pngBuffer(128), "logo.png")
				);
				expect(first.status).toBe(200);
				const firstName = (await FacilitySettingsModel.getFacilitySettings())
					?.logo_path;
				expect(firstName ?? "").toMatch(UUID_LOGO_PATTERN);
				expect(fs.existsSync(path.join(uploadsDir, firstName!))).toBeTrue();

				const second = await settingsMgr(
					request(app)
						.post("/api/facility/logo")
						.attach("logo", pngBuffer(256), "logo.png")
				);
				expect(second.status).toBe(200);
				const secondName = (
					await FacilitySettingsModel.getFacilitySettings()
				)?.logo_path;
				expect(secondName ?? "").toMatch(UUID_LOGO_PATTERN);
				expect(secondName).not.toBe(firstName);
				expect(fs.existsSync(path.join(uploadsDir, firstName!))).toBeFalse();
				expect(fs.existsSync(path.join(uploadsDir, secondName!))).toBeTrue();
				expect(fs.readdirSync(uploadsDir)).toEqual([secondName]);
			});

			it("GET /logo returns 404 'No logo uploaded' when unset", async () => {
				const res = await admin(request(app).get("/api/facility/logo"));
				expect(res.status).toBe(404);
				expect(res.body.error).toBe("No logo uploaded");
			});

			it("DELETE /logo is 204, unlinks the file, and makes subsequent GETs 404 (repeat DELETE still 204)", async () => {
				const uploaded = await admin(
					request(app)
						.post("/api/facility/logo")
						.attach("logo", pngBuffer(), "logo.png")
				);
				expect(uploaded.status).toBe(200);
				const storedName = (await FacilitySettingsModel.getFacilitySettings())
					?.logo_path;
				expect(storedName ?? "").toMatch(UUID_LOGO_PATTERN);
				expect(fs.existsSync(path.join(uploadsDir, storedName!))).toBeTrue();

				const deleted = await admin(
					request(app).delete("/api/facility/logo")
				);
				expect(deleted.status).toBe(204);
				expect(fs.existsSync(path.join(uploadsDir, storedName!))).toBeFalse();
				expect(fs.readdirSync(uploadsDir)).toEqual([]);

				const fetched = await admin(request(app).get("/api/facility/logo"));
				expect(fetched.status).toBe(404);
				expect(fetched.body.error).toBe("No logo uploaded");

				const deletedAgain = await admin(
					request(app).delete("/api/facility/logo")
				);
				expect(deletedAgain.status).toBe(204);
			});
		});
	}
);
