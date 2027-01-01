"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Download, Share, Smartphone, X } from "lucide-react";
import { PRODUCT } from "@/lib/company";

const DISMISS_KEY = "nepatronix-pwa-install-dismissed";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

declare global {
  interface Window {
    __deferredInstallPrompt?: BeforeInstallPromptEvent | null;
  }
}

type PwaValue = {
  standalone: boolean;
  canInstall: boolean;
  ios: boolean;
  install: () => Promise<void>;
};

const PwaContext = createContext<PwaValue>({
  standalone: true,
  canInstall: false,
  ios: false,
  install: async () => {},
});

export function usePwa() {
  return useContext(PwaContext);
}

function isStandalone() {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: fullscreen)").matches ||
    ("standalone" in window.navigator && Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone))
  );
}

function isIosDevice() {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function isAndroidDevice() {
  if (typeof navigator === "undefined") return false;
  return /Android/i.test(navigator.userAgent);
}

function isPhoneSized() {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(max-width: 768px)").matches || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
}

export function InstallAppHint({ compact }: { compact?: boolean }) {
  const { standalone, canInstall, ios, install } = usePwa();
  if (standalone) return null;

  return (
    <div className={compact ? "rounded-lg border border-brand-200 bg-brand-50 p-3" : "rounded-xl border border-brand-200 bg-white p-4"}>
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-lg bg-brand-900 text-white font-bold text-sm flex items-center justify-center shrink-0">
          {PRODUCT.monogram}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-brand-900">Use like an app on this device</p>
          {ios ? (
            <p className="text-xs text-brand-600 mt-1 leading-relaxed">
              Tap <Share className="inline w-3.5 h-3.5 mb-0.5" strokeWidth={2} /> Share in Safari, then <strong>Add to Home Screen</strong>.
            </p>
          ) : (
            <p className="text-xs text-brand-600 mt-1 leading-relaxed">
              Install an icon on your home screen or desktop so you don&apos;t have to type the website each time.
            </p>
          )}
          <button
            type="button"
            onClick={install}
            className="btn-primary mt-3 inline-flex items-center gap-2 text-sm py-2 px-3.5"
          >
            <Download className="w-4 h-4" strokeWidth={1.75} />
            {canInstall ? "Install App" : "Download App"}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function PwaProvider({ children }: { children: ReactNode }) {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [standalone, setStandalone] = useState(true);
  const [ios, setIos] = useState(false);
  const [android, setAndroid] = useState(false);
  const [phone, setPhone] = useState(false);
  const [dismissed, setDismissed] = useState(true);
  const [showGuide, setShowGuide] = useState(false);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(() => {});
    }

    setStandalone(isStandalone());
    setIos(isIosDevice());
    setAndroid(isAndroidDevice());
    setPhone(isPhoneSized());
    setDismissed(window.localStorage.getItem(DISMISS_KEY) === "1");

    if (window.__deferredInstallPrompt) {
      setDeferred(window.__deferredInstallPrompt);
    }

    const onPrompt = (event: Event) => {
      event.preventDefault();
      const promptEvent = event as BeforeInstallPromptEvent;
      window.__deferredInstallPrompt = promptEvent;
      setDeferred(promptEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    const onInstalled = () => {
      window.__deferredInstallPrompt = null;
      setDeferred(null);
      setStandalone(true);
      setShowGuide(false);
    };
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const dismiss = useCallback(() => {
    window.localStorage.setItem(DISMISS_KEY, "1");
    setDismissed(true);
  }, []);

  const install = useCallback(async () => {
    const promptEvent = deferred || window.__deferredInstallPrompt;
    if (promptEvent) {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice.outcome === "accepted") {
        window.__deferredInstallPrompt = null;
        setDeferred(null);
        setStandalone(true);
      }
      return;
    }
    setShowGuide(true);
  }, [deferred]);

  const value = useMemo<PwaValue>(
    () => ({ standalone, canInstall: Boolean(deferred), ios, install }),
    [standalone, deferred, ios, install]
  );

  const showBanner = !standalone && !dismissed && (Boolean(deferred) || ios || phone);

  return (
    <PwaContext.Provider value={value}>
      {children}
      {showBanner && (
        <div className="fixed bottom-0 inset-x-0 z-50 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pointer-events-none">
          <div className="pointer-events-auto mx-auto max-w-md rounded-xl bg-brand-900 text-white shadow-card-hover px-4 py-3 flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-white text-brand-900 flex items-center justify-center shrink-0 mt-0.5">
              <Smartphone className="w-5 h-5" strokeWidth={1.75} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">Download {PRODUCT.shortName} App</p>
              {ios ? (
                <p className="text-xs text-gray-300 mt-1 leading-relaxed">
                  Tap <Share className="inline w-3.5 h-3.5 mb-0.5" strokeWidth={2} /> Share, then <strong>Add to Home Screen</strong>.
                </p>
              ) : (
                <p className="text-xs text-gray-300 mt-1 leading-relaxed">
                  Add to your home screen for one-tap access.
                </p>
              )}
              <button
                type="button"
                onClick={install}
                className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-white text-brand-900 text-sm font-semibold px-3 py-1.5"
              >
                <Download className="w-4 h-4" strokeWidth={1.75} />
                {deferred ? "Install App" : "Download App"}
              </button>
            </div>
            <button type="button" onClick={dismiss} className="p-1 text-gray-400 hover:text-white shrink-0" aria-label="Dismiss">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {showGuide && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white border border-brand-200 shadow-xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-brand-900 text-white font-bold text-sm flex items-center justify-center shrink-0">
                  {PRODUCT.monogram}
                </div>
                <div>
                  <h3 className="text-base font-semibold text-brand-900">Install {PRODUCT.shortName}</h3>
                  <p className="text-xs text-brand-500">Add to your home screen</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-1 text-gray-400 hover:text-gray-700"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {ios ? (
              <ol className="text-sm text-brand-700 space-y-2 list-decimal list-inside leading-relaxed">
                <li>Make sure this page is open in <strong>Safari</strong> (if opened inside WhatsApp, tap the Safari icon at the bottom right first).</li>
                <li>Tap the <Share className="inline w-4 h-4 mb-0.5" strokeWidth={2} /> <strong>Share</strong> button at the bottom of Safari.</li>
                <li>Scroll down and tap <strong>Add to Home Screen</strong>, then tap <strong>Add</strong>.</li>
              </ol>
            ) : android ? (
              <ol className="text-sm text-brand-700 space-y-2 list-decimal list-inside leading-relaxed">
                <li>Make sure this page is open in <strong>Chrome</strong> (not inside WhatsApp).</li>
                <li>Tap the <strong>⋮</strong> menu in the top-right corner of Chrome.</li>
                <li>Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li>
              </ol>
            ) : (
              <ol className="text-sm text-brand-700 space-y-2 list-decimal list-inside leading-relaxed">
                <li>Open this link in <strong>Chrome</strong> or <strong>Edge</strong> over <strong>HTTPS</strong>.</li>
                <li>Click the <strong>Install</strong> icon on the right side of the address bar (or open the browser menu → <strong>Install {PRODUCT.shortName}</strong>).</li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="btn-primary w-full py-2 text-sm"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </PwaContext.Provider>
  );
}
