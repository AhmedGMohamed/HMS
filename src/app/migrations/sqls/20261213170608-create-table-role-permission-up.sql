-- setUpDatabase.ts:71-75 verbatim (CREATE TABLE IF NOT EXISTS)
CREATE TABLE IF NOT EXISTS RolePermission (
		role_id INTEGER REFERENCES Role(role_id),
		permission_id INTEGER REFERENCES Permission(permission_id),
		PRIMARY KEY (role_id, permission_id)
	);
