-- Versioned borrower declarations. Published snapshots remain immutable.
ALTER TABLE passports ADD COLUMN country_history_json TEXT;
