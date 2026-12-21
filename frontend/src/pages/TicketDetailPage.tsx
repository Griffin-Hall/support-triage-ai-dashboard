import { ArrowLeft, Check, Flag, RefreshCw, Sparkles, Mail, ChevronRight } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ticketsApi } from '../api/client';

import { useAISettings } from '../context/AISettingsContext';
import { Priority, Status, Tag, type PriorityType, type TagType, type Ticket } from '../types';
import { formatRelativeTime } from '../utils/ticketPresentation';

function formatDate(dateStr: string): string {
  const date = new Date(dateStr);
  return date.toLocaleString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function prettifyProvider(value: string | null | undefined): string {
  if (!value) {
    return 'Unknown';
  }

  if (value === 'MANUAL') {
    return 'Manual Agent';
  }

  return value
    .toLowerCase()
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function normalizeTag(value: string | null | undefined): TagType {
  if (!value) {
    return Tag.MISC;
  }

  const normalized = value.toUpperCase();

  if (normalized === 'GENERAL' || normalized === 'ACCOUNT' || normalized === 'URGENT') {
    return Tag.MISC;
  }

  return [Tag.BILLING, Tag.TECHNICAL, Tag.SALES, Tag.MISC].includes(normalized as TagType)
    ? (normalized as TagType)
    : Tag.MISC;
}

function normalizePriority(value: string | null | undefined): PriorityType {
  if (!value) {
    return Priority.MEDIUM;
  }

  const normalized = value.toUpperCase();
  if (normalized === 'CRITICAL') {
    return Priority.URGENT;
  }

  return [Priority.LOW, Priority.MEDIUM, Priority.HIGH, Priority.URGENT].includes(normalized as PriorityType)
    ? (normalized as PriorityType)
    : Priority.MEDIUM;
}

function emitTicketsUpdated() {
  window.dispatchEvent(new Event('tickets-updated'));
}

export default function TicketDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { settings } = useAISettings();

  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [finalReply, setFinalReply] = useState('');
  const [reason, setReason] = useState('');
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState('');
  const from = useLocation().state?.from || '/';
  const [changed, setChanged] = useState(false);
  const sameDraft =
    !!ticket?.aiAnalysis?.aiSuggestedReply && ticket.aiAnalysis.aiSuggestedReply.trim() === finalReply.trim();
  const [selectedTag, setSelectedTag] = useState<TagType>(Tag.MISC);
  const [selectedPriority, setSelectedPriority] = useState<PriorityType>(Priority.MEDIUM);

  const activeProviderInfo = settings?.activeProvider
    ? settings.providers.find((provider) => provider.provider === settings.activeProvider)
    : null;
  const aiConfigured = settings?.activeProvider === 'OPENAI' && activeProviderInfo?.configured;

  useEffect(() => {
    if (id) {
      void loadTicket(id);
    }
  }, [id]);

  const loadTicket = async (ticketId: string) => {
    try {
      setLoading(true);
      setError(null);

      const data = await ticketsApi.getById(ticketId);
      setTicket(data);

      if (data.aiAnalysis) {
        setFinalReply(data.aiAnalysis.finalReply || data.aiAnalysis.aiSuggestedReply || '');

        setSelectedTag(normalizeTag(data.aiAnalysis.aiTag));
        setSelectedPriority(normalizePriority(data.aiAnalysis.aiPriority));
      } else {
        setFinalReply('');

        setSelectedTag(Tag.MISC);
        setSelectedPriority(Priority.MEDIUM);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load ticket');
    } finally {
      setLoading(false);
    }
  };

  const handleSend = async () => {
    if (!id || !finalReply.trim()) {
      return;
    }

    try {
      setSubmitting(true);
      setError(null);

      const saved = await ticketsApi.reply(id, {
        finalReply: finalReply.trim(),
        acceptedAiSuggestion: sameDraft,
        aiTag: selectedTag,
        aiPriority: selectedPriority,
      });

      if (ticket) setTicket({ ...ticket, status: Status.CLOSED, aiAnalysis: saved });
      emitTicketsUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save reply');
    } finally {
      setSubmitting(false);
    }
  };

  const openAISettings = () => {
    window.dispatchEvent(new Event('open-ai-settings'));
  };

  if (loading) {
    return (
      <div className="rounded-3xl border border-white/70 bg-white/90 p-8 text-center shadow-sm backdrop-blur">
        <p className="animate-pulse text-sm text-slate-500">Loading ticket workspace...</p>
      </div>
    );
  }

  if (!ticket) {
    return (
      <div className="rounded-3xl border border-rose-200 bg-rose-50 p-8 text-center">
        <p className="text-sm text-rose-700">{error || 'Ticket not found.'}</p>
        <button
          type="button"
          onClick={() => navigate(from)}
          className="mt-4 rounded-xl border border-rose-300 px-4 py-2 text-sm font-semibold text-rose-700 transition hover:bg-rose-100"
        >
          Back to dashboard
        </button>
      </div>
    );
  }

  const isClosed = ticket.status === Status.CLOSED;
  const a = ticket.aiAnalysis;
  const provider = a?.aiProvider;
  const local = ['GEMINI', 'KIMI_CODE_2_5', 'KEYWORD_FALLBACK'].includes(provider || '');
  const source = local
    ? 'Local rules'
    : provider === 'DEMO_SEED'
      ? 'Sample draft'
      : provider === 'OPENAI'
        ? 'OpenAI'
        : prettifyProvider(provider);
  const originalTag = a?.originalTag || a?.aiTag;
  const originalPriority = a?.originalPriority || a?.aiPriority;
  const corrected = originalTag !== selectedTag || originalPriority !== selectedPriority;
  const escalate = async (value: string | null) => {
    if (!id) return;
    setSubmitting(true);
    setError(null);
    try {
      const result = await ticketsApi.escalate(id, value);
      setTicket({ ...ticket, ...result });
      setEditing(false);
      setReason('');
      emitTicketsUpdated();
      setNotice(value ? 'Added to the escalation queue.' : 'Escalation cleared.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update escalation');
    } finally {
      setSubmitting(false);
    }
  };
  const regenerate = async () => {
    if (!id) return;
    setSubmitting(true);
    setError(null);
    try {
      const { analysis } = await ticketsApi.regenerate(id, !aiConfigured);
      setTicket({ ...ticket, aiAnalysis: analysis, queue: analysis.queue });
      if (!changed) {
        setFinalReply(analysis.aiSuggestedReply);
        setSelectedTag(analysis.aiTag);
        setSelectedPriority(analysis.aiPriority);
      }
      setNotice(
        (aiConfigured && analysis.aiProvider !== 'OPENAI'
          ? 'Used local rules because OpenAI was unavailable. '
          : '') +
          (changed ? 'New suggestion ready. Your edits are preserved.' : 'Updated the draft and classification.')
      );
      emitTicketsUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not generate draft');
    } finally {
      setSubmitting(false);
    }
  };
  return (
    <>
      <button className="back" onClick={() => navigate(from)}>
        <ArrowLeft />
        {from.startsWith('/orders') ? 'Back to order' : 'Back to queue'}
      </button>
      <div className="page-title">
        <h1>{ticket.subject}</h1>
        <span className={'level ' + ticket.status}>{isClosed ? 'Closed' : 'Open'}</span>
      </div>
      {error && (
        <div role="alert" className="notice">
          {error}
        </div>
      )}
      {!isClosed && notice && (
        <div role="status" className="notice">
          {notice}
        </div>
      )}
      <div className="detail">
        <div>
          <section className="panel message">
            <div className="person">
              <span className="avatar tone1">
                <Mail size={17} />
              </span>
              <div>
                <strong>{ticket.customerName}</strong>
                <small>{ticket.customerEmail}</small>
              </div>
              <time title={formatDate(ticket.createdAt)}>{formatRelativeTime(ticket.createdAt)}</time>
            </div>
            <p>{ticket.body}</p>
          </section>
          <section className="panel message">
            <div className="row">
              <h2>{isClosed ? 'Saved reply' : 'Reply draft'}</h2>
              {!isClosed && a?.aiSuggestedReply && !sameDraft && (
                <button className="back" disabled={submitting} onClick={() => setFinalReply(a.aiSuggestedReply)}>
                  Use suggestion
                </button>
              )}
            </div>
            {isClosed ? (
              <p>{a?.finalReply}</p>
            ) : (
              <>
                {a?.aiSuggestedReply && !sameDraft && (
                  <details>
                    <summary>Compare with suggestion</summary>
                    <p>{a.aiSuggestedReply}</p>
                  </details>
                )}
                <textarea
                  aria-label="Reply draft"
                  rows={9}
                  maxLength={20000}
                  value={finalReply}
                  disabled={submitting}
                  placeholder="Write a reply…"
                  onChange={(e) => {
                    setChanged(true);
                    setFinalReply(e.target.value);
                  }}
                />
                <div className="row">
                  <small>Saves the response internally. No email is sent.</small>
                  <button className="primary" disabled={submitting || !finalReply.trim()} onClick={handleSend}>
                    <Check />
                    Save & close
                  </button>
                </div>
              </>
            )}
          </section>
        </div>
        <div>
          <section className="panel message">
            <h2>Ticket details</h2>
            <small>
              #{ticket.id.slice(0, 8).toUpperCase()} · {formatDate(ticket.createdAt)}
            </small>
            <label>
              Category
              <select
                disabled={isClosed || submitting}
                value={selectedTag}
                onChange={(e) => {
                  setChanged(true);
                  setSelectedTag(normalizeTag(e.target.value));
                }}
              >
                {Object.values(Tag).map((t) => (
                  <option key={t} value={t}>
                    {t === 'MISC' ? 'Other' : t[0] + t.slice(1).toLowerCase()}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Priority
              <select
                disabled={isClosed || submitting}
                value={selectedPriority}
                onChange={(e) => {
                  setChanged(true);
                  setSelectedPriority(normalizePriority(e.target.value));
                }}
              >
                {Object.values(Priority).map((t) => (
                  <option key={t} value={t}>
                    {t[0] + t.slice(1).toLowerCase()}
                  </option>
                ))}
              </select>
            </label>
            {corrected && a && (
              <p className="hint">
                Original suggestion · {originalTag} / {originalPriority}
              </p>
            )}
            <div className="ai-note">
              <Sparkles size={16} />
              {source}
              {a?.needsReview ? ' · Review required' : ''}
            </div>
            {!isClosed && (
              <>
                <button className="soft-button wide" disabled={submitting} onClick={regenerate}>
                  <RefreshCw />
                  {aiConfigured ? 'Regenerate with OpenAI' : 'Run local triage'}
                </button>
                <button className="back" onClick={openAISettings}>
                  Engine settings
                  <ChevronRight />
                </button>
              </>
            )}
          </section>
          {(!isClosed || ticket.escalation) && (
            <section className="panel message">
              <h2>Escalation</h2>
              {ticket.escalation && <p>{ticket.escalation}</p>}
              {!isClosed &&
                (editing ? (
                  <>
                    <label>
                      Reason for review
                      <textarea
                        value={reason}
                        maxLength={500}
                        rows={3}
                        onChange={(e) => setReason(e.target.value)}
                      />
                    </label>
                    <div className="row">
                      <button onClick={() => setEditing(false)}>Cancel</button>
                      <button
                        className="primary"
                        disabled={!reason.trim() || submitting}
                        onClick={() => escalate(reason.trim())}
                      >
                        Escalate
                      </button>
                    </div>
                  </>
                ) : ticket.escalation ? (
                  <button className="soft-button wide" disabled={submitting} onClick={() => escalate(null)}>
                    Clear escalation
                  </button>
                ) : (
                  <button className="soft-button wide" onClick={() => setEditing(true)}>
                    <Flag />
                    Flag for review
                  </button>
                ))}
            </section>
          )}
        </div>
      </div>
    </>
  );
}
