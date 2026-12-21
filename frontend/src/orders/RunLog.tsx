import type { Run } from './data';
export default function RunLog({ runs, open }: { runs: Run[]; open: (r: Run) => void }) {
  const approved = runs.filter((r) => r.orderNumber);
  const fallback = runs.filter((r) => r.engine.includes('→'));
  const tokens = runs.reduce((sum, r) => sum + (r.tokens || 0), 0);
  return (
    <>
      <section className="metrics">
        {[
          ['Extraction runs', runs.length],
          ['Approved', approved.length],
          ['Corrections', approved.filter((r) => r.corrected).length],
          ['Fallbacks', fallback.length],
        ].map(([label, n]) => (
          <div className="metric panel" key={label}>
            <div>
              {label}
              <b>{n}</b>
            </div>
          </div>
        ))}
      </section>
      <div className="panel message">
        <h2>Extraction history</h2>
        <p className="hint">
          Last 100 runs in this workspace · {tokens.toLocaleString()} reported model tokens. Local rules and
          simulated outages use no paid calls.
        </p>
        {!runs.length && <p>Import an email to see the extracted items and timing here.</p>}
        {runs.map((r) => (
          <button key={r.id} className="run-line" onClick={() => open(r)}>
            <span>
              <strong>{r.engine}</strong>
              <small>
                {new Date(r.createdAt).toLocaleString()} · {r.durationMs} ms
                {r.tokens != null ? ' · ' + r.tokens + ' tokens' : ''}
              </small>
            </span>
            <span>{r.lines.length} items</span>
            <span className={'level ' + (r.orderNumber ? 'LOW' : 'MEDIUM')}>
              {r.orderNumber ? '#' + r.orderNumber + (r.corrected ? ' · Corrected' : '') : 'Review'}
            </span>
          </button>
        ))}
      </div>
    </>
  );
}
