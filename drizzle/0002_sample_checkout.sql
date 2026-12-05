ALTER TABLE orders ADD COLUMN is_sample_order INTEGER NOT NULL DEFAULT 0 CHECK(is_sample_order IN (0, 1));
--> statement-breakpoint
DROP TRIGGER order_reject_sample;
--> statement-breakpoint
CREATE TRIGGER order_product_kind BEFORE INSERT ON orders
BEGIN
  SELECT CASE WHEN EXISTS (
    SELECT 1 FROM json_each(NEW.items) item
    LEFT JOIN products p ON p.id = json_extract(item.value, '$.id')
    WHERE p.id IS NULL OR p.active = 0
      OR COALESCE(json_extract(p.data, '$.sample'), p.id GLOB 'WT-[12][0-9][0-9][1-4][1-8]') <> NEW.is_sample_order
      OR json_extract(p.data, '$.price') <> json_extract(item.value, '$.price')
  ) THEN RAISE(ABORT, 'stock_or_price_changed') END;
END;
--> statement-breakpoint
DROP TRIGGER order_reserve;
--> statement-breakpoint
CREATE TRIGGER order_reserve AFTER INSERT ON orders WHEN NEW.is_sample_order = 0
BEGIN
  SELECT CASE WHEN EXISTS (
    SELECT 1 FROM json_each(NEW.items) item
    JOIN products p ON p.id = json_extract(item.value, '$.id')
    WHERE p.stock < (
      SELECT SUM(json_extract(line.value, '$.quantity')) FROM json_each(NEW.items) line
      WHERE json_extract(line.value, '$.id') = p.id
    )
  ) THEN RAISE(ABORT, 'stock_or_price_changed') END;
  UPDATE products SET stock = stock - (
    SELECT SUM(json_extract(value, '$.quantity')) FROM json_each(NEW.items)
    WHERE json_extract(value, '$.id') = products.id
  ) WHERE id IN (SELECT json_extract(value, '$.id') FROM json_each(NEW.items));
END;
--> statement-breakpoint
DROP TRIGGER order_release;
--> statement-breakpoint
CREATE TRIGGER order_release AFTER UPDATE OF status ON orders
WHEN OLD.is_sample_order = 0 AND NEW.status = 'Cancelled' AND OLD.status IN ('Placed', 'Processing')
BEGIN
  UPDATE products SET stock = stock + (
    SELECT SUM(json_extract(value, '$.quantity')) FROM json_each(NEW.items)
    WHERE json_extract(value, '$.id') = products.id
  ) WHERE id IN (SELECT json_extract(value, '$.id') FROM json_each(NEW.items));
END;
