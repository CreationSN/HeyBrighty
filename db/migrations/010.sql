BEGIN;

DELETE FROM business.accounts
WHERE slug IN ('demo-lumi', 'demo-sade')
  AND name IN ('Lumi (Demo)', 'Säde (Demo)');

COMMIT;
