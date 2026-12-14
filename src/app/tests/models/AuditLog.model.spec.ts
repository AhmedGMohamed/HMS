import auditLogModel from "../../models/AuditLog.model.js";
import { dbHelper, TestData } from "../helpers/db.helper.js";

// DB-backed suite. (Slice 4 adjudication candidates for
// getAuditLogsByUserId ambiguity and empty-update SQL were fixed in
// Slice 5 C1 and are covered below.)
(process.env.NODE_ENV === "test" ? describe : xdescribe)("AuditLogModel", () => {
	let insertedData: TestData;

	beforeEach(async () => {
		await dbHelper.clearDatabase();
		insertedData = await dbHelper.seedDatabase();
	});

	async function seedTwoLogs() {
		const login = await auditLogModel.createAuditLog({
			user_id: insertedData.users.admin.user_id,
			action_type: "login",
			details: { url: "/login", description: "ok" }
		});
		const logout = await auditLogModel.createAuditLog({
			user_id: insertedData.users.user.user_id,
			action_type: "logout",
			details: null
		});
		return { login, logout };
	}

	describe("createAuditLog", () => {
		it("should persist and return the created log row", async () => {
			const created = await auditLogModel.createAuditLog({
				user_id: insertedData.users.admin.user_id,
				action_type: "login",
				details: { url: "/login", description: "ok" }
			});

			expect(created.log_id).toBeGreaterThan(0);
			expect(created.user_id).toBe(insertedData.users.admin.user_id);
			expect(created.action_type).toBe("login");
			expect(created.details).toEqual(
				jasmine.objectContaining({ url: "/login", description: "ok" })
			);
			expect(created.timestamp).toBeDefined();
		});
	});

	describe("getAllAuditLogs", () => {
		it("should return logs joined with usernames", async () => {
			await seedTwoLogs();

			const rows = await auditLogModel.getAllAuditLogs();
			expect(rows.length).toBe(2);
			const byAction = new Map(rows.map((r) => [r.action_type, r]));
			expect(byAction.get("login")!.username).toBe("admin");
			expect(byAction.get("logout")!.username).toBe("user");
		});
	});

	describe("getAuditLogById", () => {
		it("should return a log with username and undefined for unknown ids", async () => {
			const { logout } = await seedTwoLogs();

			const row = await auditLogModel.getAuditLogById(logout.log_id);
			expect(row.log_id).toBe(logout.log_id);
			expect(row.action_type).toBe("logout");
			expect(row.username).toBe("user");

			expect(await auditLogModel.getAuditLogById(999999)).toBeUndefined();
		});
	});

	describe("updateAuditLog", () => {
		it("should update provided fields and persist them", async () => {
			const { logout } = await seedTwoLogs();

			const updated = await auditLogModel.updateAuditLog({
				log_id: logout.log_id,
				action_type: "signout",
				details: { url: "/signout", description: "timeout" }
			});
			expect(updated.action_type).toBe("signout");
			expect(updated.details).toEqual(
				jasmine.objectContaining({
					url: "/signout",
					description: "timeout"
				})
			);

			const persisted = await auditLogModel.getAuditLogById(logout.log_id);
			expect(persisted.action_type).toBe("signout");
		});

		it("should return the current row unchanged for an empty update", async () => {
			const { logout } = await seedTwoLogs();

			const result = await auditLogModel.updateAuditLog({
				log_id: logout.log_id
			});

			expect(result.log_id).toBe(logout.log_id);
			expect(result.action_type).toBe("logout");
			const persisted = await auditLogModel.getAuditLogById(logout.log_id);
			expect(persisted.action_type).toBe("logout");
		});
	});

	describe("getAuditLogsByUserId", () => {
		it("should return only the given user's logs with usernames joined", async () => {
			await seedTwoLogs();

			const adminLogs = await auditLogModel.getAuditLogsByUserId(
				insertedData.users.admin.user_id
			);
			expect(adminLogs.length).toBe(1);
			expect(adminLogs[0].action_type).toBe("login");
			expect(adminLogs[0].username).toBe("admin");

			const userLogs = await auditLogModel.getAuditLogsByUserId(
				insertedData.users.user.user_id
			);
			expect(userLogs.length).toBe(1);
			expect(userLogs[0].username).toBe("user");
		});

		it("should return an empty array for a user with no logs", async () => {
			await seedTwoLogs();

			const rows = await auditLogModel.getAuditLogsByUserId(
				insertedData.users.limited.user_id
			);
			expect(rows).toEqual([]);
		});
	});

	describe("getAuditLogsByActionType", () => {
		it("should filter logs by action type", async () => {
			await seedTwoLogs();

			const logins = await auditLogModel.getAuditLogsByActionType("login");
			expect(logins.length).toBe(1);
			expect(logins[0].username).toBe("admin");

			const none = await auditLogModel.getAuditLogsByActionType("nope");
			expect(none).toEqual([]);
		});
	});

	describe("getAuditLogsByPage", () => {
		it("should page newest-first with a 10-row page size", async () => {
			const ids: number[] = [];
			for (let i = 0; i < 12; i++) {
				const created = await auditLogModel.createAuditLog({
					user_id: insertedData.users.admin.user_id,
					action_type: "bulk",
					details: { url: "/bulk", description: `i${i}` }
				});
				ids.push(created.log_id);
			}

			const page1 = await auditLogModel.getAuditLogsByPage(1);
			const page2 = await auditLogModel.getAuditLogsByPage(2);
			expect(page1.length).toBe(10);
			expect(page2.length).toBe(2);

			const pagedIds = [...page1, ...page2].map((r) => r.log_id).sort(
				(a, b) => a - b
			);
			expect(pagedIds).toEqual([...ids].sort((a, b) => a - b));

			const stamps = page1.map(
				(r) => new Date(r.timestamp).getTime()
			);
			const descending = [...stamps].sort((a, b) => b - a);
			expect(stamps).toEqual(descending);
		});
	});

	describe("deleteAuditLog", () => {
		it("should delete a single log row", async () => {
			const { login, logout } = await seedTwoLogs();

			await auditLogModel.deleteAuditLog(login.log_id);

			expect(await auditLogModel.getAuditLogById(login.log_id)).toBeUndefined();
			expect(
				(await auditLogModel.getAuditLogById(logout.log_id)).action_type
			).toBe("logout");
		});
	});

	describe("deleteAllAuditLogs", () => {
		it("should delete every audit log row", async () => {
			await seedTwoLogs();

			await auditLogModel.deleteAllAuditLogs();

			expect(await auditLogModel.getAllAuditLogs()).toEqual([]);
		});
	});
});
