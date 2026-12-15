/**
 * PDF export for Vault report dialogs — Phase 6.9 plan A10 (port of the
 * legacy `createCustomReport` flow via the shared `lib/pdfShell`).
 *
 * English-only labels (legacy parity — PDFs are not localized); the
 * date-range header uses en-GB formatting. Body: a header block with the
 * report period + record count, then the full data table built from the
 * same `REPORT_COLUMNS` config as the on-screen dialog.
 */
import { formatReportCell } from "@/pages/Vault/report/formatReportCell"
import {
	REPORT_COLUMN_LABELS,
	REPORT_COLUMNS,
	REPORT_TITLE_LABELS,
} from "@/pages/Vault/report/reportConfig"
import type { DateRange, ReportRow, ReportType } from "@/pages/Vault/types/vault"
import { openPdfShellDoc, type PdfFacilityChrome } from "@/lib/pdfShell"
import type { TFunction } from "i18next"

/** `d MMM yyyy` en-GB range header (legacy parity). */
function formatEnGb(date: Date): string {
	return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
}

/**
 * Determine optimal column width based on column kind and id.
 * Text columns with potentially long content get flexible "*" width.
 * Fixed-width columns (IDs, dates, currency, status) get "auto".
 */
function getColumnWidth(column: { id: string; kind: string }): string | number {
	// Columns that typically have long text content → flexible width
	const flexibleColumns = new Set([
		"patientName",
		"description",
		"drugName",
		"supplyName",
		"employeeName",
		"insuranceName",
		"manufacturer",
		"warehouseName",
		"extraPaymentType",
		"saleType",
		"transactionType",
		"paymentType",
		"discountType",
		"employeeType",
		"addedBy",
		"paidBy",
	])

	// Columns with predictable/fixed width → auto
	const autoColumns = new Set([
		"billId",
		"paymentId",
		"shipmentId",
		"transactionId",
		"generatedAt",
		"updatedAt",
		"paymentTime",
		"issuedTimestamp",
		"paidTimestamp",
		"receivedDate",
		"timestamp",
		"paymentFrom",
		"paymentTo",
		"expiryDate",
		"servicesTotal",
		"drugsTotal",
		"suppliesTotal",
		"medicalTestsAmount",
		"discountAmount",
		"paidAmount",
		"totalAmount",
		"administrativeExpenses",
		"vatAmount",
		"paymentAmount",
		"buyQuantity",
		"buyPrice",
		"totalCost",
		"quantity",
		"price",
		"totalRevenue",
		"totalQuantitySold",
		"totalProfit",
		"transactionCount",
		"paymentAmount",
		"extraAmount",
		"isPaid",
		"discount",
	])

	if (flexibleColumns.has(column.id)) {
		return "*"
	}

	if (autoColumns.has(column.id)) {
		return "auto"
	}

	// Fallback by kind
	switch (column.kind) {
		case "text":
			return "*"
		case "date":
		case "currency":
		case "number":
		case "status":
		case "paymentType":
		case "discountValue":
			return "auto"
		default:
			return "*"
	}
}

export interface BuildVaultReportPdfInputs {
	reportType: ReportType
	range: DateRange
	rows: ReportRow[]
	t: TFunction
	facilityPdf?: PdfFacilityChrome
}

export async function buildVaultReportPdf(inputs: BuildVaultReportPdfInputs): Promise<void> {
	const { reportType, range, rows, t, facilityPdf } = inputs

	const columns = REPORT_COLUMNS[reportType]
	const headerRow = columns.map((column) => ({
		text: REPORT_COLUMN_LABELS[column.id] ?? column.id,
		bold: true,
		fontSize: 8,
		color: "#ffffff",
		fillColor: "#075985",
	}))

	const bodyRows = rows.map((row) =>
		columns.map((column) => ({
			text: formatReportCell(row, column, t, "en"),
			fontSize: 8,
			color: "#0f172a",
		}))
	)

	// Use smart column widths instead of equal "*" for all columns
	const columnWidths = columns.map(getColumnWidth)

	const table = {
		table: {
			headerRows: 1,
			widths: columnWidths,
			body: [headerRow, ...bodyRows],
		},
		layout: {
			fillColor: (rowIndex: number) => (rowIndex % 2 === 0 ? "#ffffff" : "#f6f8fb"),
			hLineColor: () => "#e2e8f0",
			vLineColor: () => "#e2e8f0",
			hLineWidth: () => 0.5,
			vLineWidth: () => 0.5,
		},
	}

	const periodLine = {
		text: `${formatEnGb(range.from)} — ${formatEnGb(range.to)}   ·   ${rows.length} ${t("vault.report.totalRecords")}`,
		fontSize: 9,
		color: "#475569",
		margin: [0, 0, 0, 10],
	}

	await openPdfShellDoc(
		{
			title: `${REPORT_TITLE_LABELS[reportType]} Report`,
			content: [periodLine, table],
		},
		{ t, language: "en", facilityPdf }
	)
}
