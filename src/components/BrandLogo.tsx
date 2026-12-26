"use client";

import { useId } from "react";

interface BrandLogoMarkProps {
  className?: string;
}

export function BrandLogoMark({ className = "size-10" }: BrandLogoMarkProps) {
  const uid = useId().replaceAll(":", "");
  const bgId = `${uid}-bg`;
  const glowId = `${uid}-glow`;
  const archId = `${uid}-arch`;
  const beamId = `${uid}-beam`;

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 drop-shadow-[0_2px_6px_rgba(31,29,26,0.22)] ${className}`}
    >
      <defs>
        <linearGradient
          id={bgId}
          x1="8"
          y1="4"
          x2="56"
          y2="60"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#2c2723" />
          <stop offset="100%" stopColor="#171512" />
        </linearGradient>
        <radialGradient
          id={glowId}
          cx="32"
          cy="40"
          r="22"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#d4845f" stopOpacity="0.34" />
          <stop offset="100%" stopColor="#b86b4b" stopOpacity="0" />
        </radialGradient>
        <linearGradient
          id={archId}
          x1="32"
          y1="28"
          x2="32"
          y2="49"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#d88963" />
          <stop offset="100%" stopColor="#a25a3c" />
        </linearGradient>
        <linearGradient
          id={beamId}
          x1="25"
          y1="30"
          x2="39"
          y2="49"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#f7e3c6" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#f7e3c6" stopOpacity="0" />
        </linearGradient>
      </defs>

      <rect x="2" y="2" width="60" height="60" rx="15" fill={`url(#${bgId})`} />
      <rect
        x="2"
        y="2"
        width="60"
        height="60"
        rx="15"
        fill={`url(#${glowId})`}
      />
      <rect
        x="3"
        y="3"
        width="58"
        height="58"
        rx="14"
        stroke="#f7f5f2"
        strokeOpacity="0.14"
        strokeWidth="1.2"
      />

      <path d="M25 49 V37 A7 7 0 0 1 39 37 V49 Z" fill={`url(#${archId})`} />
      <path
        d="M25 49 V37 A7 7 0 0 1 36.2 31.4 L28.5 49 Z"
        fill={`url(#${beamId})`}
      />

      <path
        d="M17.5 27.5 V46 A4 4 0 0 0 21.5 50 H42.5 A4 4 0 0 0 46.5 46 V27.5"
        stroke="#f7f5f2"
        strokeWidth="3.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      <path
        d="M11.5 29.5 L32 13 L52.5 29.5"
        stroke="#f7f5f2"
        strokeWidth="4.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      <path
        d="M32 18.8 Q32 23.2 36.4 23.2 Q32 23.2 32 27.6 Q32 23.2 27.6 23.2 Q32 23.2 32 18.8 Z"
        fill="#e5bc63"
      />
    </svg>
  );
}
