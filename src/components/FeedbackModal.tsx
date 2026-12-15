import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import { X, Bug, Lightbulb, Send, CheckCircle2 } from 'lucide-react';
import type { AppMode, BugLogEntry } from '../types';
import { submitFeedbackReport, detectDeviceOS, APP_VERSION } from '../firebase';
import { GoogleGIcon } from './Icons';

interface FeedbackModalProps {
  open: boolean;
  user: User | null;
  activeMode: AppMode;
  activeTab: string;
  bugLogs: BugLogEntry[];
  onClose: () => void;
  onGoogleSignIn: () => Promise<void>;
}

export const FeedbackModal: React.FC<FeedbackModalProps> = ({
  open,
  user,
  activeMode,
  activeTab,
  bugLogs,
  onClose,
  onGoogleSignIn,
}) => {
  const [type, setType] = useState<'bug' | 'suggestion'>('bug');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  if (!open) return null;

  const isVideo = activeMode === 'video';
  const accentBg = isVideo ? 'bg-[#6E354B]' : 'bg-[#7B1E30]';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (message.trim().length < 3) {
      setError('Please describe your bug or suggestion (at least 3 characters).');
      return;
    }
    setSubmitting(true);
    try {
      await submitFeedbackReport({
        type,
        message,
        activeMode,
        activeTab,
        bugLogs: bugLogs.slice(-15).map((l) => `[${l.time}] ${l.level.toUpperCase()}: ${l.message}`),
      });
      setSent(true);
      setMessage('');
    } catch (err: any) {
      setError(err?.message || 'Could not send feedback right now.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[85] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Send Beta Feedback"
    >
      <div className="w-full max-w-md rounded-3xl bg-[#101014] border border-[rgba(255,255,255,0.09)] p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[11px] uppercase tracking-[0.16em] text-zinc-400">Zoned Beta</p>
            <h2 className="zoned-heading text-2xl text-white">Send Feedback</h2>
          </div>
          <button
            type="button"
            onClick={() => {
              setSent(false);
              setError(null);
              onClose();
            }}
            aria-label="Close feedback modal"
            className="w-8 h-8 rounded-full bg-[#1A1A20] flex items-center justify-center text-zinc-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {sent ? (
          <div className="py-6 text-center space-y-3">
            <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto" />
            <p className="text-base font-semibold text-white">Feedback Sent</p>
            <p className="text-xs text-zinc-400">
              Thanks for testing Zoned. Your report and diagnostics have been logged for the host.
            </p>
            <button
              type="button"
              onClick={() => {
                setSent(false);
                onClose();
              }}
              className={`px-5 py-2 rounded-xl ${accentBg} text-xs font-medium text-white`}
            >
              Done
            </button>
          </div>
        ) : !user ? (
          <div className="py-4 space-y-4">
            <p className="text-xs text-zinc-300 leading-relaxed">
              Sign in with your Google account so your bug reports and feature suggestions are tied to your beta tester profile.
            </p>
            <button
              type="button"
              onClick={onGoogleSignIn}
              className="w-full py-2.5 rounded-xl bg-white text-zinc-900 text-xs font-semibold inline-flex items-center justify-center gap-2 hover:bg-zinc-200"
            >
              <GoogleGIcon size={16} />
              <span>Sign in with Google</span>
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setType('bug')}
                aria-pressed={type === 'bug'}
                className={`flex items-center justify-center gap-1.5 py-2.5 rounded-xl border text-xs font-medium ${
                  type === 'bug'
                    ? `${accentBg} border-white/25 text-white`
                    : 'bg-[#17171D] border-[rgba(255,255,255,0.08)] text-zinc-400'
                }`}
              >
                <Bug className="w-3.5 h-3.5" />
                <span>Bug Report</span>
              </button>
              <button
                type="button"
                onClick={() => setType('suggestion')}
                aria-pressed={type === 'suggestion'}
                className={`flex items-center justify-center gap-1.5 py-2.5 rounded-xl border text-xs font-medium ${
                  type === 'suggestion'
                    ? `${accentBg} border-white/25 text-white`
                    : 'bg-[#17171D] border-[rgba(255,255,255,0.08)] text-zinc-400'
                }`}
              >
                <Lightbulb className="w-3.5 h-3.5" />
                <span>Suggestion</span>
              </button>
            </div>

            <label className="block space-y-1.5">
              <span className="text-xs text-zinc-300">
                {type === 'bug' ? 'What happened?' : 'What should we improve?'}
              </span>
              <textarea
                rows={4}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder={
                  type === 'bug'
                    ? 'Describe the issue and what you tapped right before it happened...'
                    : 'Share a feature idea or UX tweak...'
                }
                className="w-full p-3 rounded-2xl bg-[#16161B] border border-[rgba(255,255,255,0.08)] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/25 resize-none"
              />
            </label>

            <div className="p-3 rounded-xl bg-[#15151A] border border-[rgba(255,255,255,0.06)] text-[11px] text-zinc-400 space-y-0.5">
              <p className="text-zinc-300 font-medium">Auto-attached diagnostics (no private media titles):</p>
              <p>
                Mode: {activeMode} • Tab: {activeTab} • OS: {detectDeviceOS()} • {APP_VERSION} • {bugLogs.length} logs
              </p>
            </div>

            {error && <p className="text-xs text-rose-400">{error}</p>}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-[#191920] text-xs text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl ${accentBg} text-xs font-medium text-white disabled:opacity-60`}
              >
                <Send className="w-3.5 h-3.5" />
                <span>{submitting ? 'Sending...' : 'Submit Feedback'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
