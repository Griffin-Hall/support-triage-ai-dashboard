import { ApiError, orderApi } from '../api/client';
import { useSearchParams } from 'react-router-dom';
import { message, scenarios } from '../orders/scenarios';
import RunLog from '../orders/RunLog';
import { Mail, CheckCircle2 } from 'lucide-react';
import type { Command, Desk, Run } from '../orders/data';
import NewTicket from '../components/NewTicket';
import { useEffect, useState } from 'react';
import { ArrowRight, PackagePlus, MapPin, Plus, X } from 'lucide-react';
import { catalog, customers, stages, reserved, total, shortage, type Line } from '../orders/data';
import { formatRelativeTime } from '../utils/ticketPresentation';

const key = 'support-training-orders-v1';
const money = (n: number) => n.toLocaleString('en-CA', { style: 'currency', currency: 'CAD' });
const tone = { 'On hold': 'HIGH', Entered: 'MEDIUM', Received: 'OPEN', Released: 'LOW' };
export default function OrdersPage() {
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState<Desk>();
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<{ command: Command; key: string }>();
  const [id, setId] = useState(() => {
    if (params.has('order')) return Number(params.get('order'));
    try {
      return Number(sessionStorage.getItem(key + '-selected'));
    } catch {
      return 0;
    }
  });
  const [draft, setDraft] = useState<Run>();
  const [importing, setImporting] = useState(params.has('import'));
  const [text, setText] = useState(message(0));
  const [mode, setMode] = useState<'local' | 'outage' | 'model'>('local');
  const [checked, setChecked] = useState(false);
  const [tab, setTab] = useState(params.has('runs') ? 'Runs' : 'Orders');
  const [stage, setStage] = useState('');
  const [ticketOpen, setTicketOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [customer, setCustomer] = useState(0);
  const [lines, replaceLines] = useState<Line[]>([[0, 1]]);
  const [error, setError] = useState('');

  function setLines(next: Line[]) {
    setChecked(false);
    replaceLines(next);
  }
  function showRun(run: Run) {
    setStage('');
    setTab('Orders');
    setImporting(false);
    setChecked(false);
    if (run.orderNumber) {
      setAdding(false);
      setId(run.orderNumber);
      return;
    }
    setDraft(run);
    setAdding(true);
    setCustomer(run.customer ?? -1);
    setLines(run.lines);
  }
  useEffect(() => {
    let here = true;
    orderApi
      .get()
      .then((next) => {
        if (!here) return;
        setData(next);
        const requested = params.get('review');
        if (requested) {
          const run = next.runs.find((r) => r.id === requested);
          if (run) showRun(run);
          else setError('This draft is unavailable in this session.');
        }
      })
      .catch(() => {
        if (here) setError('Could not load inventory. Check the API and retry.');
      });
    return () => {
      here = false;
    };
  }, []);
  useEffect(() => {
    if (id)
      try {
        sessionStorage.setItem(key + '-selected', String(id));
      } catch {
        /* selection is optional */
      }
  }, [id]);
  if (!data)
    return (
      <div className="empty" role="status">
        {error || 'Loading orders…'}
        {error && (
          <button className="soft-button" onClick={() => window.location.reload()}>
            Retry
          </button>
        )}
      </div>
    );
  const db = data;
  const missing = catalog.flatMap(([sku], p) => {
    const requested = lines.reduce((sum, [i, q]) => (i === p ? sum + q : sum), 0);
    const available = data.stock[p] - reserved(data, p);
    return requested > available
      ? [sku + ' · ' + available + ' available, ' + (requested - available) + ' short']
      : [];
  });

  const list = db.orders.filter((o) => !stage || o.state === stage);
  const order = list.find((o) => o.id === id) || list[0];
  const shipTo = (i: number) => {
    if (!customers[i]) return null;
    const [company, name, street, city, province, postal, country] = customers[i];
    return (
      <div className="ship">
        <MapPin size={17} />
        <div>
          <strong>{company}</strong>
          <br />
          {name} · {street}
          <br />
          {city}, {province} {postal} · {country === 'CA' ? 'Canada' : 'United States'}
        </div>
      </div>
    );
  };

  async function update(command: Command, requestKey: string = crypto.randomUUID()) {
    setBusy(true);
    setError('');
    setPending(undefined);
    try {
      const next = await orderApi.execute(command, requestKey);
      setData(next);
      if (command.type === 'extract') {
        const created = next.runs.find((r) => r.id === next.affectedRun);
        if (created) showRun(created);
        else setError('This draft is no longer in the last 100 runs.');
      } else if (command.type === 'approve' || command.type === 'receive') {
        const number = next.affectedOrder;
        setId(number || next.sequence);
        setStage('');
        setAdding(false);
        setDraft(undefined);
        setLines([[0, 1]]);
        document.querySelector('.order-list')?.scrollTo(0, 0);
        setParams({}, { replace: true });
      } else if (command.type === 'enter' || command.type === 'release') {
        setStage('');
        setId(command.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not confirm operation.');
      if (!(err instanceof ApiError) || err.status >= 500) setPending({ command, key: requestKey });
      else if (err.status === 409)
        orderApi
          .get()
          .then(setData)
          .catch(() => setError('Refresh to see updated inventory.'));
    } finally {
      setBusy(false);
    }
  }
  const advance = () => update({ type: order.state === 'Entered' ? 'release' : 'enter', id: order.id });
  function clearForm() {
    setAdding(false);
    setDraft(undefined);
    setImporting(false);
    setChecked(false);
    setCustomer(0);
    setLines([[0, 1]]);
    setError('');
    setParams({}, { replace: true });
  }
  const original = order && db.runs.find((run) => run.orderNumber === order.id);
  return (
    <>
      {error && (
        <div role="alert" className="notice">
          {error}{' '}
          {pending && (
            <button className="soft-button" onClick={() => update(pending.command, pending.key)}>
              Retry safely
            </button>
          )}
        </div>
      )}
      <fieldset className="desk" disabled={busy || !!pending} aria-busy={busy}>
        <div className="page-title row flex-wrap">
          <h1>Order desk</h1>
          <div className="row flex-wrap">
            <button
              className="soft-button"
              onClick={() => {
                clearForm();
                setAdding(true);
                setTab('Orders');
              }}
            >
              <Plus />
              Receive order
            </button>
            <button
              className="primary"
              onClick={() => {
                clearForm();
                setImporting(true);
                setTab('Orders');
              }}
            >
              <Mail />
              Import email
            </button>
          </div>
        </div>
        <p className="hint">
          Fictional data · {db.sample ? 'Isolated sample session' : 'Shared training database'} · CAD · No
          shipments or emails are sent.
        </p>
        <div role="status" className="sr-only">
          {busy ? 'Processing…' : ''}
        </div>
        <div className="row order-nav">
          <div className="segments">
            {['Orders', 'Inventory', 'Runs', 'Activity'].map((t) => (
              <button
                key={t}
                aria-pressed={t === tab}
                onClick={() => {
                  clearForm();
                  setTab(t);
                  setError('');
                }}
              >
                {t}
              </button>
            ))}
          </div>
          {tab === 'Orders' && !adding && !importing && (
            <select
              className="soft-button"
              aria-label="Filter orders"
              value={stage}
              onChange={(e) => setStage(e.target.value)}
            >
              <option value="">All orders ({db.orders.length})</option>
              {stages.map((s) => (
                <option key={s} value={s}>
                  {s} ({db.orders.filter((o) => o.state === s).length})
                </option>
              ))}
            </select>
          )}
        </div>
        {tab === 'Runs' && <RunLog runs={db.runs} open={showRun} />}
        {importing && (
          <section className="panel message intake">
            <div className="row">
              <h2>Import an order email</h2>
              <button className="plain" aria-label="Cancel" onClick={clearForm}>
                <X />
              </button>
            </div>
            <div className="row flex-wrap">
              {scenarios.map((s, i) => (
                <button
                  className="soft-button"
                  key={s.label}
                  onClick={() => {
                    setText(message(i));
                    setMode(s.mode);
                  }}
                >
                  {s.label}
                </button>
              ))}
            </div>
            <label>
              Email text
              <textarea rows={6} maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} />
            </label>
            <label>
              Extraction method
              <select value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}>
                <option value="local">Local rules</option>
                <option value="outage">Simulate provider outage</option>
                {db.modelEnabled && <option value="model">OpenAI · sends this email to the provider</option>}
              </select>
            </label>
            <p className="hint">
              Use fictional details. Extraction creates a draft for approval and leaves inventory unchanged.
            </p>
            <button
              className="primary"
              disabled={!text.trim()}
              onClick={() => update({ type: 'extract', text, mode })}
            >
              {busy ? 'Extracting…' : 'Extract order'}
              <ArrowRight />
            </button>
          </section>
        )}
        {tab === 'Orders' && !importing && (
          <div className="order-layout">
            {draft && adding ? (
              <div className="panel message mail-source">
                <h2>Original email</h2>
                <p>{draft.text}</p>
                <div className="ai-note">
                  {draft.engine} · {draft.durationMs} ms
                </div>
                {draft.warnings.map((w) => (
                  <div className="warning" key={w}>
                    {w}
                  </div>
                ))}
                <small>Approval records a received order. Stock is reserved only when you enter it.</small>
              </div>
            ) : (
              <div className="panel order-list">
                {!list.length && <p className="empty">No orders at this stage</p>}
                {list.map((o) => (
                  <button
                    key={o.id}
                    aria-pressed={order.id === o.id && !adding}
                    onClick={() => {
                      setAdding(false);
                      setId(o.id);
                      setError('');
                    }}
                  >
                    <div>
                      <strong>{customers[o.customer][0]}</strong>
                      <small>
                        #{o.id} · {customers[o.customer][3]}, {customers[o.customer][6]}
                      </small>
                    </div>
                    <span className={'level ' + tone[o.state]}>{o.state}</span>
                  </button>
                ))}
              </div>
            )}
            {adding ? (
              <form
                className="message panel"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (draft && !checked) return;
                  if (draft) void update({ type: 'approve', run: draft.id, customer, lines });
                  else void update({ type: 'receive', customer, lines });
                }}
              >
                <div className="row">
                  <h2>{draft ? 'Review extracted order' : 'Receive an order'}</h2>
                  <button className="plain" type="button" aria-label="Cancel" onClick={clearForm}>
                    <X />
                  </button>
                </div>
                <label>
                  Ship to
                  <select
                    value={customer}
                    onChange={(e) => {
                      setChecked(false);
                      setCustomer(Number(e.target.value));
                    }}
                  >
                    {customer < 0 && <option value={-1}>Select a verified customer</option>}
                    {customers.map(([company, , , city, , , country], i) => (
                      <option key={company} value={i}>
                        {company} · {city}, {country}
                      </option>
                    ))}
                  </select>
                </label>
                {shipTo(customer)}
                {lines.map(([p, q], index) => (
                  <div className="row item-entry" key={index}>
                    <label>
                      Product
                      <select
                        value={p}
                        onChange={(e) =>
                          setLines(lines.map((line, i) => (index === i ? [Number(e.target.value), q] : line)))
                        }
                      >
                        {catalog.map(([sku, name], i) => (
                          <option key={sku} value={i}>
                            {name} · {sku}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Units
                      <input
                        type="number"
                        required
                        min="1"
                        max="999"
                        value={q || ''}
                        onChange={(e) =>
                          setLines(lines.map((line, i) => (index === i ? [p, Number(e.target.value)] : line)))
                        }
                      />
                    </label>
                    <button
                      disabled={lines.length === 1}
                      type="button"
                      className="plain"
                      aria-label="Remove product"
                      onClick={() => setLines(lines.filter((_, i) => index !== i))}
                    >
                      <X />
                    </button>
                  </div>
                ))}
                {missing.length > 0 && (
                  <div className="warning" role="status">
                    <strong>Stock hold expected</strong>
                    {missing.map((row) => (
                      <div key={row}>{row}</div>
                    ))}
                  </div>
                )}
                {draft && (
                  <label className="verify">
                    <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} /> I
                    verified the customer, destination and quantities.
                  </label>
                )}
                <div className="row">
                  <button
                    disabled={lines.length >= 20}
                    className="back"
                    type="button"
                    onClick={() => setLines([...lines, [0, 1]])}
                  >
                    Add product
                  </button>
                  <button className="primary" disabled={customer < 0 || !lines.length || (!!draft && !checked)}>
                    {draft ? 'Approve order' : 'Receive order'}
                  </button>
                </div>
              </form>
            ) : (
              order && (
                <section className="panel message">
                  <div className="row">
                    <h2>Order #{order.id}</h2>
                    <span className={'level ' + tone[order.state]}>{order.state}</span>
                  </div>
                  {original && (
                    <details className="source-details">
                      <summary>
                        {original.corrected ? 'Approved with corrections' : 'Approved as extracted'} ·{' '}
                        {original.engine}
                      </summary>
                      <p>{original.text}</p>
                      <p>
                        Extracted items ·{' '}
                        {original.lines.map(([p, q]) => q + ' × ' + catalog[p][1]).join(', ') || 'None'}
                      </p>
                    </details>
                  )}
                  {shipTo(order.customer)}
                  <div className="steps">
                    {['Received', 'Entered', 'Released'].map((step, i) => (
                      <span
                        key={step}
                        className={
                          i <= ['Received', 'Entered', 'Released'].indexOf(order.state) || i === 0 ? 'done' : ''
                        }
                      >
                        <CheckCircle2 size={14} />
                        {step}
                      </span>
                    ))}
                  </div>
                  {order.lines.map(([p, q], i) => (
                    <div className="row lineitem" key={i}>
                      <div>
                        {catalog[p][1]}
                        <small>
                          {catalog[p][0]} · {q} × {money(catalog[p][2])}
                        </small>
                      </div>
                      {money(q * catalog[p][2])}
                    </div>
                  ))}
                  <div className="row lineitem">
                    <b>Subtotal</b>
                    <b>{money(total(order))}</b>
                  </div>
                  {order.state === 'On hold' &&
                    catalog.map(([sku], p) => {
                      const n = shortage(db, order, p);
                      return (
                        n > 0 && (
                          <button
                            key={sku}
                            className="soft-button wide"
                            onClick={() => update({ type: 'restock', product: p, qty: n })}
                          >
                            <PackagePlus />
                            Receive {n} missing units · {sku}
                          </button>
                        )
                      );
                    })}
                  {order.state !== 'Released' && (
                    <button className="primary wide" onClick={advance}>
                      {order.state === 'Entered'
                        ? 'Release order'
                        : order.state === 'On hold'
                          ? 'Retry stock check'
                          : 'Enter order'}
                      <ArrowRight />
                    </button>
                  )}
                  {order.state === 'On hold' && (
                    <>
                      <button className="soft-button wide" onClick={() => setTicketOpen(true)}>
                        Create support ticket
                      </button>
                      {ticketOpen && (
                        <NewTicket
                          orderNumber={order.id}
                          close={() => setTicketOpen(false)}
                          initial={{
                            customerName: customers[order.customer][1],
                            customerEmail: 'orders-' + order.customer + '@example.test',
                            subject: 'Stock hold on order #' + order.id,
                            body:
                              customers[order.customer][0] +
                              ' · ' +
                              customers[order.customer][3] +
                              '\n' +
                              order.lines
                                .map(([p, q]) => q + ' × ' + catalog[p][1] + ' (' + catalog[p][0] + ')')
                                .join('\n') +
                              '\nPlease check stock availability and confirm the expected release date.',
                          }}
                        />
                      )}
                    </>
                  )}
                  <div className="history" aria-live="polite">
                    {db.events
                      .filter((e) => e.id === order.id)
                      .map((e, i) => (
                        <div key={i}>
                          {e.message} · {formatRelativeTime(new Date(e.time).toISOString())}
                        </div>
                      ))}
                  </div>
                </section>
              )
            )}
          </div>
        )}
        {tab === 'Inventory' && (
          <div className="panel">
            {catalog.map(([sku, name], p) => {
              const held = reserved(db, p);
              return (
                <form
                  key={sku}
                  className="row lineitem"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const q = Number(new FormData(e.currentTarget).get('qty'));
                    update({ type: 'restock', product: p, qty: q });
                    e.currentTarget.reset();
                  }}
                >
                  <div>
                    <strong>
                      {name} · {sku}
                    </strong>
                    <small>
                      {db.stock[p]} on hand · {held} reserved · {db.stock[p] - held} available
                    </small>
                  </div>
                  <div className="row">
                    <input
                      aria-label={'Units of ' + name}
                      name="qty"
                      required
                      type="number"
                      min={1}
                      max={9999}
                      defaultValue={1}
                    />
                    <button className="soft-button">Restock</button>
                  </div>
                </form>
              );
            })}
          </div>
        )}
        {tab === 'Activity' && (
          <div className="panel">
            {db.events.map((e, i) => (
              <div className="row lineitem" key={i}>
                <span>
                  {e.id ? '#' + e.id + ' · ' : ''}
                  {e.message}
                </span>
                <time>{new Date(e.time).toLocaleString()}</time>
              </div>
            ))}
          </div>
        )}
      </fieldset>
    </>
  );
}
