import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { StoreAnnouncement } from '../types';
import { resolveApiUrl } from '../lib/api';

function isSafeLink(url: string): boolean {
  if (!url) return false;
  if (url.startsWith('/') && !url.startsWith('//')) return true;
  if (url.startsWith('#')) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export const StoreAnnouncementsOverlay: React.FC<{ refreshKey?: number }> = ({ refreshKey }) => {
  const [announcements, setAnnouncements] = useState<StoreAnnouncement[]>([]);
  const [dismissedIds, setDismissedIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let active = true;
    fetch(resolveApiUrl('/api/store-modules/public'))
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setAnnouncements(Array.isArray(data.announcements) ? data.announcements : []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [refreshKey]);

  const topBars = announcements.filter((a) => a.type === 'top_bar' && !dismissedIds[a.id]);
  const popup = announcements.find((a) => a.type === 'popup' && !dismissedIds[a.id]);

  if (topBars.length === 0 && !popup) return null;

  const deviceClass = (d: StoreAnnouncement['devices']) =>
    d === 'desktop' ? 'hidden md:flex' : d === 'mobile' ? 'flex md:hidden' : 'flex';

  return (
    <>
      {topBars.map((bar) => (
        <div
          key={bar.id}
          className={`${deviceClass(bar.devices)} w-full items-center justify-center gap-3 px-4 py-2 text-center relative z-40`}
          style={{
            backgroundColor: bar.bgColor,
            color: bar.textColor,
            fontFamily: bar.fontFamily,
            fontSize: `${bar.fontSizePx}px`,
          }}
        >
          <span className="font-medium">{bar.title}</span>
          {bar.message && <span>{bar.message}</span>}
          {bar.ctaLabel && isSafeLink(bar.ctaUrl) && (
            <a href={bar.ctaUrl} className="underline underline-offset-4 font-semibold">
              {bar.ctaLabel}
            </a>
          )}
          <button
            type="button"
            aria-label="Cerrar aviso"
            onClick={() => setDismissedIds((prev) => ({ ...prev, [bar.id]: true }))}
            className="absolute right-3 top-1/2 -translate-y-1/2 opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}

      {popup && (
        <div className={`${deviceClass(popup.devices)} fixed inset-0 z-50 items-center justify-center p-4 bg-[#1A1A1A]/55`}>
          <div
            className="w-full max-w-md p-7 relative border border-[#D8C1A3] space-y-3 text-center"
            style={{
              backgroundColor: popup.bgColor,
              color: popup.textColor,
              fontFamily: popup.fontFamily,
            }}
          >
            <button
              type="button"
              aria-label="Cerrar ventana"
              onClick={() => setDismissedIds((prev) => ({ ...prev, [popup.id]: true }))}
              className="absolute right-3 top-3 opacity-70 hover:opacity-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            <h3 className="text-xl font-serif">{popup.title}</h3>
            {popup.message && (
              <p style={{ fontSize: `${popup.fontSizePx}px` }} className="leading-relaxed">
                {popup.message}
              </p>
            )}
            {popup.ctaLabel && isSafeLink(popup.ctaUrl) && (
              <a
                href={popup.ctaUrl}
                onClick={() => setDismissedIds((prev) => ({ ...prev, [popup.id]: true }))}
                className="inline-block mt-2 px-5 py-2.5 border border-current text-[11.5px] uppercase tracking-[0.12em] font-medium"
              >
                {popup.ctaLabel}
              </a>
            )}
          </div>
        </div>
      )}
    </>
  );
};
