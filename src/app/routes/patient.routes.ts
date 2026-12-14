import { Router } from "express";
import PatientController from "../controllers/Patient.controller.js";
import { verifyToken, checkPermission } from "../middleware/auth.middleware.js";
import {
	validateId,
	validateHistoryId,
	validateSearchTerm,
	validatePrefix
} from "../middleware/validate.middleware.js";
import { auditLogger } from "../middleware/auditLogger.middleware.js";

const router = Router();

// Get all patients
router.get(
	"/",
	verifyToken,
	checkPermission("view_patients"),
	auditLogger,
	(req, res) => PatientController.getAllPatients(req, res)
);

// Get active patients
router.get(
	"/active",
	verifyToken,
	checkPermission("view_patients"),
	auditLogger,
	(req, res) => PatientController.getActivePatients(req, res)
);

// Search patients
router.get(
	"/search",
	verifyToken,
	checkPermission("view_patients"),
	validateSearchTerm,
	auditLogger,
	(req, res) => PatientController.searchPatients(req, res)
);

// Get patient suggestions for autocomplete
router.get(
	"/suggestions",
	verifyToken,
	checkPermission("view_patients"),
	validatePrefix,
	auditLogger,
	(req, res) => PatientController.getPatientSuggestions(req, res)
);

router.get(
	"/admissions/current",
	verifyToken,
	checkPermission("view_patients"),
	auditLogger,
	(req, res) => PatientController.getCurrentAdmissionsWithStaff(req, res)
);

// Get patient history
router.get(
	"/:id/history",
	verifyToken,
	checkPermission("view_patients"),
	validateId,
	auditLogger,
	(req, res) => PatientController.getPatientHistory(req, res)
);

// Get past admissions
router.get(
	"/:id/admissions/past",
	verifyToken,
	checkPermission("view_patients"),
	validateId,
	auditLogger,
	(req, res) => PatientController.getPastAdmissions(req, res)
);

// Get current admission
router.get(
	"/:id/admissions/current",
	verifyToken,
	checkPermission("view_patients"),
	validateId,
	auditLogger,
	(req, res) => PatientController.getCurrentAdmission(req, res)
);

// Get detailed information for a specific admission
router.get(
	"/:id/admissions/:historyId/details",
	verifyToken,
	checkPermission("view_patients"),
	validateId,
	validateHistoryId,
	auditLogger,
	(req, res) => PatientController.getAdmissionDetails(req, res)
);

// Get specific patient by ID
router.get(
	"/:id",
	verifyToken,
	checkPermission("view_patients"),
	validateId,
	auditLogger,
	(req, res) => PatientController.getPatientById(req, res)
);

// Create new patient
router.post(
	"/",
	verifyToken,
	checkPermission("manage_patients"),
	auditLogger,
	(req, res) => PatientController.createPatient(req, res)
);

// Update patient information
router.put(
	"/:id",
	verifyToken,
	checkPermission("manage_patients"),
	validateId,
	auditLogger,
	(req, res) => PatientController.updatePatient(req, res)
);

// Admit patient
router.post(
	"/:id/admit",
	verifyToken,
	checkPermission("manage_patients"),
	validateId,
	auditLogger,
	(req, res) => PatientController.admitPatient(req, res)
);

// Discharge patient
router.post(
	"/:id/discharge",
	verifyToken,
	checkPermission("manage_patients"),
	validateId,
	auditLogger,
	(req, res) => PatientController.dischargePatient(req, res)
);

// Update diagnosis
router.put(
	"/:id/diagnosis",
	verifyToken,
	checkPermission("manage_patients"),
	validateId,
	auditLogger,
	(req, res) => PatientController.updateDiagnosis(req, res)
);

// Add service to patient
router.post(
	"/:id/services",
	verifyToken,
	checkPermission("manage_patients"),
	validateId,
	auditLogger,
	(req, res) => PatientController.addServiceToPatient(req, res)
);

// Add drug to patient
router.post(
	"/:id/drugs",
	verifyToken,
	checkPermission("manage_patients"),
	validateId,
	auditLogger,
	(req, res) => PatientController.addDrugToPatient(req, res)
);

// Stop service for patient (deactivate but keep billing)
router.patch(
	"/:id/services/:activeServiceId/stop",
	verifyToken,
	checkPermission("manage_patients"),
	validateId,
	auditLogger,
	(req, res) => PatientController.stopServiceForPatient(req, res)
);

// Completely remove service from patient (remove billing)
router.delete(
	"/:id/services/:activeServiceId",
	verifyToken,
	checkPermission("manage_patients"),
	validateId,
	auditLogger,
	(req, res) => PatientController.removeServiceFromPatient(req, res)
);

// Completely remove drug from patient (remove billing and restore inventory)
router.delete(
	"/:id/drugs/:drugUsageId",
	verifyToken,
	checkPermission("manage_patients"),
	validateId,
	auditLogger,
	(req, res) => PatientController.removeDrugFromPatient(req, res)
);

// Get patient services
router.get(
	"/:id/services",
	verifyToken,
	checkPermission("view_patients"),
	validateId,
	auditLogger,
	(req, res) => PatientController.getPatientServices(req, res)
);

router.get(
	"/:id/admissions/current/services",
	verifyToken,
	checkPermission("view_patients"),
	validateId,
	auditLogger,
	(req, res) => PatientController.getPatientServices(req, res, true))

// Get patient drugs
router.get(
	"/:id/drugs",
	verifyToken,
	checkPermission("view_patients"),
	validateId,
	auditLogger,
	(req, res) => PatientController.getPatientDrugs(req, res)
);
// Get patient drugs
router.get(
	"/:id/admissions/current/drugs",
	verifyToken,
	checkPermission("view_patients"),
	validateId,
	auditLogger,
	(req, res) => PatientController.getPatientDrugs(req, res, true)
);

export default router;
