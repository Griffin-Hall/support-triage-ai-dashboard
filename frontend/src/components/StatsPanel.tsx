import { CircleCheck, Flame, Inbox, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { Stats } from '../types';

export default function StatsPanel({ stats }: { stats: Stats | null }) {
  const all = stats?.overview.totalTickets || 1;
  const cards = [
    {
      label: 'Open tickets',
      count: stats?.overview.openTickets,
      icon: Inbox,
      color: '#525ee7',
      to: '/?status=OPEN',
    },
    {
      label: 'High & urgent',
      count: stats?.queues.URGENT,
      icon: Flame,
      color: '#e65539',
      to: '/?queue=URGENT&status=OPEN',
    },
    {
      label: 'Drafts created',
      count: stats?.kpis.aiDraftsCreated.total,
      icon: Sparkles,
      color: '#9253db',
      to: '/stats',
    },
    {
      label: 'Closed',
      count: stats?.overview.closedTickets,
      icon: CircleCheck,
      color: '#079870',
      to: '/?queue=CLOSED&status=CLOSED',
    },
  ];
  return (
    <section className="metrics" aria-label="Workspace totals">
      {cards.map(({ label, count, icon: Icon, color, to }) => (
        <Link key={label} className="panel metric" to={to} title={label + ' as a share of all tickets'}>
          <div>
            {label}
            <b>{count ?? '–'}</b>
          </div>
          <span className="metric-ring" style={{ color }} aria-hidden="true">
            <svg viewBox="0 0 44 44">
              <circle cx="22" cy="22" r="19" opacity=".14" />
              <circle
                cx="22"
                cy="22"
                r="19"
                pathLength="100"
                strokeDasharray={((count || 0) * 100) / all + ' 100'}
              />
            </svg>
            <Icon size={19} />
          </span>
        </Link>
      ))}
    </section>
  );
}
