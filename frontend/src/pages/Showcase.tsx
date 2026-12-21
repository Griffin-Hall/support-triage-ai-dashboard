import ImpactCalculator from '../components/ImpactCalculator';
import CompareModels from '../components/CompareModels';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Layers,
  ArrowUpRight,
  ArrowRight,
  Github,
  ArrowDown,
  Mail,
  CircleCheck,
  Boxes,
  ShieldCheck,
  RotateCcw,
  FileCheck2,
  Play,
  Cpu,
  Database,
  Activity,
} from 'lucide-react';
import { orderApi, statsApi } from '../api/client';
import { scenarios, message } from '../orders/scenarios';
import { catalog, type Run } from '../orders/data';
import './showcase.css';

export default function Showcase() {
  const [choice, setChoice] = useState(0);
  const [run, setRun] = useState<Run>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [report, setReport] = useState<Awaited<ReturnType<typeof statsApi.evaluate>>>();
  const example = scenarios[choice];
  useEffect(() => {
    window.scrollTo(0, 0);
    const title = document.title;
    document.title = 'Triage AI · Griffin Hall';
    statsApi
      .evaluate()
      .then(setReport)
      .catch(() => setReport(undefined));
    return () => {
      document.title = title;
    };
  }, []);
  async function extract() {
    setBusy(true);
    setError('');
    try {
      const data = await orderApi.execute(
        { type: 'extract', text: message(choice), mode: example.mode },
        crypto.randomUUID()
      );
      setRun(data.runs.find((r) => r.id === data.affectedRun));
    } catch {
      setError('The order service is unavailable. Check the local API and try again.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="show">
      <header>
        <div className="show-width show-bar">
          <Link to="/showcase" className="wordmark">
            <span>
              <Layers size={22} />
            </span>
            Triage<em>AI</em>
          </Link>
          <nav>
            <a href="#workflow">Workflow</a>
            <a href="#evaluation">Evaluation</a>
            <a href="#impact">Impact</a>
            <a href="https://github.com/Griffin-Hall" target="_blank" rel="noreferrer">
              <Github size={16} />
              GitHub
              <ArrowUpRight size={14} />
            </a>
          </nav>
          <Link to="/" className="show-button dark">
            Open workspace
            <ArrowUpRight size={16} />
          </Link>
        </div>
      </header>
      <main>
        <section className="show-hero">
          <div className="show-width show-grid">
            <div className="pitch">
              <div className="micro">
                <span />
                Griffin Hall <i /> Applied AI & automation
              </div>
              <h1>
                From inbox
                <br />
                to <em>inventory.</em>
              </h1>
              <p>
                Turn a customer email into a reviewed sales order. Check stock, catch exceptions and release the
                right items from one workspace.
              </p>
              <div className="show-actions">
                <a href="/studio/" className="show-button">
                  Try interactive demo <ArrowRight size={17} />
                </a>
                <a className="text-link" href="#workflow">
                  How it works
                  <ArrowDown size={15} />
                </a>
              </div>
              <div className="stack">
                <span>TypeScript</span>
                <span>React</span>
                <span>Node.js</span>
                <span>PostgreSQL</span>
              </div>
            </div>
            <div className="sample">
              <div className="sample-title">
                <span>
                  <i /> Interactive example
                </span>
                <small>Fictional data</small>
              </div>
              <div className="switcher">
                {scenarios.map((s, i) => (
                  <button
                    key={s.label}
                    disabled={busy}
                    aria-pressed={i === choice}
                    onClick={() => {
                      setChoice(i);
                      setRun(undefined);
                      setError('');
                    }}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
              <div className="letter">
                <div className="letter-head">
                  <div className="monogram">
                    {example.sender
                      .split(' ')
                      .map((v) => v[0])
                      .join('')}
                  </div>
                  <div>
                    <strong>{example.sender}</strong>
                    <small>
                      {example.company} · {example.city}
                    </small>
                  </div>
                  <Mail size={18} />
                </div>
                <h2>{example.subject}</h2>
                <p>{example.body}</p>
              </div>
              <div className="run-result" aria-live="polite">
                {run ? (
                  <>
                    <div className="run-title">
                      <CircleCheck size={17} />
                      {run.engine} · {run.durationMs} ms
                    </div>
                    {run.lines.map(([p, q]) => (
                      <div className="parsed-line" key={p}>
                        <span>{catalog[p][0]}</span>
                        {catalog[p][1]}
                        <b>× {q}</b>
                      </div>
                    ))}
                    <Link className="show-button" to={'/orders?review=' + run.id}>
                      Review extracted order
                      <ArrowRight size={16} />
                    </Link>
                  </>
                ) : (
                  <>
                    <button className="show-button" disabled={busy} onClick={extract}>
                      <Play size={15} fill="currentColor" />
                      {busy ? 'Extracting…' : choice === 2 ? 'Simulate outage' : 'Run extraction'}
                    </button>
                    <small>
                      {error ||
                        (choice === 2
                          ? 'Simulates a failed model call and runs local rules.'
                          : 'Runs local rules. No API key or sign-in required.')}
                    </small>
                  </>
                )}
              </div>
            </div>
          </div>
        </section>
        <section className="show-width steps-show" id="workflow">
          <div className="micro">01 &nbsp; / &nbsp; Workflow</div>
          <h2>What happens behind the scenes</h2>
          <div className="show-features">
            {[
              {
                Icon: FileCheck2,
                title: 'Extract the request',
                body: 'The local parser matches products and quantities. A configured model can also propose a draft. Unclear destinations get flagged.',
              },
              {
                Icon: ShieldCheck,
                title: 'Review before committing',
                body: 'Compare every line with the original email. The system keeps the proposed values so you can inspect corrections after approval.',
              },
              {
                Icon: Boxes,
                title: 'Reserve stock once',
                body: 'PostgreSQL checks the whole order in one transaction. If stock runs short, open a support ticket and retry after restocking.',
              },
              {
                Icon: RotateCcw,
                title: 'Recover from failure',
                body: 'If the model fails, local rules still produce a draft for review. Replayed database requests can’t deduct stock twice.',
              },
            ].map(({ Icon, title, body }) => (
              <article key={title}>
                <Icon size={23} />
                <h3>{title}</h3>
                <p>{body}</p>
              </article>
            ))}
          </div>
        </section>
        <section id="evaluation">
          <div className="show-width">
            <div className="micro">02 &nbsp; / &nbsp; Evaluation</div>
            <h2>How well does ticket triage work?</h2>
            <p>
              I tested two approaches on 50 fictional messages. Each naive Bayes prediction uses the other 49
              messages for training. The rules matched more categories on this small set, so the model stays
              advisory.
            </p>
            {report ? (
              <div className="scoreboard">
                {[
                  ['Rules · correct category', report.matches, report.total],
                  ['Naive Bayes · correct category', report.modelMatches, report.total],
                  ['Urgent tickets found', report.detected, report.urgent],
                  [
                    'False urgent alerts',
                    report.errors.filter((r) => r.priority !== 'URGENT' && r.predictedPriority === 'URGENT')
                      .length,
                    report.total - report.urgent,
                  ],
                ].map(([label, value, outOf]) => (
                  <div key={label}>
                    <b>
                      {value} <span>/ {outOf}</span>
                    </b>
                    {label}
                  </div>
                ))}
              </div>
            ) : (
              <p>Connect the local API to load evaluation results.</p>
            )}
            <CompareModels />
            <div className="show-actions">
              <Link className="show-button" to="/stats">
                Inspect results
                <ArrowRight size={16} />
              </Link>
              <Link className="text-link" to="/orders?runs=1">
                View extraction runs
                <ArrowRight size={16} />
              </Link>
            </div>
          </div>
        </section>
        <ImpactCalculator />
      </main>
      <footer className="show-width">
        <b>Griffin Hall</b>
        <span>
          <Cpu /> Extraction
        </span>
        <span>
          <Database /> Inventory
        </span>
        <span>
          <Activity /> Monitoring
        </span>
      </footer>
    </div>
  );
}
