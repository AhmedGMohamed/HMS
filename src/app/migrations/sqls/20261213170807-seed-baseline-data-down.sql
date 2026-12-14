-- down for seed-baseline-data
-- Guards mirror up: role-name lookup is case-insensitive (LOWER); PriceList delete targets the seeded default row (is_default) so a pre-existing non-default 'Default' pricelist is preserved. Username/Warehouse deletes stay exact-case (seeded/up-guarded exact values). Note: if the seed up was a no-op because a default 'Default' pricelist already existed, this down DELETE can also remove that PRE-EXISTING default pricelist — destructive by design (seed down is not a precise inverse of a no-op up).
DELETE FROM RolePermission rp USING Role r, Permission p WHERE rp.role_id = r.role_id AND rp.permission_id = p.permission_id AND LOWER(r.name) = LOWER('Admin') AND p.feature_name IN ('manage_settings', 'manage_users');
DELETE FROM "User" WHERE username IN ('admin', 'system');
DELETE FROM Role WHERE LOWER(name) IN ('admin', 'system');
DELETE FROM Permission WHERE feature_name IN ('view_dashboard', 'manage_patients', 'view_patients', 'manage_services', 'manage_billing', 'manage_pharmacy', 'manage_supplies', 'manage_shipments', 'manage_insurance', 'manage_employees', 'view_vault', 'manage_vault', 'manage_reports', 'manage_settings', 'manage_users', 'manage_prices', 'manage_payments', 'manage_clocking', 'view_reports', 'view_only');
DELETE FROM PriceList WHERE LOWER(name) = LOWER('Default') AND is_default = TRUE;
DELETE FROM Warehouse WHERE name = 'Default';
