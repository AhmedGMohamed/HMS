import DoctorModel from "../../models/Doctor.model.js";
import { dbHelper, TestData } from "../helpers/db.helper.js";

/**
 * Phase 6.7 — doctor service-price overrides, DB-backed.
 *
 * Covers the upsert (`setDoctorServicePrice`), the removal path
 * (`deleteDoctorServicePrice`) and the read model
 * (`getDoctorServicePrices`). Assertions are on real rows, not SQL
 * text (this suite was a pool-spy mock before the Slice-3 rewrite).
 * The xdescribe NODE_ENV guard from the mock era is retained.
 */
(process.env.NODE_ENV === "test" ? describe : xdescribe)(
	"DoctorModel — service price overrides",
	() => {
		let insertedData: TestData;
		let doctorId: number;
		let otherDoctorId: number;
		let roomServiceId: number;
		let medicalCheckServiceId: number;

		beforeEach(async () => {
			await dbHelper.clearDatabase();
			insertedData = await dbHelper.seedDatabase();
			doctorId = insertedData.doctors.johnSmith.doctor_id;
			otherDoctorId = insertedData.doctors.sarahJohnson.doctor_id;
			roomServiceId = insertedData.services.roomService.service_id;
			medicalCheckServiceId =
				insertedData.services.medicalCheck.service_id;
		});

		it("should upsert a service price override and read it back", async () => {
			await DoctorModel.setDoctorServicePrice(doctorId, roomServiceId, 250.5);

			const rows = await DoctorModel.getDoctorServicePrices(doctorId);
			expect(rows.length).toBe(1);
			expect(rows[0].doctor_id).toBe(doctorId);
			expect(rows[0].service_id).toBe(roomServiceId);
			expect(rows[0].service_name).toBe("Room Service");
			expect(Number(rows[0].price)).toBe(250.5);
		});

		it("should update-in-place on a second upsert for the same doctor+service", async () => {
			await DoctorModel.setDoctorServicePrice(doctorId, roomServiceId, 100);
			await DoctorModel.setDoctorServicePrice(doctorId, roomServiceId, 175.25);

			const rows = await DoctorModel.getDoctorServicePrices(doctorId);
			expect(rows.length).toBe(1);
			expect(Number(rows[0].price)).toBe(175.25);
		});

		it("should scope overrides by doctor and by service", async () => {
			await DoctorModel.setDoctorServicePrice(doctorId, roomServiceId, 250.5);
			await DoctorModel.setDoctorServicePrice(
				doctorId,
				medicalCheckServiceId,
				80
			);
			await DoctorModel.setDoctorServicePrice(
				otherDoctorId,
				roomServiceId,
				300
			);

			const mine = await DoctorModel.getDoctorServicePrices(doctorId);
			expect(mine.length).toBe(2);
			const roomMine = mine.find((r) => r.service_id === roomServiceId);
			expect(Number(roomMine!.price)).toBe(250.5);

			const theirs = await DoctorModel.getDoctorServicePrices(otherDoctorId);
			expect(theirs.length).toBe(1);
			expect(Number(theirs[0].price)).toBe(300);

			// The other doctor's upsert for the same service did not touch mine.
			const mineAfter = await DoctorModel.getDoctorServicePrices(doctorId);
			const roomMineAfter = mineAfter.find(
				(r) => r.service_id === roomServiceId
			);
			expect(Number(roomMineAfter!.price)).toBe(250.5);
		});

		it("should delete only the targeted doctor+service override", async () => {
			await DoctorModel.setDoctorServicePrice(doctorId, roomServiceId, 250.5);
			await DoctorModel.setDoctorServicePrice(
				doctorId,
				medicalCheckServiceId,
				80
			);

			await DoctorModel.deleteDoctorServicePrice(doctorId, roomServiceId);

			const rows = await DoctorModel.getDoctorServicePrices(doctorId);
			expect(rows.length).toBe(1);
			expect(rows[0].service_id).toBe(medicalCheckServiceId);

			// Deleting a pair that does not exist is a no-op, not an error.
			await DoctorModel.deleteDoctorServicePrice(doctorId, roomServiceId);
			const after = await DoctorModel.getDoctorServicePrices(doctorId);
			expect(after.length).toBe(1);
		});
	}
);
