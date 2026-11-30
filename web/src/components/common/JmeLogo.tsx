import React from 'react';

interface JmeLogoProps {
  className?: string;
  animated?: boolean;
}

/**
 * Vector monogram matching Jay Mahaveer Engineers (JME) brand mark:
 * molten orange-red upper section + sweeping arc over gunmetal steel lower section.
 */
export const JmeLogo: React.FC<JmeLogoProps> = ({
  className = 'w-9 h-9',
  animated = false,
}) => (
  <div
    className={`relative overflow-hidden inline-flex items-center justify-center ${
      animated ? 'anim-jme-glow' : ''
    } ${className}`}
  >
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="w-full h-full block"
      aria-label="JME Logo"
    >
      <rect width="64" height="64" rx="14" fill="#FFFFFF" />
      {/* Gunmetal steel base letters (bottom half) */}
      <path
        d="M12 39.5c2.2 6.8 8.3 10.5 14.5 9.2 4.1-.9 6.5-3.4 6.5-7.7v-3.5H26v3.3c0 1.4-.9 2.2-2.2 2.2-1.8 0-3-1.2-3.8-3.5H12Z"
        fill="#3D4043"
      />
      <path d="M25.5 36.5h6.5V48h-6.5V36.5Zm11 0h6.5V48h-6.5V36.5Z" fill="#3D4043" />
      <path d="M44.5 36.5H54V48h-9.5V36.5Z" fill="#3D4043" />

      {/* Molten orange-red top half + dynamic sweeping arc */}
      <path
        d="M16 16h7.5v16.5c0 2-.9 3.6-2.8 4.4l-4.7 1.9V16Z"
        fill="#E83E18"
      />
      <path
        d="M25.5 16h6.4l3.6 7.8L39.1 16h6.4v17.2h-5.8v-8.4l-4.2 8.2-4.2-8.2v8.4h-5.8V16Z"
        fill="#E83E18"
      />
      <path
        d="M44.5 16H54v5.2h-4.5v2.6h4v4.8h-4v3.1H54V35h-9.5V16Z"
        fill="#E83E18"
      />
      <path
        d="M9.5 41.8C20.5 33.4 36.5 30.8 55 34.2c-16.8-.9-31.2 3.1-42.8 11.4l-2.7-3.8Z"
        fill="#E83E18"
      />
    </svg>

    {animated && (
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-white/70 to-transparent anim-jme-shimmer"
      />
    )}
  </div>
);
