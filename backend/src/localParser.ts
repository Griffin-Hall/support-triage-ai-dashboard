import { catalog, customers, type Line } from './orderDomain.ts';

type Draft = { customer: number | null; lines: Line[]; warnings: string[] };
const lower = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

export function parseEmail(raw: string): Draft {
  const text = lower(raw);
  const warnings: string[] = [];
  const companies = customers.map((row, i) => (text.includes(lower(row[0])) ? i : -1)).filter((i) => i >= 0);
  const customer = companies.length === 1 ? companies[0] : null;
  if (customer === null) warnings.push('Choose the customer and verify the ship-to address.');
  else if (
    !text.includes(lower(customers[customer][3])) ||
    customers.some((r, i) => i !== customer && text.includes(lower(r[3]))) ||
    /instead|change|different|new address|redirect/.test(text)
  )
    warnings.push('Confirm the requested destination against the address on file.');
  if (/\b(cancel|return|refund|do not|don.t|hold off|quote)\b/.test(text))
    warnings.push('Check intent. This may not be a purchase request.');
  const matches: { index: number; line: Line }[] = [];
  catalog.forEach(([sku, name], p) => {
    const product = name.toLowerCase().replace('mouse', '(?:mouse|mice)').replace('usb-c', 'usb[ -]?c');
    const re = new RegExp('(?:^|[^0-9.\\-])([0-9]+)\\s*(?:x\\s*)?(?:' + sku + '|' + product + 's?)\\b', 'gi');
    for (const match of text.matchAll(re)) {
      const qty = Number(match[1]);
      if (qty >= 1 && qty <= 999) matches.push({ index: match.index!, line: [p, qty] });
    }
  });
  if (matches.length === 0) warnings.push('No complete items found. Add products and quantities manually.');
  if (matches.length > 20 || (text.match(/\b\d+\b/g) || []).length > matches.length)
    warnings.push('Double-check unmatched numbers and items in the message.');
  return {
    customer,
    lines: matches
      .sort((a, b) => a.index - b.index)
      .slice(0, 20)
      .map((m) => m.line),
    warnings,
  };
}
