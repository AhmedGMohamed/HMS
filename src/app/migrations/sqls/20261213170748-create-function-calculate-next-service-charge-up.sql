-- setUpDatabase.ts:700-725 verbatim; CREATE OR REPLACE
CREATE OR REPLACE FUNCTION calculate_next_service_charge(
			start_date TIMESTAMP,
			service_type service_type
		) RETURNS TIMESTAMP AS $$ BEGIN CASE
			service_type
			WHEN 'hourly' THEN RETURN start_date + (
				FLOOR(
					EXTRACT(
						EPOCH
						FROM (CURRENT_TIMESTAMP - start_date)
					) / 3600
				) + 1
			) * INTERVAL '1 hour';
	WHEN 'daily' THEN RETURN start_date + (
		FLOOR(
			EXTRACT(
				EPOCH
				FROM (CURRENT_TIMESTAMP - start_date)
			) / 86400
		) + 1
	) * INTERVAL '1 day';
	ELSE RETURN NULL;
	END CASE
	;
	END;
	$$ LANGUAGE plpgsql;
