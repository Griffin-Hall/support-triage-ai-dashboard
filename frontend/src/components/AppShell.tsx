import { useEffect, useRef, useState, useCallback } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import {
  Package,
  Workflow,
  PanelsTopLeft,
  BarChart3,
  ChevronDown,
  ChevronRight,
  Inbox,
  Flag,
  CircleCheck,
  Menu,
  Layers,
  Moon,
  Sun,
  Sparkles,
  Settings2,
  X,
  RefreshCw,
  Flame,
} from 'lucide-react';
import AISettingsModal from './AISettingsModal';
import { useAISettings } from '../context/AISettingsContext';
import { useTheme } from '../context/ThemeContext';
import { statsApi } from '../api/client';
import { Tag, type Stats } from '../types';

export default function AppShell() {
  const location = useLocation();
  const { theme, toggleTheme } = useTheme();
  const { settings } = useAISettings();
  const [stats, setStats] = useState<Stats | null>(null);
  const [offline, setOffline] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [revision, setRevision] = useState(0);
  const request = useRef(0);
  const menu = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const params = new URLSearchParams(location.search);
  const queue = params.get('queue');
  const escalated = params.has('escalated');
  const inbox = location.pathname === '/';
  const active = settings?.providers.find((p) => p.provider === settings.activeProvider && p.configured);
  const openSettingsModal = useCallback(() => {
    menu.current?.close();
    trigger.current = document.activeElement as HTMLElement;
    setSettingsOpen(true);
  }, []);
  const loadQueueCounts = useCallback(async () => {
    const version = ++request.current;
    try {
      const next = await statsApi.getAll();
      if (version === request.current) {
        setStats(next);
        setOffline(false);
      }
    } catch {
      if (version === request.current) setOffline(true);
    }
  }, []);
  useEffect(() => {
    void loadQueueCounts();
    const timer = setInterval(loadQueueCounts, 30000);
    window.addEventListener('open-ai-settings', openSettingsModal);
    window.addEventListener('tickets-updated', loadQueueCounts);
    return () => {
      clearInterval(timer);
      window.removeEventListener('open-ai-settings', openSettingsModal);
      window.removeEventListener('tickets-updated', loadQueueCounts);
    };
  }, [loadQueueCounts, openSettingsModal]);
  useEffect(() => {
    menu.current?.close();
    window.scrollTo(0, 0);
    if (queue === 'CLOSED') setExpanded(true);
  }, [location, queue]);
  const navLinkClasses = (active: boolean) => 'navlink' + (active ? ' selected' : '');
  const links = (
    <>
      <Link className="wordmark" to="/">
        <span>
          <Layers size={22} strokeWidth={2.4} />
        </span>
        Triage<em>AI</em>
      </Link>
      <nav aria-label="Support">
        <small>Workspace</small>
        <Link className={navLinkClasses(inbox && !queue && !escalated)} to="/">
          <Inbox />
          Inbox<b>{stats?.overview.totalTickets}</b>
        </Link>
        <Link className={navLinkClasses(inbox && escalated)} to="/?escalated=true&status=OPEN">
          <Flag />
          Escalations<b>{stats?.overview.escalated}</b>
        </Link>
        <Link className={navLinkClasses(location.pathname === '/stats')} to="/stats">
          <BarChart3 />
          Analytics
        </Link>
        <Link className={navLinkClasses(location.pathname === '/orders')} to="/orders">
          <Package />
          Orders
        </Link>
        <Link className="navlink" to="/showcase">
          <PanelsTopLeft />
          Showcase
        </Link>
        <a href="/studio/" className="navlink"><Workflow />Automation lab</a>
        <small>Queues</small>
        <Link className={navLinkClasses(inbox && queue === 'URGENT')} to="/?queue=URGENT&status=OPEN">
          <Flame className="hot" />
          Urgent<b>{stats?.queues.URGENT}</b>
        </Link>
        {Object.values(Tag).map((t) => (
          <Link className={navLinkClasses(inbox && queue === t)} key={t} to={'/?queue=' + t + '&status=OPEN'}>
            <i className={'dot ' + t} />
            {t === 'MISC' ? 'Other' : t[0] + t.slice(1).toLowerCase()}
            <b>{stats?.queues[t]}</b>
          </Link>
        ))}
        <div className="split">
          <Link className={navLinkClasses(inbox && queue === 'CLOSED')} to="/?queue=CLOSED&status=CLOSED">
            <CircleCheck />
            Closed<b>{stats?.queues.CLOSED}</b>
          </Link>
          <button aria-expanded={expanded} aria-label="Closed categories" onClick={() => setExpanded(!expanded)}>
            {expanded ? <ChevronDown /> : <ChevronRight />}
          </button>
        </div>
        {expanded &&
          Object.values(Tag).map((t) => (
            <Link className="subnav" key={t} to={'/?queue=CLOSED&status=CLOSED&tag=' + t}>
              {t[0] + t.slice(1).toLowerCase()}
              <b>{stats?.closedByTag[t]}</b>
            </Link>
          ))}
      </nav>
      <button className="engine" onClick={openSettingsModal}>
        <Sparkles />
        <span>
          Triage engine<small>{active?.provider === 'OPENAI' ? 'OpenAI enabled' : 'Local rules'}</small>
        </span>
        <Settings2 size={16} />
      </button>
    </>
  );
  return (
    <div className="workspace">
      <a href="#main-content" className="skip">
        Skip to content
      </a>
      <aside className="sidebar">{links}</aside>
      <dialog ref={menu} className="drawer" aria-label="Navigation">
        <button className="close-menu" aria-label="Close menu" onClick={() => menu.current?.close()}>
          <X />
        </button>
        {links}
      </dialog>
      <div className="work">
        <header className="topbar">
          <button className="menu plain" aria-label="Open menu" onClick={() => menu.current?.showModal()}>
            <Menu />
          </button>
          <Link to="/">Support</Link>
          <ChevronRight size={15} />
          <strong>
            {location.pathname.startsWith('/tickets/')
              ? 'Ticket review'
              : location.pathname === '/stats'
                ? 'Analytics'
                : location.pathname === '/orders'
                  ? 'Orders'
                  : escalated
                    ? 'Escalations'
                    : 'Inbox'}
          </strong>
          <div className="grow" />
          <span className="source">
            {offline
              ? 'Sync failed'
              : stats?.dailyTicketsMeta.mode === 'simulated'
                ? 'Sample workspace'
                : 'Support workspace'}
          </span>
          {inbox && (
            <button
              className="plain"
              aria-label="Refresh data"
              title="Refresh data"
              onClick={() => {
                void loadQueueCounts();
                setRevision((n) => n + 1);
              }}
            >
              <RefreshCw />
            </button>
          )}
          <button
            className="plain"
            aria-label={'Switch to ' + (theme === 'light' ? 'dark' : 'light') + ' mode'}
            onClick={toggleTheme}
          >
            {theme === 'light' ? <Moon /> : <Sun />}
          </button>
        </header>
        <main id="main-content" tabIndex={-1}>
          {offline && (
            <div className="notice" role="alert">
              Couldn’t refresh totals. Check the API and retry.{' '}
              <button onClick={() => void loadQueueCounts()}>Retry</button>
            </div>
          )}
          <Outlet
            key={location.pathname === '/stats' ? revision : location.pathname}
            context={{ stats, revision }}
          />
        </main>
      </div>
      <AISettingsModal
        open={settingsOpen}
        onClose={() => {
          setSettingsOpen(false);
          requestAnimationFrame(() => trigger.current?.focus());
        }}
      />
    </div>
  );
}
