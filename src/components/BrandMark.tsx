import React from 'react';

interface BrandMarkProps {
  className?: string;
  showWordmark?: boolean;
  size?: 'sm' | 'md';
}

const BrandMark: React.FC<BrandMarkProps> = ({
  className = '',
  showWordmark = true,
  size = 'md',
}) => {
  const iconSize = size === 'sm' ? 'w-6 h-6' : 'w-7 h-7';
  const textSize = size === 'sm' ? 'text-base' : 'text-lg';

  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <svg
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className={`${iconSize} shrink-0`}
      >
        <rect
          x="2"
          y="2"
          width="28"
          height="28"
          rx="8"
          fill="var(--sys-primary)"
        />
        <path
          d="M16 7.5L23.5 10.75V16.25C23.5 20.65 20.3 24.45 16 25.5C11.7 24.45 8.5 20.65 8.5 16.25V10.75L16 7.5Z"
          stroke="var(--sys-on-primary)"
          strokeWidth="1.9"
          strokeLinejoin="round"
        />
        <path
          d="M13.25 16.25H18.75M16 13.5V19"
          stroke="var(--sys-on-primary)"
          strokeWidth="1.9"
          strokeLinecap="round"
        />
      </svg>
      {showWordmark && (
        <span
          className={`${textSize} font-bold tracking-tight text-[var(--sys-on-surface)] whitespace-nowrap`}
        >
          LyndaPlus
        </span>
      )}
    </span>
  );
};

export default BrandMark;
