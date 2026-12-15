// Enhanced src/app/middleware/auditLogger.middleware.ts
import { Request, Response, NextFunction } from "express";
import AuditLogModel from "../models/AuditLog.model.js";
import { CreateAuditLogDTO } from "../utils/types/auditLog.js";

export async function auditLogger(
	req: Request,
	_res: Response,
	next: NextFunction
) {
	const routeDetails: Record<string, Record<string, string>> = {
		GET: {
			// API routes
			"/api/auth/verify": "User verification",
			"/api/dashboard/statistics": "View dashboard statistics",

			// Patient routes
			"/api/patients": "View all patients",
			"/api/patients/active": "View active patients",
			"/api/patients/search": "Search patients",
			"/api/patients/suggestions": "Get patient suggestions",
			"/api/patients/:id": "View patient details",
			"/api/patients/:id/history": "View patient history",
			"/api/patients/:id/admission/current": "View current admission",

			// Service routes
			"/api/services": "View all services",
			"/api/services/search": "Search services",
			"/api/services/suggestions": "Get service suggestions",
			"/api/services/:id": "View service details",
			"/api/services/:id/drugs": "View service related drugs",

			// Price list routes
			"/api/price-lists": "View all price lists",
			"/api/price-lists/default": "View default price list",
			"/api/price-lists/:id": "View price list details",
			"/api/price-lists/:id/stats": "View price list statistics",

			// Facility routes (no GET /api/facility/logo entry: high-frequency
			// binary fetch would spam the audit log — deliberate omission)
			"/api/facility/settings": "View facility settings",
			"/api/facility/pdf-settings": "View PDF report settings",

			// User and role routes
			"/api/users": "View all users",
			"/api/users/:id": "View user details",
			"/api/roles": "View all roles",
			"/api/roles/:id": "View role details",
			"/api/roles/:id/permissions": "View role permissions",
			"/api/permissions": "View all permissions",
			"/api/permissions/:id": "View permission details",
			"/api/permissions/role/:id": "View role permissions",
			"/api/permissions/unassigned/:id": "View unassigned permissions",

			// Pharmacy routes
			"/api/pharmacy/drugs/cards": "View all drug cards",
			"/api/pharmacy/drugs/cards/:id": "View drug card details",
			"/api/pharmacy/drugs/cards/search/drug": "Search drug cards",
			"/api/pharmacy/drugs/cards/search/suggestions":
				"Get drug card suggestions",
			"/api/pharmacy/drugs/cards/monitor/low-stock":
				"View low stock drugs",
			"/api/pharmacy/drugs/cards/monitor/near-expiry":
				"View near expiry drugs",
			"/api/pharmacy/drugs/shipments": "View all drug shipments",
			"/api/pharmacy/drugs/shipments/:id": "View drug shipment details",
			"/api/pharmacy/drugs/shipments/drug/:id": "View shipments by drug",
			"/api/pharmacy/drugs/shipments/warehouse/:id":
				"View shipments by warehouse",
			"/api/pharmacy/drugs/transactions": "View all drug transactions",
			"/api/pharmacy/drugs/transactions/:id":
				"View drug transaction details",
			"/api/pharmacy/drugs/transactions/search/filtered":
				"Search filtered transactions",
			"/api/pharmacy/drugs/transactions/reports/summary":
				"View transaction summary",
			"/api/pharmacy/usages": "View all drug usages",
			"/api/pharmacy/usages/:id": "View drug usage details",
			"/api/pharmacy/usages/monitor/pending": "View pending drug usages",
			"/api/pharmacy/usages/history": "View drug usage history",
			"/api/pharmacy/warehouses": "View all warehouses",

			// Medical supplies routes
			"/api/pharmacy/medical-supplies": "Fetched medical supplies list",
			"/api/pharmacy/medical-supplies/:id": "Fetched medical supply details",
			"/api/pharmacy/medical-supplies/search/supplies": "Searched medical supplies",
			"/api/pharmacy/medical-supplies/search/suggestions":
				"Fetched medical supply suggestions",
			"/api/pharmacy/medical-supplies/monitor/low-stock":
				"Fetched low-stock medical supplies",
			"/api/pharmacy/medical-supply-usages": "Fetched medical supply usages",
			"/api/pharmacy/medical-supply-usages/:id":
				"Fetched medical supply usage details",
			"/api/pharmacy/medical-supply-usages/pending/administrations":
				"Fetched pending medical supply administrations",
			"/api/pharmacy/medical-supply-usages/history":
				"Fetched medical supply usage history",
			"/api/pharmacy/medical-supply-usages/summary":
				"Fetched medical supply usage summary",
			"/api/pharmacy/medical-supply-usages/available-shipments/:supplyId":
				"Fetched available medical supply shipments",
			"/api/pharmacy/medical-supply-shipments": "Fetched medical supply shipments",
			"/api/pharmacy/medical-supply-shipments/:id":
				"Fetched medical supply shipment details",
			"/api/pharmacy/medical-supply-shipments/supply/:id":
				"Fetched shipments by medical supply",
			"/api/pharmacy/medical-supply-shipments/warehouse/:id":
				"Fetched shipments by warehouse",

			// Employee routes
			"/api/employees": "View all employees",
			"/api/employees/:id": "View employee details",
			"/api/employees/search": "Search employees by name",
			"/api/doctors": "View all doctors",
			"/api/doctors/:id": "View doctor details",
			"/api/doctors/search": "Search doctors by name",
			"/api/employee-payments": "View all employee payments",
			"/api/employee-payments/:id": "View employee payment details",
			"/api/employee-payments/unpaid-system":
				"View unpaid system-generated payments",
			"/api/employee-payments/paid/employee/:id":
				"View paid payments by employee",
			"/api/employee-payments/employee/:id": "View payments by employee",
			"/api/clock-ins": "View all clock-ins",
			"/api/clock-ins/:id": "View clock-in details",
			"/api/clock-ins/employee/:id": "View clock-ins by employee",

			// Page routes
			"/dashboard": "View dashboard page",
			"/admin/users": "View system users page",
			"/admin/roles": "View system roles page",
			"/admin/permissions": "View system permissions page",
			"/services": "View services page",
			"/price-lists": "View price lists page",
			"/drugs": "View pharmacy page",
			"/employees": "View employees page",
			"/doctors": "View doctors page",
			"/clocking": "View clocking page"
		},
		POST: {
			"/api/auth/login": "User login",

			// Patient routes
			"/api/patients": "Create patient",
			"/api/patients/:id/admit": "Admit patient",
			"/api/patients/:id/discharge": "Discharge patient",
			"/api/patients/:id/services": "Add service to patient",

			// Service routes
			"/api/services": "Create service",

			// Price list routes
			"/api/price-lists": "Create price list",

			// Facility routes
			"/api/facility/logo": "Upload facility logo",

			// User and role routes
			"/api/users": "Create user",
			"/api/roles": "Create role",
			"/api/permissions": "Create permission",

			// Pharmacy routes
			"/api/pharmacy/drugs/cards": "Create drug card",
			"/api/pharmacy/drugs/shipments": "Create drug shipment",
			"/api/pharmacy/drugs/transactions": "Create drug transaction",
			"/api/pharmacy/usages": "Create drug usage",

			// Medical supplies routes
			"/api/pharmacy/medical-supplies": "Created a medical supply",
			"/api/pharmacy/medical-supply-usages/patient/:patientId":
				"Dispensed medical supply to patient",
			"/api/pharmacy/medical-supply-shipments": "Created a medical supply shipment",

			// Employee routes
			"/api/employees": "Create employee",
			"/api/doctors": "Create doctor",
			"/api/employee-payments": "Create employee payment",
			"/api/clock-ins": "Create clock-in"
		},
		PUT: {
			// Patient routes
			"/api/patients/:id": "Update patient",
			"/api/patients/:id/diagnosis": "Update patient diagnosis",

			// Service routes
			"/api/services/:id": "Update service",

			// Price list routes
			"/api/price-lists/:id": "Update price list",

			// Facility routes
			"/api/facility/settings": "Update facility settings",
			"/api/facility/pdf-settings/:report_type": "Update PDF report settings",

			// User and role routes
			"/api/users/:id": "Update user",
			"/api/roles/:id": "Update role",
			"/api/roles/:id/permissions": "Update role permissions",
			"/api/permissions/:id": "Update permission",

			// Pharmacy routes
			"/api/pharmacy/drugs/cards/:id": "Update drug card",
			"/api/pharmacy/drugs/shipments/:id": "Update drug shipment",
			"/api/pharmacy/usages/:id": "Update drug usage",

			// Medical supplies routes
			"/api/pharmacy/medical-supplies/:id": "Updated a medical supply",
			"/api/pharmacy/medical-supply-shipments/:id":
				"Updated a medical supply shipment",

			// Employee routes
			"/api/employees/:id": "Update employee",
			"/api/doctors/:id": "Update doctor",
			"/api/employee-payments/:id": "Update employee payment",
			"/api/employee-payments/:id/paid": "Mark employee payment as paid",
			"/api/employee-payments/:id/void": "Void employee payment",
			"/api/clock-ins/:id": "Update clock-in"
		},
		DELETE: {
			// Patient routes
			"/api/patients/:id/services/:activeServiceId":
				"Remove service from patient",

			// Service routes
			"/api/services/:id": "Delete service",

			// Price list routes
			"/api/price-lists/:id": "Delete price list",

			// Facility routes
			"/api/facility/logo": "Delete facility logo",

			// User and role routes
			"/api/users/:id": "Delete user",
			"/api/roles/:id": "Delete role",
			"/api/permissions/:id": "Delete permission",

			// Pharmacy routes
			"/api/pharmacy/drugs/cards/:id": "Delete drug card",
			"/api/pharmacy/drugs/shipments/:id": "Delete drug shipment",
			"/api/pharmacy/usages/:id": "Delete drug usage",

			// Medical supplies routes
			"/api/pharmacy/medical-supplies/:id": "Deleted a medical supply",
			"/api/pharmacy/medical-supply-usages/patient/:patientId/:usageId":
				"Removed medical supply from patient",
			"/api/pharmacy/medical-supply-shipments/:id":
				"Deleted a medical supply shipment",

			// Employee routes
			"/api/employees/:id": "Delete employee",
			"/api/doctors/:id": "Delete doctor"
		},
		PATCH: {},
		actionTypes: {
			GET: "View",
			POST: "Create",
			PUT: "Update",
			DELETE: "Delete",
			PATCH: "Update"
		}
	};

	console.log(`${req.method} ${req.originalUrl}`);

	const editedUrl = getUrlWithoutParams(req.originalUrl, req.params);

	// Audit rows are only for authenticated calls: without a user the
	// FK-backed insert (user_id defaulting to 0) would fail the request.
	// Soft-skip the write and let the request proceed normally.
	if (req.user?.userId) {
		const log: CreateAuditLogDTO = {
			user_id: req.user.userId,
			action_type: routeDetails["actionTypes"][req.method],
			details: {
				url: req.originalUrl,
				params: req.params,
				query: req.query as Record<string, string | number>,
				body: req.body,
				description: routeDetails[req.method][editedUrl] || "Unknown"
			}
		};

		await AuditLogModel.createAuditLog(log);
	}

	next();
}

function getUrlWithoutParams(
	originalUrl: string,
	params: { [key: string]: string }
): string {
	// Strip the query string first so route matching sees the bare path
	// (Express originalUrl includes "?…" whenever a query is present).
	const pathOnly = originalUrl.split("?")[0];
	let editedUrl = pathOnly;
	const paramKeys = Object.keys(params);

	if (paramKeys) {
		let lastAccessedKey = 0;

		editedUrl = pathOnly
			.split("/")
			.map((subPath: string) => {
				if (
					subPath.includes(params[`${paramKeys[lastAccessedKey]}`]) &&
					lastAccessedKey < paramKeys.length
				) {
					// Emit the actual param name (":activeServiceId",
					// ":patientId", ...) not a blanket ":id": collapsing
					// every param to ":id" made multi-param description
					// keys unreachable. Single-param routes are named
					// "id" in the route map, so they are unaffected.
					const placeholder = `:${paramKeys[lastAccessedKey]}`;
					lastAccessedKey++;
					return placeholder;
				}
				return subPath;
			})
			.join("/");
	}
	return editedUrl;
}
