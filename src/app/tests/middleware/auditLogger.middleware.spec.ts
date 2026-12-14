import type { Request, Response } from "express";
import { auditLogger } from "../../middleware/auditLogger.middleware.js";
import AuditLogModel from "../../models/AuditLog.model.js";
import { dbHelper, TestData } from "../helpers/db.helper.js";

// DB-backed suite: auditLogger writes AuditLog rows (user_id from
// req.user), so these specs seed real users and assert real rows.
// Slice-7 Q5/Q6 fixes: unauthenticated requests soft-skip the write,
// and query strings are stripped before route matching.
(process.env.NODE_ENV === "test" ? describe : xdescribe)(
	"auditLogger middleware",
	() => {
		let insertedData: TestData;

		beforeEach(async () => {
			await dbHelper.clearDatabase();
			insertedData = await dbHelper.seedDatabase();
		});

		function makeReq(partial: Record<string, unknown>): Request {
			return {
				params: {},
				query: {},
				body: {},
				user: { userId: insertedData.users.admin.user_id },
				...partial
			} as unknown as Request;
		}

		async function run(req: Request) {
			const next = jasmine.createSpy("next");
			await auditLogger(
				req,
				{} as Response,
				next as unknown as Parameters<typeof auditLogger>[2]
			);
			return next;
		}

		it("should write an audit row for a known GET route and call next", async () => {
			const next = await run(
				makeReq({ method: "GET", originalUrl: "/api/patients" })
			);

			expect(next).toHaveBeenCalled();
			const rows = await AuditLogModel.getAllAuditLogs();
			expect(rows.length).toBe(1);
			expect(rows[0].username).toBe("admin");
			expect(rows[0].action_type).toBe("View");
			expect(rows[0].details.description).toBe("View all patients");
			expect(rows[0].details.url).toBe("/api/patients");
		});

		it("should substitute route params when matching the description", async () => {
			await run(
				makeReq({
					method: "GET",
					originalUrl: "/api/patients/123",
					params: { id: "123" }
				})
			);

			const rows = await AuditLogModel.getAllAuditLogs();
			expect(rows.length).toBe(1);
			expect(rows[0].details.description).toBe("View patient details");
			expect(rows[0].details.params).toEqual({ id: "123" });
		});

		it("should resolve the remove-service description via :activeServiceId (not Unknown)", async () => {
			await run(
				makeReq({
					method: "DELETE",
					originalUrl: "/api/patients/5/services/77",
					params: { id: "5", activeServiceId: "77" }
				})
			);

			const rows = await AuditLogModel.getAllAuditLogs();
			expect(rows.length).toBe(1);
			expect(rows[0].details.description).toBe(
				"Remove service from patient"
			);
		});

		it("should log POST actions as Create and capture the body", async () => {
			await run(
				makeReq({
					method: "POST",
					originalUrl: "/api/patients/7/admit",
					params: { id: "7" },
					body: { diagnosis: "probe" }
				})
			);

			const rows = await AuditLogModel.getAllAuditLogs();
			expect(rows.length).toBe(1);
			expect(rows[0].action_type).toBe("Create");
			expect(rows[0].details.description).toBe("Admit patient");
			expect(rows[0].details.body).toEqual({ diagnosis: "probe" });
		});

		it("should log Unknown for unmapped routes and still call next", async () => {
			const next = await run(
				makeReq({ method: "GET", originalUrl: "/api/unknown-thing" })
			);

			expect(next).toHaveBeenCalled();
			const rows = await AuditLogModel.getAllAuditLogs();
			expect(rows.length).toBe(1);
			expect(rows[0].details.description).toBe("Unknown");
		});

		it("should resolve the route description with a query string and still capture the query", async () => {
			await run(
				makeReq({
					method: "GET",
					originalUrl: "/api/patients/search?q=smith",
					query: { q: "smith" }
				})
			);

			const rows = await AuditLogModel.getAllAuditLogs();
			expect(rows.length).toBe(1);
			expect(rows[0].details.query).toEqual({ q: "smith" });
			expect(rows[0].details.description).toBe("Search patients");
			expect(rows[0].details.url).toBe("/api/patients/search?q=smith");
		});

		it("should wrap PATCH as Update with an Unknown description (empty PATCH map)", async () => {
			await run(
				makeReq({
					method: "PATCH",
					originalUrl: "/api/patients/9",
					params: { id: "9" }
				})
			);

			const rows = await AuditLogModel.getAllAuditLogs();
			expect(rows.length).toBe(1);
			expect(rows[0].action_type).toBe("Update");
			expect(rows[0].details.description).toBe("Unknown");
		});

		it("should pass through without writing an audit row when there is no authenticated user", async () => {
			const req = makeReq({
				method: "GET",
				originalUrl: "/api/patients"
			});
			delete (req as unknown as Record<string, unknown>).user;
			const next = jasmine.createSpy("next");

			await auditLogger(
				req,
				{} as Response,
				next as unknown as Parameters<typeof auditLogger>[2]
			);

			expect(next).toHaveBeenCalled();
			expect(await AuditLogModel.getAllAuditLogs()).toEqual([]);
		});
	}
);
