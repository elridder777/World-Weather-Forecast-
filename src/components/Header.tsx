import React from 'react';

interface HeaderProps {
  onFocusSearch: () => void;
  reducedMotion?: boolean;
}

export const Header: React.FC<HeaderProps> = ({
  onFocusSearch,
  reducedMotion = false,
}) => {
  const navLinks = [
    { href: '#forecast', label: 'Current Brief' },
    { href: '#map', label: 'Interactive Map' },
    { href: '#outlook', label: 'Forecast Strip' },
    { href: '#telemetry', label: 'Cypher & Sci-Fi' },
    { href: '#research', label: 'Deep Research' },
  ];

  return (
    <header className="bg-[#060A14] text-slate-100 border-b border-cyan-500/20">
      <div className="tv-container flex items-center justify-between gap-3 md:gap-8 py-3.5">
        {/* Zone 1: Brand logo + wordmark */}
        <a
          href="#top"
          className="group flex items-center gap-2 sm:gap-3 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 rounded-sm"
        >
          <svg
            width="30"
            height="30"
            viewBox="0 0 36 36"
            fill="none"
            aria-hidden="true"
            className="shrink-0"
          >
            <rect width="36" height="36" rx="7" fill="#0B1325" stroke="#22D3EE" strokeOpacity="0.65" strokeWidth="1" />
            <circle
              cx="18"
              cy="18"
              r="10.5"
              stroke="#22D3EE"
              strokeWidth="1.2"
              strokeDasharray="10 6"
              opacity="0.7"
              className={reducedMotion ? '' : 'wx-animated wx-spin'}
            />
            <path
              d="M18 6.5L20.4 15.6L29.5 18L20.4 20.4L18 29.5L15.6 20.4L6.5 18L15.6 15.6L18 6.5Z"
              fill="#F8FAFC"
              className="transition-transform duration-300 group-hover:scale-105 origin-center"
            />
            <circle
              cx="18"
              cy="18"
              r="2.4"
              fill="#22D3EE"
              className={reducedMotion ? '' : 'wx-animated wx-sun-pulse'}
            />
          </svg>
          <span className="font-display text-sm sm:text-lg font-semibold tracking-tight text-white">
            Avidan Support Limited
          </span>
        </a>

        {/* Zone 2: Clean single-line navigation links */}
        <nav
          aria-label="Primary sections"
          className="hidden md:flex items-center gap-6 lg:gap-8 text-sm font-medium text-slate-300"
        >
          {navLinks.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="relative py-1 hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0 after:content-[''] after:absolute after:left-0 after:bottom-0 after:h-[2px] after:w-full after:origin-left after:scale-x-0 after:bg-cyan-400 after:transition-transform after:duration-200 hover:after:scale-x-100"
            >
              {link.label}
            </a>
          ))}
        </nav>

        {/* Zone 3: Primary action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onFocusSearch}
            className="rounded-md bg-cyan-400 px-4 py-2 text-xs sm:text-sm font-semibold text-[#060A14] hover:bg-cyan-300 active:scale-[0.98] shadow-[0_0_16px_rgba(34,211,238,0.28)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300 transition-all whitespace-nowrap shrink-0 cursor-pointer"
          >
            Select Location
          </button>
        </div>
      </div>
    </header>
  );
};
