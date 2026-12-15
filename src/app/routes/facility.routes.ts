import { NextFunction, Request, RequestHandler, Response, Router } from "express";
import multer from "multer";
import FacilitySettingsController from "../controllers/FacilitySettings.controller.js";
import { checkPermission, verifyToken } from "../middleware/auth.middleware.js";
import { auditLogger } from "../middleware/auditLogger.middleware.js";
import { facilityLogoUpload } from "../utils/uploads.js";

const router = Router();

// Multer runs as route middleware (before auditLogger, per plan §4), so a
// LIMIT_FILE_SIZE error surfaces here rather than in the controller. Map it
// to the API contract's 413; other MulterErrors are client errors (400) and
// anything else falls through to Express error handling.
const uploadLogo: RequestHandler = (req: Request, res: Response, next: NextFunction) => {
	facilityLogoUpload.single("logo")(req, res, (error: unknown) => {
		if (error instanceof multer.MulterError) {
			if (error.code === "LIMIT_FILE_SIZE") {
				res.status(413).json({ error: "Logo exceeds the 5 MB limit" });
			} else {
				res.status(400).json({ error: error.message });
			}
			return;
		}
		if (error) {
			next(error as Error);
			return;
		}
		next();
	});
};

router.use(verifyToken);

// Literal paths first; the only parameterized route (:report_type) is last.
router.get("/settings", (req, res) =>
	FacilitySettingsController.getSettings(req, res)
);
router.put(
	"/settings",
	checkPermission("manage_settings"),
	auditLogger,
	(req, res) => FacilitySettingsController.updateSettings(req, res)
);
router.post(
	"/logo",
	checkPermission("manage_settings"),
	uploadLogo,
	auditLogger,
	(req, res) => FacilitySettingsController.uploadLogo(req, res)
);
router.delete(
	"/logo",
	checkPermission("manage_settings"),
	auditLogger,
	(req, res) => FacilitySettingsController.deleteLogo(req, res)
);
router.get("/logo", (req, res) => FacilitySettingsController.getLogo(req, res));
router.get("/pdf-settings", (req, res) =>
	FacilitySettingsController.getPdfSettings(req, res)
);
router.put(
	"/pdf-settings/:report_type",
	checkPermission("manage_settings"),
	auditLogger,
	(req, res) => FacilitySettingsController.updatePdfReportSetting(req, res)
);

export default router;
