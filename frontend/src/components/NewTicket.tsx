import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Sparkles, X } from 'lucide-react';
import type { Ticket } from '../types';
import { ticketsApi } from '../api/client';

export default function NewTicket({
  close,
  initial,
  orderNumber,
}: {
  close: () => void;
  orderNumber?: number;
  initial?: Pick<Ticket, 'customerName' | 'customerEmail' | 'subject' | 'body'>;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="new-ticket panel"
      aria-labelledby="intake"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          const field = (key: string) => String(data.get(key)).trim();
          setBusy(true);
          try {
            const ticket = await ticketsApi.create({
              subject: field('subject'),
              customerName: field('name'),
              customerEmail: field('email'),
              body: field('body'),
            });
            window.dispatchEvent(new Event('tickets-updated'));
            navigate('/tickets/' + ticket.id, {
              state: orderNumber ? { from: '/orders?order=' + orderNumber } : undefined,
            });
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Could not create ticket');
            setBusy(false);
          }
        }}
      >
        <div className="row">
          <h2 id="intake">New ticket</h2>
          <button aria-label="Cancel" className="plain" type="button" onClick={close} disabled={busy}>
            <X />
          </button>
        </div>
        <label>
          Customer name
          <input name="name" defaultValue={initial?.customerName} required maxLength={100} />
        </label>
        <label>
          Email address
          <input name="email" defaultValue={initial?.customerEmail} type="email" required maxLength={254} />
        </label>
        <label>
          Subject
          <input name="subject" defaultValue={initial?.subject} required maxLength={180} />
        </label>
        <label>
          Customer message
          <textarea name="body" defaultValue={initial?.body} rows={5} required maxLength={10000} />
        </label>
        <p>Local rules suggest a category, priority and reply. Review the draft before closing the ticket.</p>
        {error && <p role="alert">{error}</p>}
        <button className="primary" disabled={busy}>
          <Sparkles />
          {busy ? 'Classifying…' : 'Create & triage'}
        </button>
      </form>
    </dialog>
  );
}
