import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Layers,
  Boxes,
  Mail,
  CircleAlert,
  MapPin,
  Copy,
  Unplug,
  ChartNoAxesCombined,
  Play,
  ArrowRight,
  Github,
  ChevronRight,
  CircleCheck,
  Activity,
  RotateCcw,
  ShieldCheck,
  Radio,
  X,
  ArrowUpRight,
  LoaderCircle,
  PackageCheck,
} from 'lucide-react';
import { customers, catalog, reserved } from '../orders/data';
import {
  examples,
  replay,
  review,
  decide,
  fallback,
  actionLabels,
  type Run,
  type Trace,
  type Result,
} from './workflow';
import { Operations, Study } from './Evidence';
import './studio.css';

const privateMode = import.meta.env.DEV && import.meta.env.MODE === 'private';
const icons = [Boxes, Mail, CircleAlert, MapPin, Copy, Unplug, ChartNoAxesCombined];
const pages = ['Demo', 'Operations', 'Case study'];
const delay = () =>
  new Promise((resolve) =>
    setTimeout(resolve, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 320)
  );
const navigation = () => Math.max(0, ['#demo', '#operations', '#case-study'].indexOf(location.hash));
function App() {
  const [page, setPage] = useState(navigation);
  const [choice, choose] = useState(0);
  const [live, setLive] = useState(false);
  const [runs, setRuns] = useState<Run[]>([]);
  const [current, setCurrent] = useState<number>();
  const [busy, setBusy] = useState(false);
  const [strict, setStrict] = useState(false);
  const [text, setText] = useState(examples[0].body);
  const [error, setError] = useState('');
  const [handoff, setHandoff] = useState(false);
  const [order, setOrder] = useState<number>();
  const video = useRef<HTMLDialogElement>(null);
  const key = useRef('');
  const counter = useRef(0);
  const active = runs.find((r) => r.id === current);
  const result = active?.result;
  const example = examples[choice];
  const outage = choice === 5 && !live;
  useEffect(() => {
    const change = () => {
      setPage(navigation());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, []);
  function select(i: number, mode = live) {
    choose(i);
    setText(examples[i].body);
    setCurrent(undefined);
    setLive(mode);
    setError('');
    setOrder(undefined);
    setHandoff(false);
  }
  function save(run: Run) {
    setRuns((old) => [run, ...old.filter((x) => x.id !== run.id)].slice(0, 50));
  }
  async function start(saved?: Result['capture']) {
    if (busy || !text.trim()) return;
    setBusy(true);
    setError('');
    setOrder(undefined);
    setHandoff(false);
    const id = ++counter.current;
    const message = saved?.text ?? text;
    key.current = crypto.randomUUID();
    const begin = performance.now();
    let run: Run = {
      id,
      events: [],
      title: live ? 'Private request' : example.title,
      time: new Date().toLocaleTimeString(),
      elapsed: 0,
      source: saved ? 'Codex replay' : live ? 'Live Codex' : outage ? 'Simulated outage' : 'Codex replay',
    };
    setCurrent(id);
    function step(event: Trace) {
      run = { ...run, events: [...run.events, event], elapsed: Math.round(performance.now() - begin) };
      save(run);
    }
    try {
      step({ label: 'Message received', detail: message });
      await delay();
      let capture;
      if (saved) capture = saved;
      else if (privateMode && live) {
        step({
          label: 'Request sent to Codex',
          detail: 'Fictional input sent through the local signed-in CLI. Waiting for a structured response.',
        });
        try {
          const response = await fetch('/__studio/intake', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Triage-Client': 'studio' },
            body: JSON.stringify({ text }),
            signal: AbortSignal.timeout(80000),
          });
          if (!response.ok) throw Error('unavailable');
          capture = await response.json();
        } catch {
          run = { ...run, source: 'Live fallback' };
          step({
            label: 'Codex unavailable',
            warn: true,
            detail: 'The request failed or was limited. Check the CLI connection and retry.',
          });
          capture = fallback(text);
        }
      } else if (outage) {
        step({
          label: 'Provider unavailable',
          warn: true,
          detail: 'Simulated outage. No provider was contacted.',
        });
        await delay();
        capture = fallback(text);
      } else capture = replay(example);
      const checked = review(message, capture, strict);
      step({
        label:
          run.source === 'Codex replay'
            ? 'Codex response replayed'
            : capture.version === 'local-v1'
              ? 'Local rules applied'
              : 'Codex responded',
        detail: JSON.stringify(capture.answer, null, 2),
      });
      await delay();
      step({
        label: 'Schema validated',
        detail:
          'Known accounts and SKUs only. Quantities must be whole numbers from 1 to 999. Up to 20 lines.',
      });
      await delay();
      run = { ...run, result: checked, elapsed: Math.round(performance.now() - begin) };
      save(run);
    } catch {
      run = { ...run, failed: true };
      step({
        label: 'Validation failed',
        warn: true,
        detail: 'No inventory changes. Retry or choose another scenario.',
      });
      setError('Could not verify this result. Retry the request.');
    } finally {
      setBusy(false);
    }
  }
  function confirm() {
    if (!active || !result) return;
    try {
      save({ ...active, result: decide(result) });
    } catch {
      setError('Could not confirm this step. Inspect the run before retrying.');
    }
  }
  async function transfer() {
    if (!import.meta.env.DEV || !result || !active || busy) return;
    setBusy(true);
    setHandoff(true);
    setError('');
    try {
      const { orderApi } = await import('../api/client');
      const saved = await orderApi.execute(
        { type: 'receive', customer: result.customer, lines: result.lines },
        key.current
      );
      if (!saved.affectedOrder) throw Error();
      setOrder(saved.affectedOrder);
      save({
        ...active,
        result: {
          ...result,
          action: 'done',
          reason:
            'Order #' +
            saved.affectedOrder +
            ' received in the local order desk. Continue there to reserve and release.',
          history: [
            ...result.history,
            { label: 'Approved for order desk', detail: 'PostgreSQL order #' + saved.affectedOrder },
          ],
        },
      });
    } catch {
      setError('Could not confirm the handoff. Check your local API and retry with the same request ID.');
    } finally {
      setBusy(false);
    }
  }
  const complete = result?.action === 'done';
  return (
    <>
      <header>
        <div className="wrap bar">
          <a className="logo" href="#demo">
            <span>
              <Layers size={22} />
            </span>
            Triage <b>AI</b>
          </a>
          <nav aria-label="Portfolio">
            {pages.map((p, i) => (
              <a
                key={p}
                href={['#demo', '#operations', '#case-study'][i]}
                aria-current={page === i ? 'page' : undefined}
              >
                {p}
              </a>
            ))}
          </nav>
          <a className="github" href="https://github.com/Griffin-Hall/support-triage-ai-dashboard" target="_blank" rel="noreferrer">
            <Github size={17} /> GitHub <ArrowUpRight size={14} />
          </a>
        </div>
      </header>
      <main className="wrap">
        {page === 0 ? (
          <>
            <section className="intro">
              <div>
                <div className="kicker">
                  <i /> Griffin Hall <span>/</span> AI & automation
                </div>
                <h1>
                  From inbox to <em>inventory.</em>
                </h1>
                <p>
                  Review an AI draft, resolve an exception and release an order. Every decision leaves a
                  trace.
                </p>
              </div>
              <button className="watch" onClick={() => video.current?.showModal()}>
                <span>
                  <Play size={14} fill="currentColor" />
                </span>
                Watch live demo
              </button>
            </section>
            <section className="workbench" aria-label="Interactive automation">
              <aside className="menu">
                <h2>
                  Scenarios <small>07</small>
                </h2>
                <div className="options">
                  {examples.map((e, i) => {
                    const Icon = icons[i];
                    return (
                      <button
                        key={e.id}
                        disabled={busy}
                        aria-pressed={i === choice}
                        onClick={() => select(i, i === 5 ? false : live)}
                      >
                        <Icon size={18} />
                        {e.title}
                        <ChevronRight size={14} />
                      </button>
                    );
                  })}
                </div>
                <label className="compact">
                  Choose a scenario
                  <select
                    value={choice}
                    disabled={busy}
                    onChange={(e) => select(+e.target.value, +e.target.value === 5 ? false : live)}
                  >
                    {examples.map((e, i) => (
                      <option key={i} value={i}>
                        {e.title}
                      </option>
                    ))}
                  </select>
                </label>
                <a className="footlink" href="#operations">
                  <Activity size={17} /> View operations <ArrowRight size={14} />
                </a>
              </aside>
              <section className="message">
                <div className="paneltop">
                  <div className="eyebrow">
                    <Mail size={16} /> {result ? 'Review' : 'Incoming message'}
                  </div>
                  {privateMode ? (
                    <div className="toggle">
                      {['Replay', 'Live Codex'].map((name, i) => (
                        <button
                          key={name}
                          aria-pressed={live === !!i}
                          disabled={busy || (i === 1 && choice === 5)}
                          onClick={() => select(choice, !!i)}
                        >
                          {name}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <small>Fictional data</small>
                  )}
                </div>
                {!result ? (
                  <>
                    <div className="mail">
                      {live ? (
                        <>
                          <label className="editor">
                            Try a fictional request
                            <textarea
                              maxLength={2000}
                              value={text}
                              disabled={busy}
                              onChange={(e) => setText(e.target.value)}
                            />
                          </label>
                          <details>
                            <summary>Available customers & products</summary>
                            <p>{customers.map((c) => c[0]).join(' · ')}</p>
                            <p>{catalog.map((c) => c[1]).join(' · ')}</p>
                          </details>
                        </>
                      ) : (
                        <>
                          <div className="person">
                            <span>
                              {example.sender
                                .split(' ')
                                .map((n) => n[0])
                                .join('')}
                            </span>
                            <div>
                              <strong>{example.sender}</strong>
                              <small>To Operations</small>
                            </div>
                          </div>
                          <h2>{example.subject}</h2>
                          <p className="body">{example.body}</p>
                        </>
                      )}
                    </div>
                    <div className="action">
                      <button className="primary" disabled={busy || !text.trim()} onClick={() => start()}>
                        {busy ? (
                          <>
                            <LoaderCircle className="spin" size={18} /> Processing…
                          </>
                        ) : (
                          <>
                            <Play size={15} fill="currentColor" />
                            {live ? 'Send to Codex' : outage ? 'Simulate outage' : 'Run workflow'}
                            <ArrowRight size={17} />
                          </>
                        )}
                      </button>
                      <small>
                        {live
                          ? 'Sends text through your ChatGPT sign-in. Use fictional data only.'
                          : outage
                            ? 'Test the local parser with a simulated provider failure.'
                            : 'Recorded Codex output · Interactive stock and approval checks'}
                      </small>
                    </div>
                  </>
                ) : (
                  <>
                    <Outcome
                      key={active.id}
                      result={result}
                      edited={active.editedReply}
                      edit={(value) =>
                        save({
                          ...active,
                          editedReply: value === result.capture.answer.reply ? undefined : value,
                        })
                      }
                    />
                    <div className="action">
                      {complete ? (
                        <>
                          {order && (
                            <a className="primary" href={'/orders?order=' + order}>
                              Open order #{order}
                              <ArrowRight size={16} />
                            </a>
                          )}
                          <button
                            className={order ? 'subtle' : 'primary'}
                            onClick={() => select((choice + 1) % examples.length, false)}
                          >
                            Next scenario <ArrowRight size={16} />
                          </button>
                        </>
                      ) : (
                        <>
                          {!handoff && (
                            <button className="primary" onClick={confirm} disabled={busy}>
                              {actionLabels[result.action]}
                              <ArrowRight size={16} />
                            </button>
                          )}
                          {import.meta.env.DEV &&
                            (!live || active?.source === 'Live Codex') &&
                            ['approve', 'hold'].includes(result.action) && (
                              <button className="subtle" onClick={transfer} disabled={busy}>
                                {handoff ? 'Retry order handoff' : 'Approve in local order desk instead'}{' '}
                                <ArrowUpRight size={15} />
                              </button>
                            )}
                        </>
                      )}
                      {live && active?.source === 'Live Codex' && !handoff && (
                        <button className="subtle" disabled={busy} onClick={() => start(result.capture)}>
                          Replay this response offline
                        </button>
                      )}
                      <button
                        className="subtle"
                        disabled={busy}
                        onClick={() => {
                          setCurrent(undefined);
                          setError('');
                          setOrder(undefined);
                          setHandoff(false);
                        }}
                      >
                        <RotateCcw size={14} />
                        {live ? 'Edit or retry' : 'Restart scenario'}
                      </button>
                    </div>
                  </>
                )}
                {error && <p role="alert">{error}</p>}
              </section>
              <section className="trace">
                <div className="paneltop">
                  <h2>
                    <Activity size={18} /> Execution trace
                  </h2>
                  <small className={busy ? 'running' : ''}>
                    {busy
                      ? 'Running'
                      : complete
                        ? 'Complete'
                        : result
                          ? 'Review'
                          : active?.failed
                            ? 'Failed'
                            : 'Ready'}
                  </small>
                </div>
                <div className="rail" aria-live="polite">
                  {!active
                    ? [
                        'Receive message',
                        outage ? 'Run local fallback' : 'Extract & classify',
                        'Validate response',
                        'Check business rules',
                        'Human review',
                      ].map((label, i) => (
                        <div className="placeholder" key={label}>
                          <span>{i + 1}</span>
                          {label}
                        </div>
                      ))
                    : [...active.events, ...(result?.history || [])].map((event, i) => (
                        <details key={active.id + '-' + i} className={event.warn ? 'warning' : ''}>
                          <summary>
                            {event.warn ? <CircleAlert size={19} /> : <CircleCheck size={19} />}
                            {event.label}
                            <ChevronRight size={14} />
                          </summary>
                          <pre>{event.detail}</pre>
                        </details>
                      ))}
                  {result && !complete && (
                    <div className="placeholder waiting">
                      <span>
                        <ShieldCheck size={15} />
                      </span>
                      Awaiting your decision
                    </div>
                  )}
                </div>
                <div className="trace-end">
                  <Radio size={16} />
                  {active
                    ? active.source +
                      (result
                        ? ' · ' +
                          result.capture.ms.toLocaleString() +
                          ' ms ' +
                          (active.source === 'Codex replay' ? 'original run' : 'processing')
                        : '')
                    : live
                      ? 'Private CLI connection'
                      : outage
                        ? 'Offline recovery test'
                        : 'Replay mode · No live requests'}
                </div>
              </section>
            </section>
            <div className="below">
              <span>
                <ShieldCheck size={16} /> Each scenario starts with fresh sample inventory. No orders ship.
              </span>
              <a href="#case-study">
                How I built this <ArrowRight size={15} />
              </a>
            </div>
          </>
        ) : page === 1 ? (
          <Operations runs={runs} strict={strict} setStrict={setStrict} privateMode={privateMode} />
        ) : (
          <Study />
        )}
      </main>
      <dialog ref={video} onClose={(e) => e.currentTarget.querySelector('video')?.pause()}>
        <div className="paneltop">
          <strong>Live Codex walkthrough</strong>
          <button aria-label="Close video" onClick={() => video.current?.close()}>
            <X />
          </button>
        </div>
        <video
          controls
          playsInline
          preload="none"
          aria-label="Captioned screen recording of live Codex processing"
          src="./live.mp4"
        />
        <details>
          <summary>Read transcript</summary>
          <p>
            I send a fictional order for sixteen monitor arms and nine cables through Codex. The model
            extracts the requested quantities. The warehouse has six arms, so I approve a hold. I receive ten
            more arms, retry the stock check and release the order. Operations shows the measured duration and
            token usage. The case study compares two prompt versions on six requests.
          </p>
        </details>
      </dialog>
    </>
  );
}
function Outcome({
  result: r,
  edited,
  edit,
}: {
  result: Result;
  edited?: string;
  edit: (text: string) => void;
}) {
  const a = r.capture.answer;
  const done = r.action === 'done';
  const [original, setOriginal] = useState(false);
  const [editing, setEditing] = useState(false);
  const review = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const panel = review.current?.closest('.message');
    if (panel && panel.getBoundingClientRect().bottom > window.innerHeight) {
      panel.scrollIntoView({
        block: 'start',
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      });
    }
  }, []);
  const reply = edited ?? a.reply;
  const archived = done || r.action === 'release' || r.action === 'restock';
  const report = a.kind === 'report';
  return (
    <div className="outcome" ref={review}>
      <div
        className={'notice ' + (done || r.action === 'release' || r.action === 'approve' ? 'ok' : '')}
        role="status"
      >
        {done ? <PackageCheck /> : <ShieldCheck />}
        <div>
          <strong>
            {done
              ? 'Run complete'
              : r.action === 'restock'
                ? 'On hold'
                : r.action === 'release'
                  ? 'Ready to release'
                  : r.action === 'hold'
                    ? 'Stock shortage'
                    : 'Review required'}
          </strong>
          <p>{r.reason}</p>
        </div>
      </div>
      {r.customer >= 0 && a.kind === 'order' && (
        <>
          <strong>{a.company}</strong>
          <small>
            {r.action === 'clarify' || a.addressChange ? 'Previous address · ' : ''}
            {customers[r.customer].slice(2).join(', ')}
          </small>
        </>
      )}
      {r.lines.map(([p, q], i) => (
        <div className="line" key={i}>
          <span>
            {catalog[p][1]} <b>× {q}</b>
          </span>
          <small>{r.db.stock[p] - reserved(r.db, p)} available</small>
        </div>
      ))}
      <div className="correspondence">
        <div className="mail-tabs" role="group" aria-label="Compare correspondence">
          <button aria-pressed={!original} onClick={() => setOriginal(false)}>
            {report ? 'Shift briefing' : archived ? 'Initial draft' : 'Draft reply'}
          </button>
          <button aria-pressed={original} onClick={() => setOriginal(true)}>
            Original email
          </button>
        </div>
        {original ? (
          <p>{r.capture.text}</p>
        ) : (
          <>
            {editing && !archived ? (
              <textarea
                aria-label="Edit draft"
                value={reply}
                maxLength={1800}
                onChange={(event) => edit(event.target.value)}
              />
            ) : (
              <p>{reply || 'No draft available. Write a reply after reviewing the original email.'}</p>
            )}
            <div className="draft-info">
              <small>
                {archived
                  ? 'At intake'
                  : edited !== undefined
                    ? 'Edited'
                    : r.capture.version === 'local-v1'
                      ? 'Local template'
                      : 'Codex'}{' '}
                · {report ? 'Internal only' : 'Unsent'}
              </small>
              {!archived && (
                <>
                  {edited !== undefined && <button onClick={() => edit(a.reply)}>Restore</button>}
                  <button onClick={() => setEditing(!editing)}>
                    {editing ? 'Done editing' : 'Edit draft'}
                  </button>
                </>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
createRoot(document.getElementById('root')!).render(<App />);
