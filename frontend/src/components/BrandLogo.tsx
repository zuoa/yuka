import { useId } from "react";

interface BrandMarkProps {
  className?: string;
}

export function BrandMark({ className = "h-8 w-8" }: BrandMarkProps) {
  const uid = useId();
  const bgId = `yuka-bg-${uid}`;
  const rimId = `yuka-rim-${uid}`;
  const goldId = `yuka-gold-${uid}`;

  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={bgId} x1="4" y1="2" x2="32" y2="34" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#D8355B" />
          <stop offset="52%" stopColor="#B01F41" />
          <stop offset="100%" stopColor="#761129" />
        </linearGradient>
        <linearGradient id={rimId} x1="18" y1="0.5" x2="18" y2="35.5" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.24" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.02" />
        </linearGradient>
        <linearGradient id={goldId} x1="20" y1="8.8" x2="26.5" y2="17" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FDE9B4" />
          <stop offset="100%" stopColor="#DE9E36" />
        </linearGradient>
      </defs>

      {/* Enamel Garnet Squircle */}
      <rect width="36" height="36" rx="10" fill={`url(#${bgId})`} />
      <rect
        x="0.5"
        y="0.5"
        width="35"
        height="35"
        rx="9.5"
        stroke={`url(#${rimId})`}
        strokeWidth="1"
      />

      {/* Sculpted Silk-Ivory Y-Ribbon (Left Arm + Stem) */}
      <path
        d="M9.4 10.35C8.92 9.72 9.37 8.8 10.17 8.8H13.02C13.5 8.8 13.95 9.02 14.24 9.4L19.55 16.32C19.84 16.7 20 17.16 20 17.64V25.2C20 26.3 19.1 27.2 18 27.2C16.9 27.2 16 26.3 16 25.2V19.15C16 18.78 15.88 18.43 15.65 18.14L9.4 10.35Z"
        fill="#FDFBF7"
      />

      {/* Champagne Gold Prism Facet (Right Arm) */}
      <path
        d="M21.76 9.4C22.05 9.02 22.5 8.8 22.98 8.8H25.83C26.63 8.8 27.08 9.72 26.6 10.35L22.88 15.2C22.48 15.72 21.7 15.72 21.3 15.2L19.95 13.44C19.66 13.06 19.66 12.54 19.95 12.16L21.76 9.4Z"
        fill={`url(#${goldId})`}
      />
    </svg>
  );
}

interface BrandLogoProps {
  size?: "md" | "sm";
}

export function BrandLogo({ size = "md" }: BrandLogoProps) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <BrandMark
        className={`${
          size === "sm" ? "h-7 w-7" : "h-8 w-8"
        } shrink-0 drop-shadow-xs transition-transform duration-200 group-hover:scale-[1.04]`}
      />
      <span
        className={`font-brand font-semibold tracking-[-0.03em] text-ink-900 dark:text-ink-50 ${
          size === "sm" ? "text-[19px]" : "text-[21px]"
        } leading-none`}
      >
        Yuka
      </span>
    </span>
  );
}
