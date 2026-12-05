CREATE TABLE users (
  id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, phone TEXT NOT NULL UNIQUE,
  password TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('customer', 'admin')),
  created INTEGER NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX one_initial_admin ON users(role) WHERE role = 'admin';
--> statement-breakpoint
CREATE TABLE sessions (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX sessions_expires ON sessions(expires);
--> statement-breakpoint
CREATE TABLE rate_limits (
  id TEXT PRIMARY KEY, hits INTEGER NOT NULL, expires INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX rate_limits_expires ON rate_limits(expires);
--> statement-breakpoint
CREATE TABLE products (
  id TEXT PRIMARY KEY, data TEXT NOT NULL CHECK(json_valid(data)),
  stock INTEGER NOT NULL CHECK(stock >= 0), active INTEGER NOT NULL CHECK(active IN (0,1))
);
--> statement-breakpoint
CREATE TABLE orders (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), request_key TEXT NOT NULL, created INTEGER NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('Placed', 'Processing', 'Shipped', 'Delivered', 'Cancelled')),
  address TEXT NOT NULL CHECK(json_valid(address)), items TEXT NOT NULL CHECK(json_valid(items)),
  subtotal INTEGER NOT NULL, shipping INTEGER NOT NULL, total INTEGER NOT NULL,
  UNIQUE(user_id, request_key)
);
--> statement-breakpoint
CREATE INDEX orders_user_created ON orders(user_id, created DESC);
--> statement-breakpoint
CREATE TRIGGER order_reserve AFTER INSERT ON orders
BEGIN
  SELECT CASE WHEN EXISTS (
    SELECT 1 FROM json_each(NEW.items) item
    LEFT JOIN products p ON p.id = json_extract(item.value, '$.id')
    WHERE p.id IS NULL OR p.active = 0
      OR p.stock < (SELECT SUM(json_extract(line.value, '$.quantity')) FROM json_each(NEW.items) line
                    WHERE json_extract(line.value, '$.id') = p.id)
      OR json_extract(p.data, '$.price') <> json_extract(item.value, '$.price')
  ) THEN RAISE(ABORT, 'stock_or_price_changed') END;
  UPDATE products SET stock = stock - (
    SELECT SUM(json_extract(value, '$.quantity')) FROM json_each(NEW.items)
    WHERE json_extract(value, '$.id') = products.id
  ) WHERE id IN (SELECT json_extract(value, '$.id') FROM json_each(NEW.items));
END;
--> statement-breakpoint
CREATE TRIGGER order_release AFTER UPDATE OF status ON orders
WHEN NEW.status = 'Cancelled' AND OLD.status IN ('Placed', 'Processing')
BEGIN
  UPDATE products SET stock = stock + (
    SELECT SUM(json_extract(value, '$.quantity')) FROM json_each(NEW.items)
    WHERE json_extract(value, '$.id') = products.id
  ) WHERE id IN (SELECT json_extract(value, '$.id') FROM json_each(NEW.items));
END;
