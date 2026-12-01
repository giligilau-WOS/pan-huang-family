import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement> & {
  size?: number;
};

function baseProps(size: number, props: IconProps): SVGProps<SVGSVGElement> {
  return {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.75,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
    focusable: false,
    ...props,
  };
}

export function SearchIcon({ size = 20, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20L16.2 16.2" />
    </svg>
  );
}

export function CloseIcon({ size = 20, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M18 6L6 18" />
      <path d="M6 6L18 18" />
    </svg>
  );
}

export function ZoomInIcon({ size = 20, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20L16.2 16.2" />
      <path d="M11 8V14" />
      <path d="M8 11H14" />
    </svg>
  );
}

export function ZoomOutIcon({ size = 20, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20L16.2 16.2" />
      <path d="M8 11H14" />
    </svg>
  );
}

export function FitViewIcon({ size = 20, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M4 9V5A1 1 0 0 1 5 4H9" />
      <path d="M15 4H19A1 1 0 0 1 20 5V9" />
      <path d="M20 15V19A1 1 0 0 1 19 20H15" />
      <path d="M9 20H5A1 1 0 0 1 4 19V15" />
      <circle cx="12" cy="12" r="2.25" />
    </svg>
  );
}

export function ExpandAllIcon({ size = 20, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M7 7L12 12L17 7" />
      <path d="M7 13L12 18L17 13" />
    </svg>
  );
}

export function CollapseLevelIcon({ size = 20, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M7 17L12 12L17 17" />
      <path d="M7 11L12 6L17 11" />
    </svg>
  );
}

export function ChevronDownIcon({ size = 16, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M6 9L12 15L18 9" />
    </svg>
  );
}

export function ChevronUpIcon({ size = 16, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M18 15L12 9L6 15" />
    </svg>
  );
}

/**
 * Dignified deceased indicator: subtle concentric halo ring.
 */
export function DeceasedHaloIcon({ size = 14, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <circle cx="12" cy="12" r="8.5" strokeDasharray="3 2.25" />
      <circle cx="12" cy="12" r="3.5" />
    </svg>
  );
}

export function MoonIcon({ size = 18, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M20 14.5A8.5 8.5 0 1 1 9.5 4 7 7 0 0 0 20 14.5Z" />
    </svg>
  );
}

export function SunIcon({ size = 18, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2V5" />
      <path d="M12 19V22" />
      <path d="M4.93 4.93L7.05 7.05" />
      <path d="M16.95 16.95L19.07 19.07" />
      <path d="M2 12H5" />
      <path d="M19 12H22" />
      <path d="M4.93 19.07L7.05 16.95" />
      <path d="M16.95 7.05L19.07 4.93" />
    </svg>
  );
}

export function EditMemberIcon({ size = 18, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M12 20H21" />
      <path d="M16.5 3.5A2.12 2.12 0 0 1 19.5 6.5L7 19L3 20L4 16L16.5 3.5Z" />
    </svg>
  );
}

export function FocusTargetIcon({ size = 18, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <circle cx="12" cy="12" r="6" />
      <circle cx="12" cy="12" r="2" />
      <path d="M12 2V6" />
      <path d="M12 18V22" />
      <path d="M2 12H6" />
      <path d="M18 12H22" />
    </svg>
  );
}

export function ShowcasePlayIcon({ size = 18, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <rect x="2.5" y="4" width="19" height="13" rx="2" />
      <path d="M10 8.5L14.5 10.75L10 13V8.5Z" />
      <path d="M8 20H16" />
      <path d="M12 17V20" />
    </svg>
  );
}

export function TreeBranchIcon({ size = 16, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M12 4V11" />
      <path d="M12 11H6V16" />
      <path d="M12 11H18V16" />
      <circle cx="12" cy="4" r="2" />
      <circle cx="6" cy="18" r="2" />
      <circle cx="18" cy="18" r="2" />
    </svg>
  );
}

export function PortraitFallbackSvg({
  size = 76,
  ...props
}: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 80 80"
      fill="none"
      aria-hidden="true"
      focusable={false}
      {...props}
    >
      <circle
        cx="40"
        cy="40"
        r="36"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeDasharray="4 4"
        opacity="0.4"
      />
      <circle
        cx="40"
        cy="31"
        r="12"
        stroke="currentColor"
        strokeWidth="1.75"
      />
      <path
        d="M20 62C22.8 52.6 30.6 47.5 40 47.5C49.4 47.5 57.2 52.6 60 62"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  );
}
