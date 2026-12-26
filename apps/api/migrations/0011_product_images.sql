-- Product images (docs/sub-plans/14-product-images.md, C-104, A-34 to A-38).
-- The column keeps where the photo is stored, not a full address, so the address can change
-- (another domain, or local files in development) without touching the data.
-- The 320 px version sits next to it, with "-thumb" before ".webp".
ALTER TABLE products RENAME COLUMN image_url TO image_key;
