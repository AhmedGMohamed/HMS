import type { Request, Response } from "express";
import { AuditLogController } from "../../controllers/AuditLog.controller.js";
import AuditLogModel from "../../models/AuditLog.model.js";
import { dbHelper, TestData } from "../helpers/db.helper.js";

interface MockResponse {
	status: jasmine.Spy;
	json: jasmine.Spy;
}

function makeResponse(): MockResponse {
	const json = jasmine.createSpy("json");
	const status = jasmine.createSpy("status").and.callFake(() => ({ json }));
	return { status, json };
}

function asResponse(response: MockResponse): Response {
	return response as unknown as Response;
}

function makeRequest(args: {
	params?: Record<string, string>;
	body?: Record<string, unknown>;
}): Request {
	return {
		params: args.params ?? {},
		body: args.body ?? {}
	} as unknown as Request;
}

function lastPayload(res: MockResponse) {
	return res.json.calls.mostRecent().args[0];
}

(process.env.NODE_ENV === "test" ? describe : xdescribe)(
	"AuditLogController",
	() => {
		const controller = new AuditLogController();
		let insertedData: TestData;

		beforeEach(async () => {
			await dbHelper.clearDatabase();
			insertedData = await dbHelper.seedDatabase();
		});

		async function seedTwoLogs() {
			const login = await AuditLogModel.createAuditLog({
				user_id: insertedData.users.admin.user_id,
				action_type: "login",
				details: { url: "/login", description: "ok" }
			});
			const logout = await AuditLogModel.createAuditLog({
				user_id: insertedData.users.user.user_id,
				action_type: "logout",
				details: { url: "/logout", description: "bye" }
			});
			return { login, logout };
		}

		it("getAllAuditLogs returns rows with usernames via res.json", async () => {
			await seedTwoLogs();
			const res = makeResponse();
			await controller.getAllAuditLogs(makeRequest({}), asResponse(res));

			const payload = lastPayload(res);
			expect(payload.length).toBe(2);
			expect(payload.map((r: { username: string }) => r.username).sort()).toEqual([
				"admin",
				"user"
			]);
		});

		it("getAuditLogById returns the row, and undefined payload for unknown ids", async () => {
			const { logout } = await seedTwoLogs();

			const res = makeResponse();
			await controller.getAuditLogById(
				makeRequest({ params: { id: String(logout.log_id) } }),
				asResponse(res)
			);
			expect(lastPayload(res).action_type).toBe("logout");

			const unknown = makeResponse();
			await controller.getAuditLogById(
				makeRequest({ params: { id: "999999" } }),
				asResponse(unknown)
			);
			expect(lastPayload(unknown)).toBeUndefined();
		});

		it("createAuditLog persists and returns the created row", async () => {
			const res = makeResponse();
			await controller.createAuditLog(
				makeRequest({
					body: {
						user_id: insertedData.users.admin.user_id,
						action_type: "login",
						details: { url: "/login", description: "ok" }
					}
				}),
				asResponse(res)
			);

			const payload = lastPayload(res);
			expect(payload.log_id).toBeGreaterThan(0);
			expect(payload.action_type).toBe("login");
			const stored = await AuditLogModel.getAuditLogById(payload.log_id);
			expect(stored.username).toBe("admin");
		});

		it("updateAuditLog updates fields and empty updates return the current row", async () => {
			const { logout } = await seedTwoLogs();

			const res = makeResponse();
			await controller.updateAuditLog(
				makeRequest({
					body: { log_id: logout.log_id, action_type: "signout" }
				}),
				asResponse(res)
			);
			expect(lastPayload(res).action_type).toBe("signout");

			const empty = makeResponse();
			await controller.updateAuditLog(
				makeRequest({ body: { log_id: logout.log_id } }),
				asResponse(empty)
			);
			expect(lastPayload(empty).action_type).toBe("signout");
		});

		it("deleteAuditLog removes the row (json payload is the void result)", async () => {
			const { login } = await seedTwoLogs();

			const res = makeResponse();
			await controller.deleteAuditLog(
				makeRequest({ params: { id: String(login.log_id) } }),
				asResponse(res)
			);

			expect(res.json).toHaveBeenCalled();
			expect(await AuditLogModel.getAuditLogById(login.log_id)).toBeUndefined();
		});

		it("getAuditLogsByUserId returns only that user's logs", async () => {
			await seedTwoLogs();

			const res = makeResponse();
			await controller.getAuditLogsByUserId(
				makeRequest({
					params: { id: String(insertedData.users.admin.user_id) }
				}),
				asResponse(res)
			);

			const payload = lastPayload(res);
			expect(payload.length).toBe(1);
			expect(payload[0].username).toBe("admin");
			expect(payload[0].action_type).toBe("login");
		});

		it("getAuditLogsByActionType filters by action type", async () => {
			await seedTwoLogs();

			const res = makeResponse();
			await controller.getAuditLogsByActionType(
				makeRequest({ params: { actionType: "logout" } }),
				asResponse(res)
			);

			const payload = lastPayload(res);
			expect(payload.length).toBe(1);
			expect(payload[0].username).toBe("user");
		});

		it("getAuditLogsByPage pages with a 10-row page size", async () => {
			for (let i = 0; i < 12; i++) {
				await AuditLogModel.createAuditLog({
					user_id: insertedData.users.admin.user_id,
					action_type: "bulk",
					details: { url: "/bulk", description: `i${i}` }
				});
			}

			const page1 = makeResponse();
			await controller.getAuditLogsByPage(
				makeRequest({ params: { id: "1" } }),
				asResponse(page1)
			);
			expect(lastPayload(page1).length).toBe(10);

			const page2 = makeResponse();
			await controller.getAuditLogsByPage(
				makeRequest({ params: { id: "2" } }),
				asResponse(page2)
			);
			expect(lastPayload(page2).length).toBe(2);
		});
	}
);
