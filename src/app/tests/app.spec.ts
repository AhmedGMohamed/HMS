import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import request from "supertest";
import { createApp } from "../app.js";

// HTTP smoke specs against the real createApp() assembly (Slice 7 P1).
// The SPA fallback serves dist-electron/app/renderer/index.html, which
// only exists after a renderer build; when absent the suite stubs it
// (and removes only what it created) so the fallback path is exercised
// deterministically under a plain build:app gate.
(process.env.NODE_ENV === "test" ? describe : xdescribe)("createApp smoke", () => {
	const app = createApp();
	const here = path.dirname(fileURLToPath(import.meta.url));
	const rendererDir = path.join(here, "..", "renderer");
	const indexHtmlPath = path.join(rendererDir, "index.html");
	let createdStub = false;
	let createdDir = false;

	beforeAll(() => {
		if (!fs.existsSync(indexHtmlPath)) {
			createdDir = !fs.existsSync(rendererDir);
			fs.mkdirSync(rendererDir, { recursive: true });
			fs.writeFileSync(indexHtmlPath, "<html><body>spa-stub</body></html>");
			createdStub = true;
		}
	});

	afterAll(() => {
		if (createdStub) {
			fs.rmSync(indexHtmlPath, { force: true });
		}
		if (createdDir) {
			fs.rmSync(rendererDir, { recursive: true, force: true });
		}
	});

	it("GET /health returns 200 ok", async () => {
		const res = await request(app).get("/health");
		expect(res.status).toBe(200);
		expect(res.body.status).toBe("ok");
		expect(res.body.service).toBe("Hospital Management System");
	});

	it("GET /api/health returns 200 ok", async () => {
		const res = await request(app).get("/api/health");
		expect(res.status).toBe(200);
		expect(res.body.status).toBe("ok");
	});

	it("unknown /api path returns JSON 404, not the SPA shell", async () => {
		const res = await request(app).get("/api/definitely-not-a-route");
		expect(res.status).toBe(404);
		expect(res.type).toContain("json");
		expect(res.body).toEqual({ error: "Not found" });
	});

	// Artifact-independent assertions (BLOCKING 3): whatever
	// index.html is on disk — our stub or a real renderer build —
	// the fallback must answer 200 text/html with a non-empty body.
	// The stub-specific text is asserted only when the stub is what
	// was served (createdStub, set by beforeAll above).
	it("unknown non-API path falls through to the SPA fallback (200 HTML shell)", async () => {
		const res = await request(app).get("/some/client/route");
		expect(res.status).toBe(200);
		expect(res.type).toContain("html");
		expect(res.text.length).toBeGreaterThan(0);
		if (createdStub) {
			expect(res.text).toContain("spa-stub");
		}
	});

	it("deep link /patients/3 also serves the SPA shell (200)", async () => {
		const res = await request(app).get("/patients/3");
		expect(res.status).toBe(200);
		expect(res.type).toContain("html");
		expect(res.text.length).toBeGreaterThan(0);
		if (createdStub) {
			expect(res.text).toContain("spa-stub");
		}
	});

	it("unauthenticated protected route returns 401", async () => {
		const res = await request(app).get("/api/patients");
		expect(res.status).toBe(401);
		expect(res.body).toEqual({ error: "No token provided" });
	});
});
