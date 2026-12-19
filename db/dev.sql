CREATE USER local_api PASSWORD 'dev_only';
GRANT directory_reader TO local_api;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA identity TO local_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA business TO local_api;
GRANT USAGE ON SCHEMA loyalty TO local_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA loyalty TO local_api;
GRANT USAGE ON SCHEMA marketing, notifications, ai, operations TO local_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA marketing, notifications, ai, operations TO local_api;

REVOKE ALL ON business.venues FROM local_api;
REVOKE INSERT,UPDATE,DELETE ON business.directory FROM local_api;
REVOKE INSERT,UPDATE,DELETE ON operations.platform_roles FROM local_api;
