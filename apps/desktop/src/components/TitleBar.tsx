import { Minus, X } from 'lucide-react';
import { useI18n } from '../i18n';
import { playTap } from '../lib/sound';
import { closeToTray, minimizeWindow } from '../lib/tauri';
import { DotLemon } from './DotLemon';

export function TitleBar() {
  const { t } = useI18n();

  return (
    <header
      data-tauri-drag-region
      className="relative z-10 flex h-10 shrink-0 items-center justify-between border-b border-line bg-black pr-2 pl-3.5 select-none"
    >
      <div
        data-tauri-drag-region
        className="pointer-events-none flex items-center gap-2 font-mono text-[11px] font-bold tracking-[0.2em]"
      >
        <DotLemon size={16} leaf={false} />
        <span>
          LEMON<span className="text-ink-3"> PAIRING</span>
        </span>
      </div>

      <div className="flex items-center gap-0.5 text-ink-3">
        <button
          type="button"
          onClick={() => {
            playTap();
            void minimizeWindow();
          }}
          aria-label={t.app.minimize}
          title={t.app.minimize}
          className="flex h-7 w-7 items-center justify-center transition hover:bg-tile-2 hover:text-ink"
        >
          <Minus className="h-3.5 w-3.5" strokeWidth={2} />
        </button>
        <button
          type="button"
          onClick={() => {
            playTap();
            void closeToTray();
          }}
          aria-label={t.app.hideToTray}
          title={t.app.hideToTray}
          className="flex h-7 w-7 items-center justify-center transition hover:bg-tile-2 hover:text-ink"
        >
          <X className="h-3.5 w-3.5" strokeWidth={2} />
        </button>
      </div>
    </header>
  );
}
