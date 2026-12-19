DELETE FROM business.venues
WHERE slug IN ('lumi', 'sade', 'hidden')
  AND name IN ('Lumi', 'Säde', 'Private');

DELETE FROM business.accounts
WHERE slug IN ('demo-lumi', 'demo-sade')
  AND name IN ('Lumi (Demo)', 'Säde (Demo)');
