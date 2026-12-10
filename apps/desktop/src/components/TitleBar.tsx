import { Minus, X } from 'lucide-react';
import { useI18n } from '../i18n';
import { closeToTray, minimizeWindow } from '../lib/tauri';

function LemonMark() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <ellipse
        cx="15"
        cy="17.5"
        rx="11"
        ry="8.3"
        transform="rotate(-35 15 17.5)"
        fill="#F5C518"
        stroke="#C48A08"
        strokeWidth="1.5"
      />
      <path
        d="M9.6 15.6C11.1 13.5 13.3 12.1 15.8 11.4"
        stroke="#FFF4B0"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M18.6 9.8C19.8 6 23.7 4.4 27 6.3C26.7 9.9 23.2 12.3 18.6 9.8Z"
        fill="#5CB83A"
        stroke="#367A22"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function TitleBar() {
  const { t } = useI18n();

  return (
    <header
      data-tauri-drag-region
      className="flex h-11 shrink-0 items-center justify-between px-4 select-none"
    >
      <div
        data-tauri-drag-region
        className="pointer-events-none flex items-center gap-2"
      >
        <LemonMark />
        <span className="text-[13px] font-semibold tracking-[-0.015em] text-[#171715]">
          Lemon
        </span>
      </div>

      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => {
            void minimizeWindow();
          }}
          aria-label={t.app.minimize}
          title={t.app.minimize}
          className="flex h-7 w-7 items-center justify-center rounded-full text-[#6B6A64] transition hover:bg-black/6 hover:text-[#171715]"
        >
          <Minus className="h-3.5 w-3.5" strokeWidth={2.2} />
        </button>
        <button
          type="button"
          onClick={() => {
            void closeToTray();
          }}
          aria-label={t.app.hideToTray}
          title={t.app.hideToTray}
          className="flex h-7 w-7 items-center justify-center rounded-full text-[#6B6A64] transition hover:bg-black/8 hover:text-[#171715]"
        >
          <X className="h-3.5 w-3.5" strokeWidth={2.2} />
        </button>
      </div>
    </header>
  );
}
