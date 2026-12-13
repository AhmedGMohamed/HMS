-- setUpDatabase.ts:776-832 guarded/name-based transform (WHERE NOT EXISTS; RolePermission by Admin+manage_settings/manage_users names; User role_id by name subqueries; bcrypt literals byte-identical :825/:827) + SET timezone :831-832
-- Guards hardened: every role-name lookup is case-insensitive (LOWER), so a pre-existing lowercase 'admin'/'system' role suppresses the Role insert AND resolves the seeded Users' role_id; scalar role subqueries use ORDER BY role_id LIMIT 1 so duplicate-case roles (e.g. both 'Admin' and 'admin') resolve to the lowest matching id instead of raising a cardinality error. PriceList guard checks is_default only (PriceList.name has no UNIQUE constraint): a pre-existing non-default pricelist named 'Default' no longer suppresses creating a true default (a second 'Default' row may be created in that case, ensuring get_default_pricelist_id() is non-NULL).
INSERT INTO Permission (feature_name, description) SELECT 'view_dashboard', 'Can view admin dashboard and statistics' WHERE NOT EXISTS (SELECT 1 FROM Permission p WHERE p.feature_name = 'view_dashboard');
INSERT INTO Permission (feature_name, description) SELECT 'manage_patients', 'Can manage patient records' WHERE NOT EXISTS (SELECT 1 FROM Permission p WHERE p.feature_name = 'manage_patients');
INSERT INTO Permission (feature_name, description) SELECT 'view_patients', 'Can view patient records' WHERE NOT EXISTS (SELECT 1 FROM Permission p WHERE p.feature_name = 'view_patients');
INSERT INTO Permission (feature_name, description) SELECT 'manage_services', 'Can manage services' WHERE NOT EXISTS (SELECT 1 FROM Permission p WHERE p.feature_name = 'manage_services');
INSERT INTO Permission (feature_name, description) SELECT 'manage_billing', 'Can manage billing' WHERE NOT EXISTS (SELECT 1 FROM Permission p WHERE p.feature_name = 'manage_billing');
INSERT INTO Permission (feature_name, description) SELECT 'manage_pharmacy', 'Can manage pharmacy' WHERE NOT EXISTS (SELECT 1 FROM Permission p WHERE p.feature_name = 'manage_pharmacy');
INSERT INTO Permission (feature_name, description) SELECT 'manage_supplies', 'Can manage medical supplies and inventory' WHERE NOT EXISTS (SELECT 1 FROM Permission p WHERE p.feature_name = 'manage_supplies');
INSERT INTO Permission (feature_name, description) SELECT 'manage_shipments', 'Can manage/edit shipments' WHERE NOT EXISTS (SELECT 1 FROM Permission p WHERE p.feature_name = 'manage_shipments');
INSERT INTO Permission (feature_name, description) SELECT 'manage_insurance', 'Can manage insurance companies and their payments' WHERE NOT EXISTS (SELECT 1 FROM Permission p WHERE p.feature_name = 'manage_insurance');
INSERT INTO Permission (feature_name, description) SELECT 'manage_employees', 'Can manage employees' WHERE NOT EXISTS (SELECT 1 FROM Permission p WHERE p.feature_name = 'manage_employees');
INSERT INTO Permission (feature_name, description) SELECT 'view_vault', 'Can view vault details' WHERE NOT EXISTS (SELECT 1 FROM Permission p WHERE p.feature_name = 'view_vault');
INSERT INTO Permission (feature_name, description) SELECT 'manage_vault', 'Can manage vault and add vault payments' WHERE NOT EXISTS (SELECT 1 FROM Permission p WHERE p.feature_name = 'manage_vault');
INSERT INTO Permission (feature_name, description) SELECT 'manage_reports', 'Can access reports' WHERE NOT EXISTS (SELECT 1 FROM Permission p WHERE p.feature_name = 'manage_reports');
INSERT INTO Permission (feature_name, description) SELECT 'manage_settings', 'Can manage system settings' WHERE NOT EXISTS (SELECT 1 FROM Permission p WHERE p.feature_name = 'manage_settings');
INSERT INTO Permission (feature_name, description) SELECT 'manage_users', 'Can manage users' WHERE NOT EXISTS (SELECT 1 FROM Permission p WHERE p.feature_name = 'manage_users');
INSERT INTO Permission (feature_name, description) SELECT 'manage_prices', 'Can manage price lists' WHERE NOT EXISTS (SELECT 1 FROM Permission p WHERE p.feature_name = 'manage_prices');
INSERT INTO Permission (feature_name, description) SELECT 'manage_payments', 'Can manage employee payments' WHERE NOT EXISTS (SELECT 1 FROM Permission p WHERE p.feature_name = 'manage_payments');
INSERT INTO Permission (feature_name, description) SELECT 'manage_clocking', 'Can manage employee clock-in/out' WHERE NOT EXISTS (SELECT 1 FROM Permission p WHERE p.feature_name = 'manage_clocking');
INSERT INTO Permission (feature_name, description) SELECT 'view_reports', 'Can view facility reports' WHERE NOT EXISTS (SELECT 1 FROM Permission p WHERE p.feature_name = 'view_reports');
INSERT INTO Permission (feature_name, description) SELECT 'view_only', 'Can only view records' WHERE NOT EXISTS (SELECT 1 FROM Permission p WHERE p.feature_name = 'view_only');
INSERT INTO Role (name, is_system) SELECT 'Admin', FALSE WHERE NOT EXISTS (SELECT 1 FROM Role WHERE LOWER(name) = 'admin');
INSERT INTO Role (name, is_system) SELECT 'System', TRUE WHERE NOT EXISTS (SELECT 1 FROM Role WHERE LOWER(name) = 'system');
INSERT INTO RolePermission (role_id, permission_id)
SELECT r.role_id, p.permission_id FROM Role r, Permission p
WHERE r.role_id = (SELECT role_id FROM Role WHERE LOWER(name) = LOWER('Admin') ORDER BY role_id LIMIT 1) AND p.feature_name IN ('manage_settings', 'manage_users')
ON CONFLICT DO NOTHING;
INSERT INTO "User" (username, password_hash, role_id, is_system) SELECT 'admin', '$2a$10$5wtO8QuMZ3X62mmnwXzyXu3ZPKeSxJsafylPqLVLQG8dpTOxR0PdO', (SELECT role_id FROM Role WHERE LOWER(name) = LOWER('Admin') ORDER BY role_id LIMIT 1), FALSE WHERE NOT EXISTS (SELECT 1 FROM "User" u WHERE u.username = 'admin');
INSERT INTO "User" (username, password_hash, role_id, is_system) SELECT 'system', '$2a$10$yYxnEDZ6MLLzxXHn/T.ba.mm/F.9drU/l0E6QbPi/l72KSp7dciuS', (SELECT role_id FROM Role WHERE LOWER(name) = LOWER('System') ORDER BY role_id LIMIT 1), TRUE WHERE NOT EXISTS (SELECT 1 FROM "User" u WHERE u.username = 'system');
INSERT INTO PriceList (name, is_default) SELECT 'Default', TRUE WHERE NOT EXISTS (SELECT 1 FROM PriceList WHERE is_default = TRUE);
INSERT INTO Warehouse (name, location) SELECT 'Default', 'Default' WHERE NOT EXISTS (SELECT 1 FROM Warehouse WHERE name = 'Default');
SET timezone TO 'Africa/Cairo';
SET TIME ZONE 'Africa/Cairo';
