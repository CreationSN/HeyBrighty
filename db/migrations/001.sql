CREATE EXTENSION IF NOT EXISTS vector;
CREATE SCHEMA business;
CREATE TABLE business.venues (
 slug text PRIMARY KEY, tenant uuid NOT NULL, name text NOT NULL,
 city text NOT NULL, fi text NOT NULL, en text NOT NULL, published boolean NOT NULL DEFAULT false
);
CREATE ROLE directory_reader NOLOGIN;
GRANT USAGE ON SCHEMA business TO directory_reader;
CREATE VIEW business.directory AS SELECT slug,name,city,fi,en FROM business.venues WHERE published;
GRANT SELECT ON business.directory TO directory_reader;
