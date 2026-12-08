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
        <linearGradient id="ofEyeShell" x1="6" y1="14" x2="58" y2="50" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#fb7185" />
          <stop offset="50%" stopColor="#e11d48" />
          <stop offset="100%" stopColor="#f59e0b" />
        </linearGradient>
        <radialGradient id="ofEyeIris" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#fff1f2" />
          <stop offset="28%" stopColor="#fb7185" />
          <stop offset="72%" stopColor="#be123c" />
          <stop offset="100%" stopColor="#4c0519" />
        </radialGradient>
      </defs>
      {/* Subtle cinema viewframe corner ticks */}
      <path
        d="M11 18V11H18M46 11H53V18M53 46V53H46M18 53H11V46"
        stroke="url(#ofEyeShell)"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.7"
      />
      {/* Almond Cinema Eye Aperture */}
      <path
        d="M7 32C13.5 20.5 22.5 16 32 16C41.5 16 50.5 20.5 57 32C50.5 43.5 41.5 48 32 48C22.5 48 13.5 43.5 7 32Z"
        fill="#09090b"
        fillOpacity="0.92"
        stroke="url(#ofEyeShell)"
        strokeWidth="3.2"
        strokeLinejoin="round"
      />
      {/* Radiant Crimson-Amber Iris */}
      <circle cx="32" cy="32" r="10.5" fill="url(#ofEyeIris)" stroke="#fda4af" strokeWidth="1.4" />
      {/* Deep Obsidian Pupil */}
      <circle cx="32" cy="32" r="4.6" fill="#09090b" />
      {/* Signature Specular Catchlights */}
      <circle cx="35.6" cy="28.4" r="2.2" fill="#ffffff" />
      <circle cx="28.4" cy="35.4" r="1.1" fill="#fecdd3" opacity="0.9" />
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
        className={`relative flex items-center justify-center rounded-full border border-rose-400/55 bg-zinc-950/90 shadow-[0_14px_45px_rgba(225,29,72,0.52)] backdrop-blur-md transition-transform duration-200 group-hover/play:scale-105 ${
          compact ? 'h-16 w-16' : 'h-24 w-24 sm:h-28 sm:w-28'
        }`}
      >
        <div className="absolute inset-1.5 rounded-full bg-gradient-to-br from-rose-600/30 via-transparent to-amber-500/20" />
        <OpenFrameEmblem
          className={compact ? 'h-11 w-11 relative z-10' : 'h-16 w-16 sm:h-20 sm:w-20 relative z-10'}
        />
      </div>
      {!compact && (
        <div className="space-y-0.5 max-w-sm">
          <p className="font-display text-xs sm:text-sm font-bold tracking-[0.14em] text-white uppercase drop-shadow">
            {isLive ? 'Tap Eye to Watch Live' : 'Tap Eye to Watch · OpenFrame'}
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
