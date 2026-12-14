import { Router } from "express";
import { WarehouseController } from "../controllers/Warehouse.controller.js";
import {
	checkPermission,
	verifyToken
} from "../middleware/auth.middleware.js";
import { auditLogger } from "../middleware/auditLogger.middleware.js";

const router = Router();
const warehouseController = new WarehouseController();

// Apply authentication middleware to all routes
router.use(verifyToken, checkPermission("manage_pharmacy"));

// Get all warehouses
router.get(
	"/",
	auditLogger,
	warehouseController.getAllWarehouses.bind(warehouseController)
);

// Get warehouse by ID
router.get(
	"/:id",
	auditLogger,
	warehouseController.getWarehouseById.bind(warehouseController)
);

// Create new warehouse
router.post(
	"/",
	auditLogger,
	warehouseController.createWarehouse.bind(warehouseController)
);

// Update warehouse
router.put(
	"/:id",
	auditLogger,
	warehouseController.updateWarehouse.bind(warehouseController)
);

// Delete warehouse
router.delete(
	"/:id",
	auditLogger,
	warehouseController.deleteWarehouse.bind(warehouseController)
);

// Separated inventory/shipments by stock type (drug vs medical supply
// are never mixed in one result set).
router.get(
	"/:id/inventory/drugs",
	auditLogger,
	warehouseController.getWarehouseInventory.bind(warehouseController)
);

router.get(
	"/:id/inventory/medical-supplies",
	auditLogger,
	warehouseController.getWarehouseMedicalSupplyInventory.bind(warehouseController)
);

router.get(
	"/:id/shipments/drugs",
	auditLogger,
	warehouseController.getWarehouseShipments.bind(warehouseController)
);

router.get(
	"/:id/shipments/medical-supplies",
	auditLogger,
	warehouseController.getWarehouseMedicalSupplyShipments.bind(warehouseController)
);

export default router;
