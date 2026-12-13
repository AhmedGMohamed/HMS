-- down for create-function-calculate-next-service-charge
DROP FUNCTION IF EXISTS calculate_next_service_charge(TIMESTAMP, service_type);
