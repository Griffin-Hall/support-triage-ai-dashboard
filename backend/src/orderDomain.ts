export const catalog: [string, string, number, number][] = [
  ['MX-104', 'Wireless mouse', 49, 196],
  ['KB-210', 'Mechanical keyboard', 129, 83],
  ['HD-320', 'USB-C hub', 79, 154],
  ['DS-410', 'Laptop stand', 69, 118],
  ['MC-550', 'Monitor arm', 119, 6],
  ['CB-220', 'USB-C cable', 19, 325],
  ['WC-640', 'Conference webcam', 139, 42],
  ['HP-710', 'Wireless headset', 169, 26],
  ['DK-880', 'Thunderbolt dock', 299, 14],
  ['PD-900', 'Desk mat', 39, 120],
  ['LT-120', 'Monitor light bar', 59, 63],
  ['AC-330', 'Travel charger', 49, 38],
];
export const customers: [string, string, string, string, string, string, string][] = [
  ['Northline Studio', 'Maya Chen', '420 Mockingbird Quay', 'Vancouver', 'BC', 'V6B 1A1', 'CA'],
  ['Summit Supply', 'Jordan Ellis', '118 Example Way', 'Seattle', 'WA', '98101', 'US'],
  ['Atlas & Co.', 'Avery Patel', '56 Demo Wharf', 'Toronto', 'ON', 'M5V 2T6', 'CA'],
  ['Orbit Works', 'Dana Carter', '725 Sample Loop', 'Austin', 'TX', '78701', 'US'],
  ['Cedar Labs', 'Alex Kim', '81 Testview Road', 'Calgary', 'AB', 'T2P 1J9', 'CA'],
  ['Forma Design', 'Sam Lee', '963 Placeholder Ave', 'Portland', 'OR', '97205', 'US'],
  ['Keystone Group', 'Robin Jones', '46 rue Exemple', 'Montréal', 'QC', 'H2Y 1C6', 'CA'],
  ['Helio Systems', 'Ash Lewis', '171 Demo Plaza', 'Denver', 'CO', '80202', 'US'],
  ['Beacon Goods', 'Sky Taylor', '82 Sample Quay', 'Halifax', 'NS', 'B3J 1S9', 'CA'],
  ['Vertex Digital', 'Elliot Park', '144 Test Harbor Drive', 'Chicago', 'IL', '60601', 'US'],
  ['Fieldwork Co.', 'Kai Morgan', '530 Example Mews', 'Ottawa', 'ON', 'K1P 1B1', 'CA'],
  ['Pacific Office', 'Toni Flores', '211 Fictional Court', 'San Diego', 'CA', '92101', 'US'],
];
export type Line = [number, number];
export type Stage = (typeof stages)[number];
export type Order = { id: number; customer: number; lines: Line[]; state: Stage; source: string; time: number };
export type Data = {
  sequence: number;
  stock: number[];
  orders: Order[];
  events: { id: number | null; message: string; time: number }[];
};
export const stages = ['Received', 'Entered', 'On hold', 'Released'] as const;
export const total = (o: Order) => o.lines.reduce((sum, [p, q]) => sum + catalog[p][2] * q, 0);
export function reserved(db: Data, p: number) {
  return db.orders.reduce((n, o) => n + (o.state === 'Entered' ? units(o, p) : 0), 0);
}
export function units(o: Order, p: number) {
  return o.lines.reduce((sum, [sku, qty]) => sum + (sku === p ? qty : 0), 0);
}
export function shortage(db: Data, o: Order, p: number) {
  return Math.max(0, units(o, p) - db.stock[p] + reserved(db, p) - (o.state === 'Entered' ? units(o, p) : 0));
}
function record(db: Data, id: number | null, message: string, time = Date.now()) {
  db.events.unshift({ id, message, time });
}
export function receive(db: Data, customer: number, lines: Line[], source = 'Email', time = Date.now()) {
  if (
    !customers[customer] ||
    !lines.length ||
    lines.some(([p, q]) => !catalog[p] || !Number.isInteger(q) || q < 1 || q > 999)
  )
    throw Error('Check customer, products and quantities.');
  const id = ++db.sequence;
  const order: Order = { id, customer, lines, source, state: 'Received', time };
  db.orders.unshift(order);
  record(db, id, source + ' order received', time);
  return order;
}
export function enter(db: Data, o: Order, time = Date.now()) {
  if (!['Received', 'On hold'].includes(o.state)) throw Error('This order is already entered.');
  const missing = catalog.filter((_, p) => shortage(db, o, p) > 0);
  o.state = missing.length ? 'On hold' : 'Entered';
  record(
    db,
    o.id,
    missing.length
      ? 'Stock hold • ' + missing.map((row) => row[0]).join(', ')
      : 'Order entered • inventory reserved',
    time
  );
}
export function release(db: Data, o: Order, time = Date.now()) {
  if (o.state !== 'Entered' || catalog.some((_, p) => shortage(db, o, p) > 0))
    throw Error('Enter the order and reserve stock first.');
  db.stock = db.stock.map((n, p) => n - units(o, p));
  o.state = 'Released';
  record(db, o.id, 'Released to warehouse • inventory deducted', time);
}
export function restock(db: Data, p: number, q: number) {
  if (!catalog[p] || !Number.isInteger(q) || q < 1 || q > 9999) throw Error('Enter 1–9,999 units.');
  db.stock[p] += q;
  record(db, null, catalog[p][0] + ' • received ' + q + (q === 1 ? ' unit' : ' units'));
}
export function seed(now = Date.now()) {
  const db: Data = { sequence: 10384, orders: [], events: [], stock: catalog.map((row) => row[3]) };
  const samples: [number, Line[], Stage][] = [
    [
      0,
      [
        [1, 12],
        [0, 12],
        [2, 6],
      ],
      'Received',
    ],
    [
      1,
      [
        [3, 8],
        [2, 8],
      ],
      'Entered',
    ],
    [
      2,
      [
        [4, 14],
        [5, 24],
      ],
      'On hold',
    ],
    [
      3,
      [
        [0, 18],
        [3, 12],
      ],
      'Received',
    ],
    [
      4,
      [
        [1, 8],
        [6, 4],
      ],
      'Released',
    ],
    [5, [[7, 10]], 'Entered'],
    [
      6,
      [
        [2, 9],
        [8, 3],
      ],
      'Received',
    ],
    [7, [[5, 20]], 'Released'],
    [8, [[0, 6]], 'Entered'],
    [9, [[10, 8]], 'Received'],
    [10, [[8, 21]], 'On hold'],
    [11, [[2, 14]], 'Entered'],
  ];
  for (let i = 0; i < 30; i++) {
    const time = now - ((30 - i) * 780000 + 120000);
    const [customer, lines, state] = samples[29 - i] || [i % 12, [[i % 4, 1 + (i % 5)]], 'Released'];
    const o = receive(db, customer, lines, 'Email', time);
    if (state !== 'Received') enter(db, o, time + 240000);
    if (state === 'Released') release(db, o, time + 360000);
  }
  return db;
}

export type Run = {
  id: string;
  customer: number | null;
  text: string;
  engine: string;
  lines: Line[];
  warnings: string[];
  tokens: number | null;
  durationMs: number;
  orderNumber: number | null;
  corrected: boolean;
  createdAt: string;
};
export type Desk = Data & {
  affectedOrder?: number | null;
  affectedRun?: string;
  runs: Run[];
  modelEnabled: boolean;
  sample: boolean;
};
export type Command =
  | { type: 'receive'; customer: number; lines: Line[] }
  | { type: 'enter' | 'release'; id: number }
  | { type: 'restock'; product: number; qty: number }
  | { type: 'extract'; text: string; mode: 'local' | 'outage' | 'model' }
  | { type: 'approve'; run: string; customer: number; lines: Line[] };
