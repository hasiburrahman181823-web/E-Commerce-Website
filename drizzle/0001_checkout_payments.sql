ALTER TABLE orders ADD COLUMN payment_method TEXT NOT NULL DEFAULT 'cod' CHECK(payment_method IN ('cod','bkash','nagad','card'));
--> statement-breakpoint
ALTER TABLE orders ADD COLUMN payment_status TEXT NOT NULL DEFAULT 'due_on_delivery' CHECK(payment_status IN ('due_on_delivery','collected','pending','paid','failed','cancelled','review'));
--> statement-breakpoint
ALTER TABLE orders ADD COLUMN payment_mode TEXT CHECK(payment_mode IN ('live','sandbox'));
--> statement-breakpoint
ALTER TABLE orders ADD COLUMN is_demo INTEGER NOT NULL DEFAULT 1 CHECK(is_demo IN (0,1));
--> statement-breakpoint
ALTER TABLE orders ADD COLUMN payment_url TEXT;
--> statement-breakpoint
ALTER TABLE orders ADD COLUMN payment_reference TEXT;
--> statement-breakpoint
CREATE UNIQUE INDEX orders_payment_reference ON orders(payment_mode, payment_reference) WHERE payment_reference IS NOT NULL;
--> statement-breakpoint
CREATE TABLE merchant_settings (
  id INTEGER PRIMARY KEY CHECK(id=1), data TEXT NOT NULL, updated INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TRIGGER order_reject_sample BEFORE INSERT ON orders
BEGIN
  SELECT CASE WHEN EXISTS (
    SELECT 1 FROM json_each(NEW.items) item
    JOIN products p ON p.id = json_extract(item.value, '$.id')
    WHERE json_extract(p.data, '$.sample') = 1
  ) THEN RAISE(ABORT, 'stock_or_price_changed') END;
END;
