import React, { useState } from 'react';
import { Download } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="inline-flex items-center gap-1.5 rounded-md border border-cyan-500/40 bg-[#101930] px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/15 hover:border-cyan-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
      >
        <Download className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
        Install Offline App
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-1.5 rounded-md border border-cyan-500/40 bg-[#101930] px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/15 hover:border-cyan-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
        >
          <Download className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
          Install Offline
        </button>

        {showIOSGuide && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          >
            <div className="w-full max-w-sm rounded-lg border border-cyan-500/30 bg-[#0F182E] p-6 shadow-2xl">
              <h3 id="ios-install-title" className="text-base font-semibold text-white">
                Save Avidan Support Weather Offline
              </h3>
              <p className="mt-2 text-sm text-slate-300 leading-relaxed">
                1. Tap the <strong className="text-cyan-300">Share</strong> icon in Safari.
                <br />
                2. Select <strong className="text-cyan-300">Add to Home Screen</strong> for remote offline access.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 w-full rounded-md bg-cyan-400 py-2 text-sm font-semibold text-[#060A14] hover:bg-cyan-300 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
