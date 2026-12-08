interface OpenFrameMarkProps {
  className?: string;
}

export function OpenFrameEmblem({ className = 'h-6 w-6' }: OpenFrameMarkProps) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="ofGrad" x1="8" y1="8" x2="56" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#f43f5e" />
          <stop offset="55%" stopColor="#e11d48" />
          <stop offset="100%" stopColor="#fb7185" />
        </linearGradient>
      </defs>
      {/* Precision OpenFrame shutter brackets */}
      <path
        d="M14 20V14H20M44 14H50V20M50 44V50H44M20 50H14V44"
        stroke="url(#ofGrad)"
        strokeWidth="4.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Inner cinema ring */}
      <circle
        cx="32"
        cy="32"
        r="16"
        fill="#09090b"
        fillOpacity="0.88"
        stroke="url(#ofGrad)"
        strokeWidth="3"
      />
      {/* Crisp center play geometry */}
      <path
        d="M27.5 24.5L40.5 32L27.5 39.5V24.5Z"
        fill="#ffffff"
        stroke="#ffffff"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

interface OpenFramePlayButtonProps {
  title?: string;
  compact?: boolean;
  isLive?: boolean;
}

export function OpenFramePlayButton({
  title,
  compact = false,
  isLive = false,
}: OpenFramePlayButtonProps) {
  return (
    <div className="flex flex-col items-center gap-2.5 text-center px-4">
      <div
        className={`relative flex items-center justify-center rounded-2xl border border-rose-400/50 bg-zinc-950/90 shadow-[0_14px_40px_rgba(225,29,72,0.45)] backdrop-blur-md transition-transform duration-200 group-hover/play:scale-105 ${
          compact ? 'h-14 w-14' : 'h-20 w-20 sm:h-24 sm:w-24'
        }`}
      >
        <div className="absolute inset-1 rounded-xl bg-gradient-to-br from-rose-600/25 via-transparent to-rose-500/20" />
        <OpenFrameEmblem className={compact ? 'h-9 w-9 relative z-10' : 'h-13 w-13 sm:h-16 sm:w-16 relative z-10'} />
      </div>
      {!compact && (
        <div className="space-y-0.5 max-w-sm">
          <p className="font-display text-xs sm:text-sm font-bold tracking-[0.14em] text-white uppercase drop-shadow">
            {isLive ? 'Tap to Watch Live · OpenFrame' : 'Tap to Play · OpenFrame'}
          </p>
          {title && (
            <p className="truncate text-[11px] sm:text-xs text-zinc-300/90 drop-shadow">
              {title}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
