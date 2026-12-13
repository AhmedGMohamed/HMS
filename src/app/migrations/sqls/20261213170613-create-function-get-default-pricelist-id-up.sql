-- setUpDatabase.ts:86-92 verbatim (E1: after PriceList, before Patient); CREATE OR REPLACE
CREATE OR REPLACE FUNCTION get_default_pricelist_id()
	RETURNS INTEGER LANGUAGE sql STABLE AS $$
	    SELECT pricelist_id
	    FROM PriceList
	    WHERE is_default = true
	    LIMIT 1;
	$$;
