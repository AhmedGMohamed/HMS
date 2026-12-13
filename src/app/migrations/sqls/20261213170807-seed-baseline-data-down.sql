-- down for seed-baseline-data
DELETE FROM RolePermission rp USING Role r, Permission p WHERE rp.role_id = r.role_id AND rp.permission_id = p.permission_id AND r.name = 'Admin' AND p.feature_name IN ('manage_settings', 'manage_users');
DELETE FROM "User" WHERE username IN ('admin', 'system');
DELETE FROM Role WHERE LOWER(name) IN ('admin', 'system');
DELETE FROM Permission WHERE feature_name IN ('view_dashboard', 'manage_patients', 'view_patients', 'manage_services', 'manage_billing', 'manage_pharmacy', 'manage_supplies', 'manage_shipments', 'manage_insurance', 'manage_employees', 'view_vault', 'manage_vault', 'manage_reports', 'manage_settings', 'manage_users', 'manage_prices', 'manage_payments', 'manage_clocking', 'view_reports', 'view_only');
DELETE FROM PriceList WHERE name = 'Default';
DELETE FROM Warehouse WHERE name = 'Default';
