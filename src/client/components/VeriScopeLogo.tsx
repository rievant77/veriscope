import React from 'react';

interface VeriScopeLogoProps {
  size?: number;
}

/**
 * Geometric Precision Calibration Lens / Crosshair emblem for VeriScope
 * using currentColor (Carbon/Chalk) and var(--accent-color) (Signal Vermilion/Amber).
 */
export function VeriScopeLogo({ size = 34 }: VeriScopeLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect
        x="2"
        y="2"
        width="60"
        height="60"
        rx="10"
        stroke="currentColor"
        strokeWidth="2.5"
        style={{ fill: 'var(--bg-subtle)' }}
      />
      <circle
        cx="32"
        cy="32"
        r="18"
        stroke="currentColor"
        strokeWidth="2.5"
      />
      <circle
        cx="32"
        cy="32"
        r="10"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeDasharray="4 3"
        opacity="0.65"
      />
      <line
        x1="32"
        y1="8"
        x2="32"
        y2="17"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <line
        x1="32"
        y1="47"
        x2="32"
        y2="56"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <line
        x1="8"
        y1="32"
        x2="17"
        y2="32"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <line
        x1="47"
        y1="32"
        x2="56"
        y2="32"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <circle
        cx="32"
        cy="32"
        r="4.5"
        style={{ fill: 'var(--accent-color)' }}
      />
    </svg>
  );
}
