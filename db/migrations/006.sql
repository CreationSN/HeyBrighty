ALTER TABLE business.accounts
 ADD COLUMN description_fi text NOT NULL DEFAULT '',
 ADD COLUMN description_en text NOT NULL DEFAULT '',
 ADD COLUMN category text NOT NULL DEFAULT 'other',
 ADD COLUMN price_level smallint;

ALTER TABLE business.accounts
 ADD CONSTRAINT business_category CHECK (category IN ('cafe', 'restaurant', 'bakery', 'salon', 'other')),
 ADD CONSTRAINT business_price_level CHECK (price_level IS NULL OR price_level BETWEEN 1 AND 4);

ALTER TABLE business.locations
 ADD COLUMN latitude double precision,
 ADD COLUMN longitude double precision,
 ADD CONSTRAINT location_latitude CHECK (latitude IS NULL OR latitude BETWEEN -90 AND 90),
 ADD CONSTRAINT location_longitude CHECK (longitude IS NULL OR longitude BETWEEN -180 AND 180),
 ADD CONSTRAINT location_coordinates_pair CHECK ((latitude IS NULL) = (longitude IS NULL)),
 ADD CONSTRAINT location_slug_global_unique UNIQUE (slug);

CREATE INDEX published_location_city_idx ON business.locations(lower(city)) WHERE published;
CREATE INDEX published_business_category_idx ON business.accounts(category, price_level) WHERE published;
