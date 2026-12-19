GRANT SELECT, INSERT ON marketing.offers TO local_api;
REVOKE ALL ON business.venues FROM local_api;
REVOKE INSERT,UPDATE,DELETE ON business.directory FROM local_api;
REVOKE INSERT,UPDATE,DELETE ON operations.platform_roles FROM local_api;
