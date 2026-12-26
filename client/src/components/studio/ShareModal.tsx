import React, { useState } from 'react';
import { Check, Copy, ExternalLink, Link2Off, Share2, X } from 'lucide-react';
import { projectsApi } from '../../api/client.ts';
import { useStudioStore } from '../../store/studioStore.ts';

interface ShareModalProps {
  onEnsureSaved: () => Promise<void>;
  onClose: () => void;
}

export const ShareModal: React.FC<ShareModalProps> = ({
  onEnsureSaved,
  onClose,
}) => {
  const { project, setShareId } = useStudioStore();
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!project) return null;

  const shareUrl = project.shareId
    ? `${window.location.origin}/view/${project.shareId}`
    : null;

  const handleGenerate = async () => {
    setBusy(true);
    setError(null);
    try {
      await onEnsureSaved();
      const { shareId } = await projectsApi.share(project.id);
      setShareId(shareId);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not create share link.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async () => {
    setBusy(true);
    setError(null);
    try {
      await projectsApi.revokeShare(project.id);
      setShareId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to revoke link.');
    } finally {
      setBusy(false);
    }
  };

  const handleCopy = async () => {
    if (!shareUrl) return;
    await navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2">
            <Share2 className="h-4 w-4 text-blue-600" />
            <h2 className="text-base font-bold text-slate-900">
              Share Client Preview
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-6 text-xs">
          <p className="leading-relaxed text-slate-600">
            Anyone with this link can inspect the 2D floor plan, 3D Walkthrough,
            sunlight path, and export blueprints in read-only mode without
            signing in.
          </p>

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-700">
              {error}
            </div>
          )}

          {shareUrl ? (
            <div className="space-y-3">
              <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2">
                <input
                  readOnly
                  value={shareUrl}
                  className="font-mono-tabular flex-1 bg-transparent text-xs text-slate-800 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleCopy}
                  className="flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1.5 font-semibold text-white hover:bg-slate-800"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>

              <div className="flex items-center justify-between">
                <a
                  href={shareUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-1 font-semibold text-blue-600 hover:underline"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>Open Client View</span>
                </a>

                <button
                  type="button"
                  disabled={busy}
                  onClick={handleRevoke}
                  className="flex items-center gap-1 font-semibold text-red-600 hover:underline disabled:opacity-50"
                >
                  <Link2Off className="h-3.5 w-3.5" />
                  <span>Revoke link</span>
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={handleGenerate}
              className="w-full rounded-lg bg-blue-600 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {busy ? 'Generating link...' : 'Create Public Read-Only Link'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
