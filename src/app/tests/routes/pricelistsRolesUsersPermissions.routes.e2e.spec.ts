import jwt from "jsonwebtoken";
import request from "supertest";
import { createApp } from "../../app.js";
import { dbHelper, TestData } from "../helpers/db.helper.js";

(process.env.NODE_ENV === "test" ? describe : xdescribe)(
	"PriceLists/Roles/Users/Permissions routes e2e",
	() => {
		const app = createApp();
		let data: TestData;
		let adminToken: string;
		let pricesToken: string;
		let limitedToken: string;
		let plainUserToken: string;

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

		beforeEach(async () => {
			await dbHelper.clearDatabase();
			data = await dbHelper.seedDatabase();
			adminToken = sign(data.users.admin.user_id, "admin", "Admin", []);
			pricesToken = sign(data.users.user.user_id, "user", "User", [
				"manage_prices"
			]);
			plainUserToken = sign(data.users.user.user_id, "user", "User", []);
			limitedToken = sign(
				data.users.limited.user_id,
				"limited",
				"Limited User",
				[]
			);
		});

		const as = (token: string) => (req: request.Test) =>
			req.set("Authorization", `Bearer ${token}`);
		const admin = (req: request.Test) => as(adminToken)(req);
		const pricesMgr = (req: request.Test) => as(pricesToken)(req);
		const limited = (req: request.Test) => as(limitedToken)(req);

		describe("price lists", () => {
			it("lists, fetches default and by-id, and 404s unknown ids", async () => {
				const list = await admin(request(app).get("/api/price-lists"));
				expect(list.status).toBe(200);
				expect(list.body.total).toBe(3);

				const byDefault = await admin(
					request(app).get("/api/price-lists/default")
				);
				expect(byDefault.status).toBe(200);
				expect(byDefault.body.name).toBe("Standard");

				const unknown = await admin(
					request(app).get("/api/price-lists/999999")
				);
				expect(unknown.status).toBe(404);
			});

			it("creates (201) and deletes (204) a list with manage_prices, denies limited (403)", async () => {
				const denied = await limited(
					request(app)
						.post("/api/price-lists")
						.send({ name: "Denied List", is_default: false })
				);
				expect(denied.status).toBe(403);

				const created = await pricesMgr(
					request(app)
						.post("/api/price-lists")
						.send({ name: "Route List", is_default: false })
				);
				expect(created.status).toBe(201);
				const listId = created.body.pricelist_id as number;

				const deleted = await pricesMgr(
					request(app).delete(`/api/price-lists/${listId}`)
				);
				expect(deleted.status).toBe(204);
			});
		});

		describe("roles (adminOnly router)", () => {
			it("allows admin list/create and denies non-admins (403)", async () => {
				const denied = await limited(request(app).get("/api/roles"));
				expect(denied.status).toBe(403);

				const list = await admin(request(app).get("/api/roles"));
				expect(list.status).toBe(200);
				expect(Array.isArray(list.body)).toBeTrue();
				expect(list.body.length).toBeGreaterThanOrEqual(3);

				const created = await admin(
					request(app)
						.post("/api/roles")
						.send({ name: "Route Role", permissions: [] })
				);
				expect(created.status).toBe(201);
			});
		});

		describe("users", () => {
			it("allows admin list (200) and denies non-admin list (403)", async () => {
				const denied = await limited(request(app).get("/api/users"));
				expect(denied.status).toBe(403);

				const list = await admin(request(app).get("/api/users"));
				expect(list.status).toBe(200);
				expect(list.body.total ?? list.body.data?.length).toBeGreaterThan(0);
			});

			it("allows self-or-admin reads: own id 200, other id 403 for plain users", async () => {
				const own = await as(plainUserToken)(
					request(app).get(`/api/users/${data.users.user.user_id}`)
				);
				expect(own.status).toBe(200);

				const other = await as(plainUserToken)(
					request(app).get(`/api/users/${data.users.admin.user_id}`)
				);
				expect(other.status).toBe(403);
			});
		});

		describe("permissions (adminOnly router)", () => {
			it("allows admin list/create and denies non-admins (403)", async () => {
				const denied = await limited(
					request(app).get("/api/permissions")
				);
				expect(denied.status).toBe(403);

				const list = await admin(request(app).get("/api/permissions"));
				expect(list.status).toBe(200);
				expect(Array.isArray(list.body)).toBeTrue();
				expect(list.body.length).toBe(20);

				const created = await admin(
					request(app)
						.post("/api/permissions")
						.send({
							feature_name: "route_probe_perm",
							description: "probe"
						})
				);
				expect(created.status).toBe(201);
			});
		});
	}
);
