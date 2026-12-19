#!/usr/bin/env node
/**
 * Populated-legacy evidence for migration
 * 20261219143932-scope-staff-assignment-episodes (AC6 / review B2).
 *
 * TEST DATABASE ONLY (same name guard as test-bootstrap.js). The script:
 *   1. brings the test DB to the pre-migration (old) shape via migrate:down,
 *   2. inserts an old-shape fixture: history rows for an OPEN and a CLOSED
 *      admission (doctor + nurse), an OPEN live row matching an open-admission
 *      history row, a CLOSED live row, and live rows with no history episode,
 *   3. runs migrate up and asserts the R1 backfill by actual queries,
 *   4. runs a migrate:down -> migrate round-trip and re-asserts row counts,
 *   5. deletes the fixture and leaves the test DB fully migrated.
 *
 * Repeatable from either shape: if the episodes columns already exist, the
 * script first runs migrate:down itself. Exit code 0 only if every assertion
 * passes. Never touches the production DB_* variables.
 */
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import pg from "pg";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const appEnvPath = path.join(rootDir, "src", "app", ".env");
const rootEnvPath = path.join(rootDir, ".env");
const envFilePath = existsSync(appEnvPath)
	? appEnvPath
	: existsSync(rootEnvPath)
		? rootEnvPath
		: null;
if (envFilePath) dotenv.config({ path: envFilePath });

const targetDb = (process.env.DB_NAME_TEST || "").trim();
const isAllowedTestDb =
	/^hms_test$/i.test(targetDb) ||
	/(_test|_scratch)$/i.test(targetDb) ||
	/scratch/i.test(targetDb);
if (!targetDb || !isAllowedTestDb) {
	console.error(
		`verify-assignment-episodes: refusing to run against "${targetDb || "(unset DB_NAME_TEST)"}" (not a test database name).`,
	);
	process.exit(1);
}

const pool = new pg.Pool({
	user: process.env.DB_USER_TEST,
	host: process.env.DB_HOST_TEST,
	database: targetDb,
	password: process.env.DB_PASSWORD_TEST,
	port: parseInt(process.env.DB_PORT_TEST || "5432", 10)
});

const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";
function runMigrate(script) {
	console.log(`\n$ npm run ${script}`);
	if (process.platform === "win32") {
		// Node cannot spawn .cmd directly (EINVAL); go through cmd.exe.
		execFileSync(process.env.ComSpec || "cmd.exe", ["/d", "/s", "/c", `${npmCmd} run ${script}`], {
			cwd: rootDir,
			stdio: "inherit",
			env: { ...process.env, NODE_ENV: "development" }
		});
	} else {
		execFileSync(npmCmd, ["run", script], {
			cwd: rootDir,
			stdio: "inherit",
			env: { ...process.env, NODE_ENV: "development" }
		});
	}
}

let failures = 0;
function check(label, actual, expected) {
	const ok = JSON.stringify(actual) === JSON.stringify(expected);
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: actual=${JSON.stringify(actual)} expected=${JSON.stringify(expected)}`);
	if (!ok) failures += 1;
}
const ts = (v) => (v === null || v === undefined ? null : new Date(v).toISOString());

async function hasEpisodeColumns() {
	const { rows } = await pool.query(
		`SELECT COUNT(*)::int AS c FROM information_schema.columns
		 WHERE table_name = 'doctorpatienthistory' AND column_name = 'assigned_at'`
	);
	return rows[0].c > 0;
}

const ids = {};
async function buildFixture() {
	const employee = async (name, type) => {
		const { rows } = await pool.query(
			`INSERT INTO Employee (name, hire_date, employee_type) VALUES ($1, DATE '2024-01-01', $2) RETURNING employee_id`,
			[name, type]
		);
		return rows[0].employee_id;
	};
	ids.doctor1 = await employee("Fixture Doctor One", "doctor");
	ids.doctor2 = await employee("Fixture Doctor Two", "doctor");
	ids.nurse1 = await employee("Fixture Nurse One", "nurse");
	ids.nurse2 = await employee("Fixture Nurse Two", "nurse");
	for (const d of [ids.doctor1, ids.doctor2]) {
		await pool.query(
			`INSERT INTO Doctor (doctor_id, doctor_type) VALUES ($1, 'attending')`,
			[d]
		);
	}
	const { rows: patients } = await pool.query(
		`INSERT INTO Patient (name, gender, payment_type, national_id)
		 VALUES ('Fixture Patient', 'other', 'cash', 'fixture-national-id-b2') RETURNING patient_id`
	);
	ids.patient = patients[0].patient_id;

	const T = {
		openAdmission: "2026-01-01T08:00:00",
		closedAdmission: "2026-02-01T08:00:00",
		closedDischarge: "2026-02-05T08:00:00",
		liveDoctor1: "2026-01-02T09:30:00",
		liveDoctor2: "2026-01-03T10:15:00",
		liveNurse1Closed: "2026-01-04T11:00:00",
		liveNurse1Unassigned: "2026-01-06T11:00:00",
		liveNurse2: "2026-01-07T12:45:00"
	};
	ids.T = T;
	const iso = (s) => new Date(s).toISOString();

	const { rows: ph } = await pool.query(
		`INSERT INTO PatientHistory (patient_id, diagnosis, admission_time, discharge_time, leave_reason) VALUES
		   ($1, 'fixture open', $2, NULL, NULL),
		   ($1, 'fixture closed', $3, $4, 'improvement')
		 RETURNING patient_history_id, discharge_time`,
		[ids.patient, T.openAdmission, T.closedAdmission, T.closedDischarge]
	);
	ids.openHistory = ph.find((r) => r.discharge_time === null).patient_history_id;
	ids.closedHistory = ph.find((r) => r.discharge_time !== null).patient_history_id;

	// Old-shape history rows (no timestamps, no id).
	await pool.query(
		`INSERT INTO DoctorPatientHistory (patient_history_id, doctor_id) VALUES ($1,$2),($3,$2)`,
		[ids.openHistory, ids.doctor1, ids.closedHistory]
	);
	await pool.query(
		`INSERT INTO NursePatientHistory (patient_history_id, nurse_id) VALUES ($1,$2),($3,$2)`,
		[ids.openHistory, ids.nurse1, ids.closedHistory]
	);

	// Live rows: doctor1 open (matches open history), doctor2 open (no history
	// episode), nurse1 CLOSED, nurse2 open (no history episode).
	await pool.query(
		`INSERT INTO PatientDoctor (patient_id, doctor_id, assigned_at, unassigned_at) VALUES
		   ($1,$2,$3,NULL), ($1,$4,$5,NULL)`,
		[ids.patient, ids.doctor1, T.liveDoctor1, ids.doctor2, T.liveDoctor2]
	);
	await pool.query(
		`INSERT INTO PatientNurse (patient_id, nurse_id, assigned_at, unassigned_at) VALUES
		   ($1,$2,$3,$4), ($1,$5,$6,NULL)`,
		[ids.patient, ids.nurse1, T.liveNurse1Closed, T.liveNurse1Unassigned, ids.nurse2, T.liveNurse2]
	);
	console.log(`fixture: ${JSON.stringify(ids)}`);
}

async function assertBackfilled(label) {
	const T = ids.T;
	const iso = (s) => new Date(s).toISOString();
	const { rows: dph } = await pool.query(
		`SELECT patient_history_id, doctor_id, assigned_at, unassigned_at
		 FROM DoctorPatientHistory WHERE patient_history_id IN ($1,$2) ORDER BY doctor_id, patient_history_id`,
		[ids.openHistory, ids.closedHistory]
	);
	const { rows: nph } = await pool.query(
		`SELECT patient_history_id, nurse_id, assigned_at, unassigned_at
		 FROM NursePatientHistory WHERE patient_history_id IN ($1,$2) ORDER BY nurse_id, patient_history_id`,
		[ids.openHistory, ids.closedHistory]
	);
	console.log(`${label} doctor episodes:`, dph);
	console.log(`${label} nurse episodes:`, nph);
	const d = (ph, doc) => dph.find((r) => r.patient_history_id === ph && r.doctor_id === doc);
	const n = (ph, nur) => nph.find((r) => r.patient_history_id === ph && r.nurse_id === nur);

	// Pre-existing rows preserved: 2 doctor + 2 nurse history rows, plus one
	// completion episode each for doctor2 / nurse2.
	check(`${label} doctor episode count`, dph.length, 3);
	check(`${label} nurse episode count`, nph.length, 3);
	// (a) assigned_at from matching open live row.
	check(`${label} DPH open/doctor1 assigned_at (a)`, ts(d(ids.openHistory, ids.doctor1)?.assigned_at), iso(T.liveDoctor1));
	// (b) fallback admission_time.
	check(`${label} DPH closed/doctor1 assigned_at (b)`, ts(d(ids.closedHistory, ids.doctor1)?.assigned_at), iso(T.closedAdmission));
	check(`${label} NPH open/nurse1 assigned_at (b)`, ts(n(ids.openHistory, ids.nurse1)?.assigned_at), iso(T.openAdmission));
	// (c) unassigned_at = discharge_time for closed admissions only.
	check(`${label} DPH closed/doctor1 unassigned_at (c)`, ts(d(ids.closedHistory, ids.doctor1)?.unassigned_at), iso(T.closedDischarge));
	check(`${label} NPH closed/nurse1 unassigned_at (c)`, ts(n(ids.closedHistory, ids.nurse1)?.unassigned_at), iso(T.closedDischarge));
	check(`${label} DPH open/doctor1 unassigned_at`, ts(d(ids.openHistory, ids.doctor1)?.unassigned_at), null);
	// Completion inserts for live rows lacking episodes.
	check(`${label} DPH completion doctor2 assigned_at`, ts(d(ids.openHistory, ids.doctor2)?.assigned_at), iso(T.liveDoctor2));
	check(`${label} DPH completion doctor2 unassigned_at`, ts(d(ids.openHistory, ids.doctor2)?.unassigned_at), null);
	check(`${label} NPH completion nurse2 assigned_at`, ts(n(ids.openHistory, ids.nurse2)?.assigned_at), iso(T.liveNurse2));
	check(`${label} NPH completion nurse2 unassigned_at`, ts(n(ids.openHistory, ids.nurse2)?.unassigned_at), null);
}

async function assertLiveAndIndex(label) {
	const { rows } = await pool.query(
		`SELECT
		   (SELECT COUNT(*)::int FROM PatientDoctor WHERE patient_id=$1 AND doctor_id=$2) AS doc1_open_live_kept,
		   (SELECT COUNT(*)::int FROM PatientNurse WHERE patient_id=$1 AND nurse_id=$2) AS nurse1_closed_live_deleted,
		   (SELECT COUNT(*)::int FROM PatientDoctor WHERE patient_id=$1 AND doctor_id=$3) AS doc2_live_kept,
		   (SELECT COUNT(*)::int FROM PatientNurse WHERE patient_id=$1 AND nurse_id=$4) AS nurse2_live_kept`,
		[ids.patient, ids.doctor1, ids.doctor2, ids.nurse2]
	);
	console.log(`${label} live rows:`, rows[0]);
	check(`${label} open doctor live kept`, rows[0].doc1_open_live_kept, 1);
	check(`${label} closed nurse live deleted`, rows[0].nurse1_closed_live_deleted, 0);
	check(`${label} doctor2 live kept`, rows[0].doc2_live_kept, 1);
	check(`${label} nurse2 live kept`, rows[0].nurse2_live_kept, 1);

	const { rows: idx } = await pool.query(
		`SELECT indexname FROM pg_indexes WHERE tablename IN ('doctorpatienthistory','nursepatienthistory')
		   AND indexname LIKE 'uq_%_open_episode' ORDER BY indexname`
	);
	check(`${label} partial unique indexes present`, idx.map((r) => r.indexname), [
		"uq_doctor_patient_history_open_episode",
		"uq_nurse_patient_history_open_episode"
	]);

	// The partial unique index must reject a second OPEN episode for the same
	// (admission, doctor). Run in a transaction that rolls back via error.
	let rejected = false;
	try {
		await pool.query(
			`INSERT INTO DoctorPatientHistory (patient_history_id, doctor_id, assigned_at)
			 SELECT patient_history_id, doctor_id, CURRENT_TIMESTAMP FROM DoctorPatientHistory
			 WHERE patient_history_id=$1 AND doctor_id=$2 AND unassigned_at IS NULL`,
			[ids.openHistory, ids.doctor1]
		);
	} catch (e) {
		rejected = /uq_doctor_patient_history_open_episode|duplicate key/.test(e.message);
	}
	check(`${label} duplicate open episode rejected`, rejected, true);
}

async function cleanup() {
	await pool.query(`DELETE FROM DoctorPatientHistory WHERE patient_history_id IN ($1,$2)`, [ids.openHistory, ids.closedHistory]);
	await pool.query(`DELETE FROM NursePatientHistory WHERE patient_history_id IN ($1,$2)`, [ids.openHistory, ids.closedHistory]);
	await pool.query(`DELETE FROM PatientDoctor WHERE patient_id=$1`, [ids.patient]);
	await pool.query(`DELETE FROM PatientNurse WHERE patient_id=$1`, [ids.patient]);
	await pool.query(`DELETE FROM PatientHistory WHERE patient_id=$1`, [ids.patient]);
	await pool.query(`DELETE FROM Patient WHERE patient_id=$1`, [ids.patient]);
	await pool.query(`DELETE FROM Doctor WHERE doctor_id IN ($1,$2)`, [ids.doctor1, ids.doctor2]);
	await pool.query(`DELETE FROM Employee WHERE employee_id IN ($1,$2,$3,$4)`, [ids.doctor1, ids.doctor2, ids.nurse1, ids.nurse2]);
}

try {
	console.log(`verify-assignment-episodes: target test DB "${targetDb}"`);
	if (await hasEpisodeColumns()) {
		console.log("already migrated; running migrate:down to reach the old shape");
		runMigrate("migrate:down");
	}
	check("old shape reached (no episode columns)", await hasEpisodeColumns(), false);
	await buildFixture();

	runMigrate("migrate");
	check("episodes columns present after up", await hasEpisodeColumns(), true);
	await assertBackfilled("after-up");
	await assertLiveAndIndex("after-up");

	// Destructive down/up round-trip: rows survive (collapsed per pair), then
	// re-up re-applies cleanly.
	runMigrate("migrate:down");
	const { rows: counts } = await pool.query(
		`SELECT
		   (SELECT COUNT(*)::int FROM DoctorPatientHistory WHERE patient_history_id IN ($1,$2)) AS dph,
		   (SELECT COUNT(*)::int FROM NursePatientHistory WHERE patient_history_id IN ($1,$2)) AS nph`,
		[ids.openHistory, ids.closedHistory]
	);
	console.log("after-down counts:", counts[0]);
	check("after-down doctor history preserved", counts[0].dph, 3);
	check("after-down nurse history preserved", counts[0].nph, 3);

	runMigrate("migrate");
	await assertBackfilled("after-roundtrip");
	await assertLiveAndIndex("after-roundtrip");
} catch (e) {
	console.error("verify-assignment-episodes FAILED:", e.message);
	failures += 1;
} finally {
	try {
		if (ids.patient) await cleanup();
	} catch (e) {
		console.error("cleanup failed (fixture rows may remain):", e.message);
	}
	await pool.end();
	console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
	process.exit(failures === 0 ? 0 : 1);
}
