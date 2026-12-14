import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import cookieParser from "cookie-parser";
import apiRoutes from "./routes/api.routes.js";
import { Request, Response } from "express";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Express app assembly, moved verbatim out of index.ts (Slice 7 P1):
 * middleware chain, API mounting, health endpoints, JSON 404 for
 * unknown /api paths, and the SPA fallback. Process-level bootstrap
 * (env loading, DB bootstrap, cron, listen) stays in index.ts.
 */
export function createApp() {
	const app = express();

	app.use(express.urlencoded({ extended: true }));
	app.use(express.json());
	app.use(cookieParser());

	const rendererDist = path.join(__dirname, "renderer");

	// The built React SPA owns `/` and every non-API path. `index: false`
	// keeps the root request flowing to the history fallback below.
	app.use(express.static(rendererDist, { index: false }));

	const healthHandler = (_req: Request, res: Response): void => {
		res.status(200).json({
			status: "ok",
			timestamp: new Date().toISOString(),
			service: "Hospital Management System",
			version: "0.4.04"
		});
	};

	app.get("/health", healthHandler);
	// Electron's `testServerConnection` probes `/api/health`; keep it in
	// lockstep with the public health endpoint.
	app.get("/api/health", healthHandler);

	// API routes
	app.use("/api", apiRoutes);

	// Never let an unknown API path fall through to the SPA shell.
	app.use("/api", (_req, res) => {
		res.status(404).json({ error: "Not found" });
	});

	// React Router owns the client-side routes (Express 5 syntax).
	app.get("/{*splat}", (_req, res) => {
		// {root} form: an absolute Windows path 404s in Express 5 sendFile.
		res.sendFile("index.html", { root: rendererDist });
	});

	//app.use(errorHandler);

	return app;
}
