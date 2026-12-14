import type { NextFunction, Request, Response } from "express";
import {
	errorHandler,
	type ApiError
} from "../../middleware/errorHandler.middleware.js";

// Unit-only coverage per A1: errorHandler stays unwired in index.ts.
(process.env.NODE_ENV === "test" ? describe : xdescribe)(
	"errorHandler middleware",
	() => {
		let statusSpy: jasmine.Spy;
		let jsonSpy: jasmine.Spy;
		let req: Request;
		let res: Response;
		const next = (() => undefined) as unknown as NextFunction;

		beforeEach(() => {
			jsonSpy = jasmine.createSpy("json");
			statusSpy = jasmine
				.createSpy("status")
				.and.returnValue({ json: jsonSpy });
			res = { status: statusSpy } as unknown as Response;
			req = { path: "/api/probe" } as unknown as Request;
		});

		it("should use the error's statusCode and message with the request path", () => {
			const err = new Error("Forbidden thing") as ApiError;
			err.statusCode = 403;

			errorHandler(err, req, res, next);

			expect(statusSpy).toHaveBeenCalledWith(403);
			expect(jsonSpy).toHaveBeenCalledWith({
				error: "Forbidden thing",
				path: "/api/probe"
			});
		});

		it("should default to 500 for a plain Error and keep its message", () => {
			errorHandler(new Error("boom"), req, res, next);

			expect(statusSpy).toHaveBeenCalledWith(500);
			expect(jsonSpy).toHaveBeenCalledWith({
				error: "boom",
				path: "/api/probe"
			});
		});

		it("should fall back to Internal Server Error for an empty message", () => {
			errorHandler(new Error(""), req, res, next);

			expect(statusSpy).toHaveBeenCalledWith(500);
			expect(jsonSpy).toHaveBeenCalledWith({
				error: "Internal Server Error",
				path: "/api/probe"
			});
		});

		it("should fall back to 500 when statusCode is 0", () => {
			const err = new Error("zero status") as ApiError;
			err.statusCode = 0;

			errorHandler(err, req, res, next);

			expect(statusSpy).toHaveBeenCalledWith(500);
			expect(jsonSpy).toHaveBeenCalledWith({
				error: "zero status",
				path: "/api/probe"
			});
		});

		it("should handle unknown error shapes without a message", () => {
			const err = { statusCode: 418 } as ApiError;

			errorHandler(err, req, res, next);

			expect(statusSpy).toHaveBeenCalledWith(418);
			expect(jsonSpy).toHaveBeenCalledWith({
				error: "Internal Server Error",
				path: "/api/probe"
			});
		});
	}
);
