interface NestLoopLogoProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function NestLoopLogo({ size = 'md', className = '' }: NestLoopLogoProps) {
  const iconSize = size === 'sm' ? 'w-8 h-8' : size === 'lg' ? 'w-11 h-11' : 'w-10 h-10';
  const textSize =
    size === 'sm' ? 'text-xl' : size === 'lg' ? 'text-2xl sm:text-[1.7rem]' : 'text-2xl';

  return (
    <div className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <svg
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`${iconSize} shrink-0`}
        aria-hidden="true"
      >
        {/* Mint circular loop arrow wrapping the house */}
        <path
          d="M52.5 23.5C49.1 14.4 40.3 8 30 8C16.7 8 6 18.7 6 32C6 45.3 16.7 56 30 56C41.8 56 51.6 47.5 53.6 36.2"
          stroke="#2BB3A3"
          strokeWidth="4.5"
          strokeLinecap="round"
        />
        {/* Arrowhead at top-right of the mint loop */}
        <path
          d="M44.5 24.5L53.8 26.5L56.2 17.2"
          stroke="#2BB3A3"
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Coral house outline */}
        <path
          d="M17.5 31L30 20.5L42.5 31V43.5C42.5 45.16 41.16 46.5 39.5 46.5H20.5C18.84 46.5 17.5 45.16 17.5 43.5V31Z"
          fill="#FAF6F0"
          stroke="#F26649"
          strokeWidth="3.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Mint checkmark inside the house */}
        <path
          d="M24.5 35.5L28.5 39.5L36.5 31"
          stroke="#2BB3A3"
          strokeWidth="3.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>

      <span className={`font-display font-extrabold tracking-tight leading-none ${textSize}`}>
        <span className="text-[#F26649]">Nest</span>
        <span className="text-[#2BB3A3]">Loop</span>
      </span>
    </div>
  );
}
