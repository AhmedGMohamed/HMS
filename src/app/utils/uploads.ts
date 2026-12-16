import crypto from "crypto";
import fs from "fs";
import path from "path";
import multer from "multer";

export function getUploadsDir(): string {
	return process.env.UPLOADS_DIR
		? path.resolve(process.env.UPLOADS_DIR)
		: path.resolve(process.cwd(), "uploads");
}

export function ensureUploadsDir(): string {
	const dir = getUploadsDir();
	fs.mkdirSync(dir, { recursive: true });
	return dir;
}

// The DB stores only the server-chosen file name; anything else (a
// poisoned `logo_path`) must never reach the filesystem. Centralized
// here so the model (meta/unlink) and the controller (serve) share
// the allowlist + uploads-dir containment check.
const FACILITY_LOGO_CONTENT_TYPES: Record<string, string> = {
	"facility-logo.png": "image/png",
	"facility-logo.jpg": "image/jpeg"
};

const UUID_LOGO_PATTERN =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg)$/i;

export function generateLogoFileName(ext: "png" | "jpg"): string {
	return `${crypto.randomUUID()}.${ext}`;
}

export function resolveFacilityLogoFile(
	logoPath: string | null | undefined
): { absPath: string; contentType: string } | null {
	if (!logoPath) {
		return null;
	}
	let contentType = FACILITY_LOGO_CONTENT_TYPES[logoPath.toLowerCase()];
	if (!contentType && UUID_LOGO_PATTERN.test(logoPath)) {
		contentType = logoPath.toLowerCase().endsWith(".png")
			? "image/png"
			: "image/jpeg";
	}
	if (!contentType) {
		return null;
	}
	const uploadsDir = getUploadsDir();
	const absPath = path.resolve(uploadsDir, logoPath);
	const relative = path.relative(uploadsDir, absPath);
	if (
		relative.startsWith(`..${path.sep}`) ||
		relative === ".." ||
		path.isAbsolute(relative)
	) {
		return null;
	}
	return { absPath, contentType };
}

// Memory storage: magic-byte validation happens in the controller before
// any write to disk (plan §5 S3).
export const facilityLogoUpload = multer({
	storage: multer.memoryStorage(),
	limits: { fileSize: 5 * 1024 * 1024, files: 1 }
});
