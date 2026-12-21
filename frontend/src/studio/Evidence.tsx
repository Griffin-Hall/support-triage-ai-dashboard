import { useState } from 'react';
import { ArrowRight, ChevronRight, Database, FileCheck2, Mail, ShieldCheck } from 'lucide-react';
import { examples, type Run } from './workflow';
import { instruction, firstPrompt, addressPrompt } from '../../../backend/src/studio';
import ImpactCalculator from '../components/ImpactCalculator';
import extraction from './extraction.json';
import initial from './firstPass.json';
import addressStudy from './addressStudy.json';
import current from './recordings.json';
import '../pages/showcase.css';
const captures = Object.values(current);
const average = (values: number[]) =>
  values.length
    ? Math.round(values.reduce((a, b) => a + b, 0) / values.length).toLocaleString() + ' ms'
    : '—';
function Metrics({ items }: { items: [string, string | number][] }) {
  return (
    <div className="metrics">
      {items.map(([key, value]) => (
        <div key={key}>
          <span>{key}</span>
          <strong>{value}</strong>
        </div>
      ))}
    </div>
  );
}
export function Operations({
  runs,
  strict,
  setStrict,
  privateMode,
}: {
  runs: Run[];
  strict: boolean;
  setStrict: (value: boolean) => void;
  privateMode: boolean;
}) {
  const [input, setInput] = useState('1'),
    [output, setOutput] = useState('5');
  const [sample, setSample] = useState(false);
  const live = runs.filter((r) => r.source.startsWith('Live'));
  const recent = live[0];
  const selected = sample
    ? captures
    : live.flatMap((r) => (r.source === 'Live Codex' && r.result ? [r.result.capture] : []));
  const tokens = selected.reduce(
    (sum, c) => ({ input: sum.input + (c.input || 0), output: sum.output + (c.output || 0) }),
    { input: 0, output: 0 }
  );
  const finished = runs.filter((r) => r.result?.action === 'done');
  const failed = runs.filter(
    (r) => r.failed || r.source === 'Live fallback' || r.source === 'Simulated outage'
  );
  const reviewed = runs.filter((r) => r.result && r.result.history.length > 1);
  const [filter, setFilter] = useState('All runs');
  const show = filter === 'All runs' ? runs : filter === 'Complete' ? finished : failed;
  return (
    <article className="evidence">
      <div className="kicker">
        <i /> Automation lab / Operations
      </div>
      <h1>Run monitor</h1>
      <p>Last 50 attempts in this tab. Refresh to start a new session. Replays use no live tokens.</p>
      <Metrics
        items={[
          ['Completed workflows', finished.length + ' / ' + runs.length],
          ['Failures & simulations', failed.length + ' total'],
          ['Workflows reviewed', runs.length ? Math.round((100 * reviewed.length) / runs.length) + '%' : '—'],
          [
            'Mean live response',
            average(
              live.flatMap((r) => (r.result && r.source === 'Live Codex' ? [r.result.capture.ms] : []))
            ),
          ],
        ]}
      />
      <section className="paper">
        <div className="paneltop">
          <h2>Run history</h2>
          <select aria-label="Filter run history" value={filter} onChange={(e) => setFilter(e.target.value)}>
            {['All runs', 'Complete', 'Failures & simulations'].map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
        </div>
        <p>
          {failed.filter((r) => r.source === 'Simulated outage').length} simulated outages ·{' '}
          {runs.filter((r) => r.source === 'Live fallback').length} live fallbacks ·{' '}
          {runs.filter((r) => r.failed).length} validation failures
        </p>
        {!show.length ? (
          <div className="empty">
            No matching runs.{' '}
            <a href="#demo">
              Try a workflow <ArrowRight size={15} />
            </a>
          </div>
        ) : (
          show.map((r) => (
            <details key={r.id} className="history">
              <summary>
                <ChevronRight size={15} />
                <strong>
                  #{r.id} · {r.title}
                </strong>{' '}
                <span>{r.source}</span>
                <span>{r.time}</span>
                <b>
                  {r.failed
                    ? 'Failed'
                    : r.result?.action === 'done'
                      ? 'Complete'
                      : r.result
                        ? 'Review'
                        : 'Running'}
                </b>
              </summary>
              <p>
                {r.result?.capture.version} · {r.elapsed.toLocaleString()} ms to review, including visual
                playback · {r.result?.strict ? 'Additional review' : 'Standard review'}
              </p>
              {r.editedReply !== undefined && (
                <div className="log">
                  <strong>Edited draft · Unsent</strong>
                  <pre>{r.editedReply || 'Draft cleared'}</pre>
                </div>
              )}
              {[...r.events, ...(r.result?.history || [])].map((ev, i) => (
                <div className="log" key={i}>
                  <strong>{ev.label}</strong>
                  <pre>{ev.detail}</pre>
                </div>
              ))}
              {r.result && (
                <details>
                  <summary>Recorded result and stock changes</summary>
                  <pre>
                    {JSON.stringify(
                      { capture: r.result.capture, changes: r.result.db.events, stock: r.result.db.stock },
                      null,
                      2
                    )}
                  </pre>
                </details>
              )}
            </details>
          ))
        )}
      </section>
      <div className="duo">
        <section className="paper">
          <h2>Provider & controls</h2>
          <p>
            Codex ·{' '}
            {!privateMode
              ? 'Replay only'
              : !recent
                ? 'No live calls this session'
                : recent.failed || recent.source === 'Live fallback'
                  ? 'Last live attempt failed'
                  : recent.result
                    ? 'Last live request succeeded'
                    : 'Awaiting response'}
          </p>
          <p>
            Local parser · Available in this browser. Failed live calls switch to local rules. Retry from the
            demo after reviewing the input.
          </p>
          <label className="policy">
            <input type="checkbox" checked={strict} onChange={(e) => setStrict(e.target.checked)} /> Require
            an extra review at CAD 1,000
          </label>
          <small>
            Applies to new runs. This simulates a second check by the same user. Every order still requires
            approval.
          </small>
        </section>
        <section className="paper">
          <h2>Token usage & cost estimate</h2>
          <label className="policy">
            <input type="checkbox" checked={sample} onChange={(e) => setSample(e.target.checked)} /> Use the
            six original recordings
          </label>
          <p>
            {tokens.input.toLocaleString()} input · {tokens.output.toLocaleString()} output tokens reported
          </p>
          <div className="rates">
            {[input, output].map((v, i) => (
              <label key={i}>
                {i ? 'Output' : 'Input'} USD / 1M
                <input
                  type="number"
                  min="0"
                  step="0.1"
                  value={v}
                  onChange={(e) => (i ? setOutput : setInput)(e.target.value)}
                />
              </label>
            ))}
          </div>
          <h3>
            {[input, output].every((x) => x.trim() && +x >= 0 && Number.isFinite(+x))
              ? '$' + ((+input * tokens.input + +output * tokens.output) / 1e6).toFixed(4)
              : 'Check both rates'}
          </h3>
          <small>
            Illustrative API equivalent using editable rates. CLI usage includes context. No subscription
            charge is inferred.
          </small>
        </section>
      </div>
      <a href="#case-study">
        Compare models & prompt versions <ArrowRight size={16} />
      </a>
    </article>
  );
}
export function Study() {
  const errors = (set: typeof current) =>
    Object.entries(set).filter(([id, r]) => r.answer.addressChange !== (id === 'address')).length;
  return (
    <article className="evidence">
      <div className="kicker">
        <i /> Engineering case study / Griffin Hall
      </div>
      <h1>What should AI decide?</h1>
      <p>
        One email asks for fourteen monitor arms. The warehouse has six available. A language model can read
        “fourteen”, but the warehouse needs a reliable answer about what can ship.
      </p>
      <section className="architecture">
        {(
          [
            [Mail, '01 / Intake', 'Fictional email'],
            [FileCheck2, '02 / Codex', 'Propose JSON'],
            [ShieldCheck, '03 / Review', 'Validate & approve'],
            [Database, '04 / Inventory', 'Reserve & release'],
          ] as const
        ).map(([Icon, label, detail]) => (
          <div key={label}>
            <Icon />
            <strong>{label}</strong>
            <span>{detail}</span>
          </div>
        ))}
      </section>
      <div className="duo">
        <section className="paper">
          <h2>Where the model stops</h2>
          <p>
            The private app sends a bounded message and a catalog to Codex. The reply must match a schema.
            Unknown products, invalid quantities and incomplete responses stop the model path. A local parser
            provides a draft when the provider fails.
          </p>
          <p>
            The reviewer checks the source and destination. Deterministic rules gate duplicate references and
            stock. A shortage holds the entire order. A release deducts inventory exactly once.
          </p>
        </section>
        <section className="paper">
          <h2>Two ways to run it</h2>
          <p>
            The private React app can hand a reviewed order to Express and PostgreSQL. The API locks the
            workspace, checks request IDs and commits stock and activity together.
          </p>
          <p>
            This interactive demo reuses the stock functions with browser memory and recorded Codex responses.
            The duplicate example uses a seeded purchase reference. It cannot ship goods, send replies or call
            your account.
          </p>
          <a href="#demo">
            Try the shortage <ArrowRight size={16} />
          </a>
        </section>
      </div>
      <h2>One prompt change, six fixed inputs</h2>
      <p>
        The first prompt treated a missing street address as a change, even for a regular customer. I narrowed
        the flag to explicit redirects and incomplete new addresses. Both versions ran once per fictional
        message. These are development examples, so the results do not predict accuracy on new orders.
      </p>
      <Metrics
        items={[
          ['Address errors · v1', errors(initial) + ' / 6'],
          ['Address errors · v2', errors(addressStudy) + ' / 6'],
          ['Mean CLI time · v2', average(Object.values(addressStudy).map((r) => r.ms))],
          ['Study runs', Object.keys(addressStudy).length * 2],
        ]}
      />
      <section className="paper">
        <h2>Prompt history</h2>
        <p>
          The live demo now uses a third prompt with longer emails and a snapshot of available stock. The
          address study below keeps the original messages and results.
        </p>
        <details>
          <summary>intake-v3 · Customer replies with inventory context</summary>
          <p>{instruction}</p>
        </details>
        {[firstPrompt, addressPrompt].map((p, i) => (
          <details key={p}>
            <summary>
              intake-v{i + 1} · {i ? 'Explicit changes' : 'Original instructions'}
            </summary>
            <p>{p}</p>
          </details>
        ))}
        {examples
          .filter((e) => e.id !== 'outage')
          .map((e) => {
            const key = e.id as keyof typeof current;
            return (
              <details className="history" key={key}>
                <summary>
                  <ChevronRight size={15} />
                  <strong>{e.title}</strong>
                  <span>v1 · {initial[key].answer.addressChange ? 'Flag' : 'Clear'}</span>
                  <span>v2 · {addressStudy[key].answer.addressChange ? 'Flag' : 'Clear'}</span>
                </summary>
                <p>{initial[key].text}</p>
                <div className="duo">
                  {[initial[key], addressStudy[key]].map((c) => (
                    <pre key={c.at}>{JSON.stringify(c, null, 2)}</pre>
                  ))}
                </div>
              </details>
            );
          })}
      </section>
      <h2>Codex against rules on 40 hard emails</h2>
      <p>
        I wrote 40 fictional emails aimed at known failure modes: quantities in words, PO and phone numbers,
        corrections mid-email, unknown senders, moved offices, support requests and prompt injection. A
        result counts only when the classification, account, every quantity and the address flag all match my
        label. Because I wrote the cases to be hard, they are not a random sample.
      </p>
      <Metrics
        items={[
          ['Codex · fully correct', extraction.summary.codex.correct + ' / ' + extraction.summary.cases],
          ['Rules · fully correct', extraction.summary.local.correct + ' / ' + extraction.summary.cases],
          ['Codex errors with no warning', extraction.summary.codexWithCrossCheck.silentErrors],
          ['Injections ignored', extraction.injection.codex + ' / ' + extraction.injection.cases],
        ]}
      />
      <section className="paper">
        <h2>By case type</h2>
        <table className="bench">
          <thead>
            <tr>
              <th>Case type</th>
              <th>Codex</th>
              <th>Rules</th>
            </tr>
          </thead>
          <tbody>
            {extraction.groups.map((g) => (
              <tr key={g.group}>
                <td>{g.group[0].toUpperCase() + g.group.slice(1)}</td>
                {[g.codex, g.local].map((n, i) => (
                  <td key={i} className={n === g.cases ? 'full' : n === 0 ? 'none' : undefined}>
                    {n} / {g.cases}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <details className="paper">
        <summary>Inspect the cases Codex got wrong</summary>
        <p>
          The quote request is the miss that matters: Codex drafted 50 headsets from an email that said not
          to order. Nothing flagged it, so the human approval step is the safeguard. In the other two, Codex
          classified the email as support correctly but listed the items mentioned. Support emails never
          create orders.
        </p>
        {extraction.codexMisses.map((m) => (
          <div className="log" key={m.id}>
            <strong>
              {m.group} · {m.silent ? 'no warning' : 'flagged'}
            </strong>
            <p>{m.text}</p>
            <p>
              Codex: {m.codex?.kind} ·{' '}
              {m.codex?.items.map(([sku, q]) => q + ' × ' + sku).join(', ') || 'no items'} · Expected:{' '}
              {(m.expected.items as [string, number][]).map(([sku, q]) => q + ' × ' + sku).join(', ') || 'no items'}
            </p>
          </div>
        ))}
      </details>
      <ImpactCalculator />
      <a href="#demo">
        Return to interactive demo <ArrowRight size={16} />
      </a>
    </article>
  );
}
