import React, { useEffect, useState } from 'react';
import { X, Users, Inbox, Megaphone, RefreshCw, CheckCircle2, CircleDot } from 'lucide-react';
import type { BetaUserDoc, FeedbackReportDoc } from '../types';
import {
  fetchHostBetaUsers,
  fetchHostFeedbackReports,
  toggleFeedbackStatus,
  publishBroadcastBanner,
  fetchBannerOnce,
} from '../firebase';

interface HostDashboardProps {
  open: boolean;
  onClose: () => void;
}

type HostTab = 'testers' | 'inbox' | 'broadcast';
type InboxFilter = 'all' | 'bug' | 'suggestion' | 'open' | 'fixed';

function formatTimestamp(ts: any): string {
  if (!ts) return 'Just now';
  try {
    const date = typeof ts.toDate === 'function' ? ts.toDate() : new Date(ts);
    return date.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return 'Recent';
  }
}

export const HostDashboard: React.FC<HostDashboardProps> = ({ open, onClose }) => {
  const [tab, setTab] = useState<HostTab>('testers');
  const [filter, setFilter] = useState<InboxFilter>('all');
  const [testers, setTesters] = useState<BetaUserDoc[]>([]);
  const [reports, setReports] = useState<FeedbackReportDoc[]>([]);
  const [bannerText, setBannerText] = useState('');
  const [bannerActive, setBannerActive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const loadAll = async () => {
    setLoading(true);
    setStatusMsg(null);
    try {
      const [u, r, b] = await Promise.all([
        fetchHostBetaUsers(),
        fetchHostFeedbackReports(),
        fetchBannerOnce(),
      ]);
      setTesters(u);
      setReports(r);
      setBannerText(b?.text || '');
      setBannerActive(Boolean(b?.active));
    } catch (err: any) {
      setStatusMsg(err?.message || 'Failed to load Host Dashboard data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) {
      loadAll();
    }
  }, [open]);

  if (!open) return null;

  const filteredReports = reports.filter((r) => {
    if (filter === 'all') return true;
    if (filter === 'bug' || filter === 'suggestion') return r.type === filter;
    return r.status === filter;
  });

  const handleToggleStatus = async (report: FeedbackReportDoc) => {
    const next = report.status === 'open' ? 'fixed' : 'open';
    await toggleFeedbackStatus(report.id, next);
    setReports((prev) => prev.map((r) => (r.id === report.id ? { ...r, status: next } : r)));
  };

  const handlePublishBanner = async (active: boolean) => {
    setStatusMsg(null);
    try {
      await publishBroadcastBanner(active ? bannerText : '', active);
      setBannerActive(active);
      if (!active) setBannerText('');
      setStatusMsg(active ? 'Broadcast banner is now live.' : 'Broadcast banner cleared.');
    } catch (err: any) {
      setStatusMsg(err?.message || 'Failed to update broadcast banner.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-[85] flex items-center justify-center bg-black/85 backdrop-blur-sm p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Private Host Dashboard"
    >
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-3xl bg-[#0D0D11] border border-[rgba(255,255,255,0.09)] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[rgba(255,255,255,0.07)]">
          <div>
            <p className="text-[11px] uppercase tracking-[0.18em] text-[#C2465C] font-semibold">
              Host Only
            </p>
            <h2 className="zoned-heading text-2xl text-white">Zoned Beta Operations</h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadAll}
              disabled={loading}
              aria-label="Refresh Host Dashboard"
              className="p-2 rounded-xl bg-[#17171D] border border-[rgba(255,255,255,0.08)] text-zinc-300 hover:text-white"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Host Dashboard"
              className="p-2 rounded-xl bg-[#17171D] border border-[rgba(255,255,255,0.08)] text-zinc-300 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 3 Tabs */}
        <div className="flex items-center gap-1.5 px-5 pt-3 border-b border-[rgba(255,255,255,0.07)]">
          <button
            type="button"
            onClick={() => setTab('testers')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border-b-2 ${
              tab === 'testers'
                ? 'border-[#C2465C] text-white'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Active Testers ({testers.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('inbox')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border-b-2 ${
              tab === 'inbox'
                ? 'border-[#C2465C] text-white'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Inbox className="w-3.5 h-3.5" />
            <span>Bugs & Suggestions ({reports.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('broadcast')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border-b-2 ${
              tab === 'broadcast'
                ? 'border-[#C2465C] text-white'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Megaphone className="w-3.5 h-3.5" />
            <span>Broadcast Banner</span>
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {statusMsg && (
            <div className="p-3 rounded-xl bg-[#18181E] border border-white/10 text-xs text-zinc-200">
              {statusMsg}
            </div>
          )}

          {tab === 'testers' && (
            <div className="space-y-2.5">
              {testers.length > 0 ? (
                testers.map((t) => (
                  <div
                    key={t.uid}
                    className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-[#131318] border border-[rgba(255,255,255,0.07)]"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {t.photoURL ? (
                        <img
                          src={t.photoURL}
                          alt={t.name}
                          referrerPolicy="no-referrer"
                          className="w-9 h-9 rounded-full object-cover"
                        />
                      ) : (
                        <div className="w-9 h-9 rounded-full bg-[#22222B] flex items-center justify-center text-xs text-white font-semibold">
                          {(t.name || 'T')[0]}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-white truncate">{t.name}</p>
                        <p className="text-xs text-zinc-400 truncate">{t.email}</p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-xs text-zinc-200">
                        {t.device_os} • {t.app_version}
                      </p>
                      <p className="text-[11px] text-zinc-500">{formatTimestamp(t.last_seen)}</p>
                    </div>
                  </div>
                ))
              ) : (
                <p className="text-xs text-zinc-400">No beta tester check-ins recorded yet.</p>
              )}
            </div>
          )}

          {tab === 'inbox' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ['all', 'All'],
                    ['bug', 'Bugs'],
                    ['suggestion', 'Suggestions'],
                    ['open', 'Open'],
                    ['fixed', 'Fixed'],
                  ] as [InboxFilter, string][]
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setFilter(id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-medium border ${
                      filter === id
                        ? 'bg-[#7B1E30] border-[#C2465C]/60 text-white'
                        : 'bg-[#15151A] border-[rgba(255,255,255,0.07)] text-zinc-400'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="space-y-3">
                {filteredReports.length > 0 ? (
                  filteredReports.map((rep) => (
                    <div
                      key={rep.id}
                      className="p-4 rounded-2xl bg-[#131318] border border-[rgba(255,255,255,0.07)] space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs">
                          <span
                            className={`px-2 py-0.5 rounded-md font-semibold uppercase text-[10px] ${
                              rep.type === 'bug'
                                ? 'bg-[#7B1E30]/40 text-[#F1B4C1]'
                                : 'bg-[#6E354B]/40 text-[#EBD0DB]'
                            }`}
                          >
                            {rep.type}
                          </span>
                          <span className="text-white font-medium">{rep.name}</span>
                          <span className="text-zinc-500">({rep.email})</span>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleToggleStatus(rep)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-medium border ${
                            rep.status === 'fixed'
                              ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-300'
                              : 'bg-[#1D1D24] border-[rgba(255,255,255,0.1)] text-zinc-200 hover:text-white'
                          }`}
                        >
                          {rep.status === 'fixed' ? (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Fixed (Reopen)</span>
                            </>
                          ) : (
                            <>
                              <CircleDot className="w-3.5 h-3.5 text-[#C2465C]" />
                              <span>Mark Fixed</span>
                            </>
                          )}
                        </button>
                      </div>

                      <p className="text-sm text-zinc-200 leading-relaxed">{rep.message}</p>

                      <div className="text-[11px] text-zinc-500 flex flex-wrap gap-3">
                        <span>Mode: {rep.active_mode}</span>
                        <span>Tab: {rep.active_tab}</span>
                        <span>OS: {rep.device_os}</span>
                        <span>{formatTimestamp(rep.createdAt)}</span>
                      </div>

                      {rep.bug_logs?.length > 0 && (
                        <details className="text-[11px] text-zinc-400">
                          <summary className="cursor-pointer hover:text-zinc-200">
                            Attached Debug Logs ({rep.bug_logs.length})
                          </summary>
                          <pre className="mt-2 p-2.5 rounded-xl bg-black/50 overflow-x-auto text-[10px] text-zinc-300 whitespace-pre-wrap">
                            {rep.bug_logs.join('\n')}
                          </pre>
                        </details>
                      )}
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-zinc-400">No reports match this filter.</p>
                )}
              </div>
            </div>
          )}

          {tab === 'broadcast' && (
            <div className="space-y-4 max-w-xl">
              <p className="text-xs text-zinc-400 leading-relaxed">
                Publish a subtle dismissible update banner across all Zoned Beta clients via Firestore (<code className="text-zinc-300">app_meta/banner</code>).
              </p>
              <textarea
                rows={3}
                maxLength={240}
                value={bannerText}
                onChange={(e) => setBannerText(e.target.value)}
                placeholder="Example: Zoned Beta 2.4 is live — try Dual Subtitles and Soundtrack Bridge in Video Mode."
                className="w-full p-3.5 rounded-2xl bg-[#15151A] border border-[rgba(255,255,255,0.08)] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#C2465C]"
              />
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => handlePublishBanner(true)}
                  disabled={!bannerText.trim()}
                  className="px-4 py-2 rounded-xl bg-[#7B1E30] hover:bg-[#93263B] text-xs font-medium text-white disabled:opacity-50"
                >
                  Publish Live Banner
                </button>
                {bannerActive && (
                  <button
                    type="button"
                    onClick={() => handlePublishBanner(false)}
                    className="px-4 py-2 rounded-xl bg-[#1C1C24] text-xs text-zinc-300 hover:text-white"
                  >
                    Clear Banner
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
