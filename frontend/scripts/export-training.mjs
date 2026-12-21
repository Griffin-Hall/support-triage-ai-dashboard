// Offline relational snapshot for SQL exercises. Open only a new destination.
import { DatabaseSync } from 'node:sqlite';
import { closeSync, openSync } from 'node:fs';
import { catalog, customers, seed } from '../src/orders/data.ts';

const path = process.argv[2];
if (!path) throw Error('Pass a new output filename, e.g. training.sqlite');
closeSync(openSync(path, 'wx'));
const data = seed();
const db = new DatabaseSync(path);
db.exec(`
PRAGMA foreign_keys=ON;
BEGIN;
CREATE TABLE customers(id INTEGER PRIMARY KEY, company TEXT, contact TEXT, street TEXT, city TEXT, region TEXT, postal_code TEXT, country TEXT CHECK(country IN ('CA','US')));
CREATE TABLE inventory(sku TEXT PRIMARY KEY, product TEXT, price_cad INTEGER, on_hand INTEGER CHECK(on_hand>=0));
CREATE TABLE orders(id INTEGER PRIMARY KEY, customer_id INTEGER REFERENCES customers(id), status TEXT, received_at TEXT);
CREATE TABLE order_items(order_id INTEGER REFERENCES orders(id), sku TEXT REFERENCES inventory(sku), quantity INTEGER CHECK(quantity>0));
CREATE TABLE activity(id INTEGER PRIMARY KEY, order_id INTEGER REFERENCES orders(id), action TEXT, logged_at TEXT);
CREATE VIEW stock_balance AS
  SELECT i.*,coalesce(r.held,0) reserved, i.on_hand-coalesce(r.held,0) available
  FROM inventory i LEFT JOIN (
    SELECT sku,sum(quantity) held FROM order_items JOIN orders ON orders.id=order_items.order_id
    WHERE status='Entered' GROUP BY sku
  ) r ON i.sku=r.sku;
`);
const customer = db.prepare('INSERT INTO customers VALUES(?,?,?,?,?,?,?,?)');
customers.forEach((row, i) => customer.run(i, ...row));
const product = db.prepare('INSERT INTO inventory VALUES(?,?,?,?)');
catalog.forEach(([sku, name, price], i) => product.run(sku, name, price, data.stock[i]));
const order = db.prepare('INSERT INTO orders VALUES(?,?,?,?)');
const item = db.prepare('INSERT INTO order_items VALUES(?,?,?)');
for (const o of data.orders) {
  order.run(o.id, o.customer, o.state, new Date(o.time).toISOString());
  for (const [p, q] of o.lines) item.run(o.id, catalog[p][0], q);
}
const event = db.prepare('INSERT INTO activity(order_id,action,logged_at) VALUES(?,?,?)');
for (const e of data.events.reverse()) event.run(e.id, e.message, new Date(e.time).toISOString());
db.exec('COMMIT');
console.log(
  db
    .prepare(
      'SELECT country,count(*) AS orders FROM customers JOIN orders ON customers.id=orders.customer_id GROUP BY country'
    )
    .all()
);
console.log(db.prepare('SELECT min(available) AS min_available FROM stock_balance').get());
console.log(db.prepare('PRAGMA integrity_check').get());
db.close();
