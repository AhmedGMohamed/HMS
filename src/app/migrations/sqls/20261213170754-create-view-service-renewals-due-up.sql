-- setUpDatabase.ts:589-649 verbatim; CREATE OR REPLACE
CREATE OR REPLACE VIEW ServiceRenewalsDue AS
	SELECT aps.active_service_id,
		aps.patient_id,
		p.name as patient_name,
		aps.service_id,
		s.name as service_name,
		s.service_type,
		s.auto_renew,
		aps.start_date,
		ph.bill_id,
		sp.price,
		CASE
			WHEN s.service_type = 'hourly' THEN aps.start_date + (
				FLOOR(
					EXTRACT(
						EPOCH
						FROM (CURRENT_TIMESTAMP - aps.start_date)
					) / 3600
				) + 1
			) * INTERVAL '1 hour'
			WHEN s.service_type = 'daily' THEN aps.start_date + (
				FLOOR(
					EXTRACT(
						EPOCH
						FROM (CURRENT_TIMESTAMP - aps.start_date)
					) / 86400
				) + 1
			) * INTERVAL '1 day'
			ELSE NULL
		END as next_charge_time
	FROM ActivePatientService aps
		JOIN Service s ON aps.service_id = s.service_id
		JOIN Patient p ON aps.patient_id = p.patient_id
		JOIN PatientHistory ph ON p.patient_id = ph.patient_id
		AND ph.discharge_time IS NULL
		JOIN ServicePrice sp ON s.service_id = sp.service_id
		JOIN PriceList pl ON sp.pricelist_id = pl.pricelist_id
	WHERE aps.is_active = true
		AND p.is_active = true
		AND s.auto_renew = true
		AND s.service_type IN ('hourly', 'daily')
		AND pl.is_default = true
		AND CASE
			WHEN s.service_type = 'hourly' THEN CURRENT_TIMESTAMP >= aps.start_date + (
				FLOOR(
					EXTRACT(
						EPOCH
						FROM (CURRENT_TIMESTAMP - aps.start_date)
					) / 3600
				)
			) * INTERVAL '1 hour'
			WHEN s.service_type = 'daily' THEN CURRENT_TIMESTAMP >= aps.start_date + (
				FLOOR(
					EXTRACT(
						EPOCH
						FROM (CURRENT_TIMESTAMP - aps.start_date)
					) / 86400
				)
			) * INTERVAL '1 day'
			ELSE false
		END;
