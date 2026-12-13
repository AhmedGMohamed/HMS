-- setUpDatabase.ts:30-49; transform: each CREATE TYPE wrapped in DO $$ ... EXCEPTION WHEN duplicate_object THEN NULL; END $$
DO $$ BEGIN CREATE TYPE gender_type AS ENUM ('male', 'female', 'other'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE payment_type AS ENUM ('cash', 'credit', 'insurance'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE leave_reason_type AS ENUM ('death', 'improvement', 'transfer', 'as_desired'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE discount_type AS ENUM ('fixed', 'percentage'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE sale_type AS ENUM ('outside', 'medical_check', 'admitted'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE service_type AS ENUM ('once', 'hourly', 'daily'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE transaction_type AS ENUM ('patient', 'check', 'outside'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE employee_type AS ENUM ('doctor', 'nurse', 'other'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE payment_calculation AS ENUM ('fixed', 'per_patient', 'both'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE doctor_type AS ENUM ('attending', 'supervising', 'outside', 'referring'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE prepayment_type AS ENUM ('fixed', 'percentage'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE percentage_scope AS ENUM ('before_deductions', 'after_deductions'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE shift_type AS ENUM ('morning', 'night'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE vat_scope_type AS ENUM ('services', 'drugs', 'both'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE vault_manual_payment_type AS ENUM ('addition', 'deduction'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
