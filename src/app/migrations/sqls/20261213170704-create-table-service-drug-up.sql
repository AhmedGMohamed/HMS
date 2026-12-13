-- setUpDatabase.ts:304-308 verbatim (CREATE TABLE IF NOT EXISTS)
CREATE TABLE IF NOT EXISTS ServiceDrug (
		service_id INTEGER REFERENCES Service(service_id),
		drug_id INTEGER REFERENCES DrugCard(drug_id),
		PRIMARY KEY (service_id, drug_id)
	);
