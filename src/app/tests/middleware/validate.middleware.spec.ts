import type { NextFunction, Request, Response } from "express";
import {
	validateId,
	validateHistoryId,
	validateSearchTerm,
	validatePrefix
} from "../../middleware/validate.middleware.js";

(process.env.NODE_ENV === "test" ? describe : xdescribe)(
	"validate middleware",
	() => {
		let nextFunction: jasmine.Spy;
		let statusSpy: jasmine.Spy;
		let jsonSpy: jasmine.Spy;

		beforeEach(() => {
			nextFunction = jasmine.createSpy("next");
			jsonSpy = jasmine.createSpy("json");
			statusSpy = jasmine
				.createSpy("status")
				.and.returnValue({ json: jsonSpy });
		});

		function mockRes(): Response {
			return { status: statusSpy } as unknown as Response;
		}

		it("validateId accepts a numeric id and normalizes it", () => {
			const req = {
				params: { id: "42" }
			} as unknown as Request;

			validateId(req, mockRes(), nextFunction as unknown as NextFunction);

			expect(nextFunction).toHaveBeenCalled();
			expect(req.params.id).toBe("42");
		});

		it("validateId normalizes leading zeros", () => {
			const req = {
				params: { id: "007" }
			} as unknown as Request;

			validateId(req, mockRes(), nextFunction as unknown as NextFunction);

			expect(nextFunction).toHaveBeenCalled();
			expect(req.params.id).toBe("7");
		});

		it("validateId rejects a non-numeric id with 400", () => {
			const req = {
				params: { id: "abc" }
			} as unknown as Request;

			validateId(req, mockRes(), nextFunction as unknown as NextFunction);

			expect(statusSpy).toHaveBeenCalledWith(400);
			expect(jsonSpy).toHaveBeenCalledWith({
				error: "Invalid ID parameter"
			});
			expect(nextFunction).not.toHaveBeenCalled();
		});

		it("validateHistoryId accepts a positive history id", () => {
			const req = {
				params: { historyId: "5" }
			} as unknown as Request;

			validateHistoryId(
				req,
				mockRes(),
				nextFunction as unknown as NextFunction
			);

			expect(nextFunction).toHaveBeenCalled();
		});

		it("validateHistoryId rejects zero and negative ids", () => {
			for (const historyId of ["0", "-3"]) {
				const req = {
					params: { historyId }
				} as unknown as Request;
				validateHistoryId(
					req,
					mockRes(),
					nextFunction as unknown as NextFunction
				);
			}

			expect(statusSpy).toHaveBeenCalledWith(400);
			expect(jsonSpy).toHaveBeenCalledWith({
				error: "Valid history ID is required"
			});
			expect(nextFunction).not.toHaveBeenCalled();
		});

		it("validateHistoryId rejects a non-numeric id", () => {
			const req = {
				params: { historyId: "xyz" }
			} as unknown as Request;

			validateHistoryId(
				req,
				mockRes(),
				nextFunction as unknown as NextFunction
			);

			expect(statusSpy).toHaveBeenCalledWith(400);
			expect(nextFunction).not.toHaveBeenCalled();
		});

		it("validateSearchTerm accepts a present search term", () => {
			const req = {
				query: { q: "smith" }
			} as unknown as Request;

			validateSearchTerm(
				req,
				mockRes(),
				nextFunction as unknown as NextFunction
			);

			expect(nextFunction).toHaveBeenCalled();
		});

		it("validateSearchTerm rejects missing and blank search terms", () => {
			for (const query of [{}, { q: "   " }]) {
				const req = { query } as unknown as Request;
				validateSearchTerm(
					req,
					mockRes(),
					nextFunction as unknown as NextFunction
				);
			}

			expect(statusSpy).toHaveBeenCalledWith(400);
			expect(jsonSpy).toHaveBeenCalledWith({
				error: "Search term is required"
			});
			expect(nextFunction).not.toHaveBeenCalled();
		});

		it("validatePrefix accepts a present prefix", () => {
			const req = {
				query: { prefix: "Sm" }
			} as unknown as Request;

			validatePrefix(
				req,
				mockRes(),
				nextFunction as unknown as NextFunction
			);

			expect(nextFunction).toHaveBeenCalled();
		});

		it("validatePrefix rejects missing and blank prefixes", () => {
			for (const query of [{}, { prefix: "  " }]) {
				const req = { query } as unknown as Request;
				validatePrefix(
					req,
					mockRes(),
					nextFunction as unknown as NextFunction
				);
			}

			expect(statusSpy).toHaveBeenCalledWith(400);
			expect(jsonSpy).toHaveBeenCalledWith({
				error: "Prefix is required"
			});
			expect(nextFunction).not.toHaveBeenCalled();
		});
	}
);
