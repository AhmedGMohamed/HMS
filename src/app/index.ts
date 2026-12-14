import path from "path";
import { fileURLToPath } from "url";
import { createDBIfNotExists, ensureAdminSchema } from "./utils/setUpDatabase.js";
import dotenv from "dotenv";
import overridePgDate from "./utils/pgDateOverride.js";
import EmployeePaymentCron from "./cron/employeePaymentCron.js";
import PatientAutoRenewalCron from "./cron/patientAutoRenewalCron.js";
import { createApp } from "./app.js";

export const __filename = fileURLToPath(import.meta.url);
export const __dirname = path.dirname(__filename);

overridePgDate();
dotenv.config({
	path: path.join(__dirname, ".env")
});

await createDBIfNotExists(process.env.DB_NAME as string || "HMS");
await ensureAdminSchema();

const app = createApp();

try {
	PatientAutoRenewalCron.start();
	EmployeePaymentCron.start();
} catch (error) {
	console.error("Error starting cron jobs: ", error);
}

app.listen(process.env.PORT, () => {
	console.log(`Server started on port ${process.env.PORT}`);
});
