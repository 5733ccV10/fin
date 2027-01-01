DELETE FROM prices WHERE downloaded;
ALTER TABLE prices DROP COLUMN downloaded;

ALTER TABLE instruments DROP COLUMN code;

DROP TABLE listings;
DROP TABLE price_downloads;
