SET ROLE local_api;
DO $$
BEGIN
 IF has_table_privilege(current_user, 'business.venues', 'SELECT')
 OR has_table_privilege(current_user, 'business.venues', 'INSERT,UPDATE,DELETE')
 OR has_table_privilege(current_user, 'business.directory', 'INSERT,UPDATE,DELETE')
 OR NOT has_table_privilege(current_user, 'business.directory', 'SELECT')
 THEN RAISE EXCEPTION 'Unexpected local_api privileges';
 END IF;
END $$;
