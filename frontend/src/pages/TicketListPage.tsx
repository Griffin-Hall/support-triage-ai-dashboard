import { useEffect, useState, useRef } from 'react';
import { Link, useSearchParams, useOutletContext } from 'react-router-dom';
import {
  Search,
  SlidersHorizontal,
  Plus,
  ArrowDownWideNarrow,
  Flag,
  ChevronLeft,
  ChevronRight,
  Inbox,
  CheckCircle2,
} from 'lucide-react';
import { ticketsApi } from '../api/client';
import { Priority, Tag, type TicketFilters, type Stats, type PaginatedTickets } from '../types';
import StatsPanel from '../components/StatsPanel';
import NewTicket from '../components/NewTicket';
import { formatRelativeTime } from '../utils/ticketPresentation';

const label = (v: string) => (v === 'MISC' ? 'Other' : v[0] + v.slice(1).toLowerCase());
function snippet(text: string) {
  return text.slice(0, 160);
}
function formatDateTime(s: string) {
  return new Date(s).toLocaleString();
}
export default function TicketListPage() {
  const { stats, revision } = useOutletContext<{ stats: Stats | null; revision: number }>();
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState<PaginatedTickets>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);
  const [retry, setRetry] = useState(0);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const search = params.get('search') || '';
  const [input, setInput] = useState(search);
  const typing = useRef(false);
  const searchBox = useRef<HTMLInputElement>(null);
  const page = Math.max(1, Number.parseInt(params.get('page') || '1') || 1);
  const queue = params.get('queue');
  const filtered = params.has('priority') || params.has('tag');
  const special = queue || params.has('escalated');
  const title = queue
    ? (queue === 'URGENT' ? 'High & urgent' : label(queue)) + ' tickets'
    : special
      ? 'Escalations'
      : 'Ticket inbox';
  function updateFilters(values: Record<string, string>, replace = false) {
    const p = new URLSearchParams(params);
    p.delete('page');
    Object.entries(values).forEach(([k, v]) => (v ? p.set(k, v) : p.delete(k)));
    setParams(p, { replace });
  }
  useEffect(() => setInput(search), [search]);
  useEffect(() => {
    if (search === input || !typing.current) return;
    const timer = setTimeout(() => {
      typing.current = false;
      updateFilters({ search: input }, true);
    }, 260);
    return () => clearTimeout(timer);
  }, [input, params]);
  useEffect(() => {
    const shortcut = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        !adding &&
        !document.querySelector('[role="dialog"]') &&
        !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName || '')
      ) {
        e.preventDefault();
        searchBox.current?.focus();
      }
    };
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, [adding]);
  useEffect(() => {
    let current = true;
    setLoading(true);
    setError('');
    const filters: TicketFilters = { ...Object.fromEntries(params), page, limit: 15 };
    ticketsApi
      .getAll(filters)
      .then((next) => {
        if (!current) return;
        if (page > Math.max(1, next.pagination.pages)) {
          updateFilters({ page: String(Math.max(1, next.pagination.pages)) }, true);
          return;
        }
        setData(next);
      })
      .catch((err) => {
        if (current) setError(err.message);
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [params, revision, retry]);
  const pg = data?.pagination;
  const active = params.get('status') || '';
  return (
    <>
      <div className="page-title">
        <h1>{title}</h1>
        <button className="primary" onClick={() => setAdding(true)}>
          <Plus />
          New ticket
        </button>
      </div>
      {adding && <NewTicket close={() => setAdding(false)} />}
      {!special && <StatsPanel stats={stats} />}
      {queue === 'URGENT' && (
        <p className="hint">Open tickets with high or urgent priority across all categories.</p>
      )}
      {params.has('escalated') && <p className="hint">Open tickets flagged by an agent for a second review.</p>}
      <section className="panel table-panel" aria-label="Ticket list">
        <div className="toolbar">
          {!special && (
            <div className="segments">
              {['', 'OPEN', 'CLOSED'].map((v) => (
                <button key={v} aria-pressed={v === active} onClick={() => updateFilters({ status: v })}>
                  {v ? label(v) : 'All tickets'}
                </button>
              ))}
            </div>
          )}
          <label className="finder">
            <Search />
            <input
              type="search"
              placeholder="Search tickets…"
              aria-label="Search tickets"
              value={input}
              ref={searchBox}
              onChange={(e) => {
                typing.current = true;
                setInput(e.target.value);
              }}
            />
            <kbd>/</kbd>
          </label>
          <button className="soft-button" aria-expanded={filtersOpen} onClick={() => setFiltersOpen(!filtersOpen)}>
            <SlidersHorizontal />
            Filters{filtered ? ' •' : ''}
          </button>
          <label className="sort soft-button">
            <ArrowDownWideNarrow />
            <select
              aria-label="Sort tickets"
              value={params.get('sort') || ''}
              onChange={(e) => updateFilters({ sort: e.target.value })}
            >
              <option value="">Newest</option>
              <option value="oldest">Oldest</option>
            </select>
          </label>
        </div>
        {(filtersOpen || filtered) && (
          <div className="filterbar">
            {filtersOpen &&
              (['tag', 'priority'] as const).map((key) => (
                <label key={key}>
                  {key === 'tag' ? 'Category' : 'Priority'}
                  <select value={params.get(key) || ''} onChange={(e) => updateFilters({ [key]: e.target.value })}>
                    <option value="">Any</option>
                    {Object.values(key === 'tag' ? Tag : Priority).map((v) => (
                      <option value={v} key={v}>
                        {label(v)}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            {!filtersOpen &&
              [params.get('tag'), params.get('priority')].map((v) => v && <span key={v}>{label(v)}</span>)}
            <button onClick={() => updateFilters({ priority: '', tag: '', search: '', sort: '' })}>
              Reset filters
            </button>
          </div>
        )}
        {error ? (
          <div className="empty" role="alert">
            {error}
            <button className="soft-button" onClick={() => setRetry(retry + 1)}>
              Retry
            </button>
          </div>
        ) : (
          <>
            <div className="ticket-row column-labels" aria-hidden="true">
              <span>Customer</span>
              <span>Subject</span>
              <span>Category</span>
              <span>Priority</span>
              <span>Received</span>
            </div>
            <ul aria-busy={loading}>
              {data?.tickets.map((t) => {
                const a = t.aiAnalysis;
                const initials = t.customerName
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((v) => v[0])
                  .join('');
                return (
                  <li key={t.id}>
                    <Link className="ticket-row" to={'/tickets/' + t.id} state={{ from: '/?' + params }}>
                      <div className="person">
                        <span
                          className={'avatar tone' + ((t.customerName.charCodeAt(0) + t.customerName.length) % 6)}
                          aria-hidden="true"
                        >
                          {initials}
                        </span>
                        <div>
                          <strong>{t.customerName}</strong>
                          <small>
                            {a?.needsReview && t.status === 'OPEN'
                              ? 'Review needed'
                              : '#' + t.id.slice(0, 8).toUpperCase()}
                          </small>
                        </div>
                      </div>
                      <div className="subject">
                        <strong>
                          {t.status === 'CLOSED' ? (
                            <CheckCircle2 aria-label="Closed" />
                          ) : t.escalation ? (
                            <Flag className="hot" aria-label="Escalated" />
                          ) : null}
                          {t.subject}
                        </strong>
                        <small>{snippet(params.has('escalated') ? t.escalation || t.body : t.body)}</small>
                      </div>
                      <span className="category">
                        {a ? (
                          <>
                            <i className={'dot ' + a.aiTag} />
                            {label(a.aiTag)}
                          </>
                        ) : (
                          'Pending'
                        )}
                      </span>
                      <span>
                        {a && (
                          <span className={'level ' + a.aiPriority}>
                            <i />
                            {label(a.aiPriority)}
                          </span>
                        )}
                      </span>
                      <time dateTime={t.createdAt} title={formatDateTime(t.createdAt)}>
                        {formatRelativeTime(t.createdAt)}
                      </time>
                    </Link>
                  </li>
                );
              })}
            </ul>
            {loading && !data && (
              <div className="empty" role="status">
                Loading tickets…
              </div>
            )}
            {!loading && !data?.tickets.length && (
              <div className="empty">
                <Inbox size={30} />
                <b>
                  {params.has('escalated') && !filtered && !search ? 'No open escalations' : 'No matching tickets'}
                </b>
                <button className="soft-button" onClick={() => setParams({})}>
                  View all tickets
                </button>
              </div>
            )}
            {pg && pg.total > 0 && (
              <div className="pager">
                <span aria-live="polite">
                  {(page - 1) * pg.limit + 1}–{Math.min(page * pg.limit, pg.total)} of {pg.total} tickets
                </span>
                <div className="grow" />
                <button
                  className="soft-button"
                  aria-label="Previous page"
                  disabled={page <= 1 || loading}
                  onClick={() => updateFilters({ page: String(page - 1) })}
                >
                  <ChevronLeft />
                </button>
                {page} / {pg.pages}
                <button
                  className="soft-button"
                  aria-label="Next page"
                  disabled={page >= pg.pages || loading}
                  onClick={() => updateFilters({ page: String(page + 1) })}
                >
                  <ChevronRight />
                </button>
              </div>
            )}
          </>
        )}
      </section>
    </>
  );
}
