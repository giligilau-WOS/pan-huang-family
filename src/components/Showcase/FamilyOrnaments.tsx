import type { CSSProperties } from 'react';
import type { Gender, GenerationLevel } from '../../types/family';

export interface FamilyCrestSvgProps {
  size?: number;
  className?: string;
  decorative?: boolean;
  label?: string;
}

/**
 * 潘家家族印記家徽（純內嵌向量 SVG，全數引用語意設計變數）
 */
export function FamilyCrestSvg({
  size = 88,
  className,
  decorative = true,
  label = '潘家家族家徽',
}: FamilyCrestSvgProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 120 120"
      fill="none"
      aria-hidden={decorative ? 'true' : undefined}
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : label}
    >
      <circle
        cx="60"
        cy="60"
        r="55"
        fill="var(--crest-bg)"
        stroke="var(--crest-border)"
        strokeWidth="var(--icon-stroke, 1.75)"
      />
      <circle
        cx="60"
        cy="60"
        r="47"
        stroke="var(--crest-accent)"
        strokeWidth="1.25"
        strokeDasharray="3 3"
      />
      {/* 四方位典藏菱形點綴 */}
      <path d="M60 8L63 12L60 16L57 12Z" fill="var(--crest-border)" />
      <path d="M60 104L63 108L60 112L57 108Z" fill="var(--crest-border)" />
      <path d="M8 60L12 57L16 60L12 63Z" fill="var(--crest-border)" />
      <path d="M104 60L108 57L112 60L108 63Z" fill="var(--crest-border)" />
      {/* 枝脈承傳樹紋（象徵六支系與四代同堂） */}
      <path
        d="M60 88V36M60 66C48 66 41 58 38 48M60 66C72 66 79 58 82 48M60 52C52 50 47 44 45 37M60 52C68 50 73 44 75 37"
        stroke="var(--crest-stroke)"
        strokeWidth="var(--icon-stroke, 1.75)"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* 根基弧線 */}
      <path
        d="M42 88C48 82 54 81 60 81C66 81 72 82 78 88"
        stroke="var(--crest-accent)"
        strokeWidth="var(--icon-stroke, 1.75)"
        strokeLinecap="round"
      />
      {/* 枝頭果實節點 */}
      <circle cx="60" cy="31" r="3.75" fill="var(--crest-border)" />
      <circle cx="37" cy="45" r="2.75" fill="var(--crest-accent)" />
      <circle cx="83" cy="45" r="2.75" fill="var(--crest-accent)" />
      <circle cx="44" cy="34" r="2.5" fill="var(--crest-border)" />
      <circle cx="76" cy="34" r="2.5" fill="var(--crest-border)" />
      <circle cx="51" cy="74" r="2" fill="var(--crest-accent)" />
      <circle cx="69" cy="74" r="2" fill="var(--crest-accent)" />
    </svg>
  );
}

export type HeritageCornerPosition =
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right';

export interface HeritageCornerSvgProps {
  position?: HeritageCornerPosition;
  size?: number;
  className?: string;
}

const CORNER_TRANSFORMS: Record<HeritageCornerPosition, string | undefined> = {
  'top-left': undefined,
  'top-right': 'translate(96 0) scale(-1 1)',
  'bottom-left': 'translate(0 96) scale(1 -1)',
  'bottom-right': 'translate(96 96) scale(-1 -1)',
};

/**
 * 細緻幾何／草木回紋角飾（純裝飾用途，恆設 aria-hidden="true"）
 */
export function HeritageCornerSvg({
  position = 'top-left',
  size = 76,
  className,
}: HeritageCornerSvgProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 96 96"
      fill="none"
      aria-hidden="true"
    >
      <g transform={CORNER_TRANSFORMS[position]}>
        <path
          d="M8 84V18C8 12.477 12.477 8 18 8H84"
          stroke="var(--ornament-primary)"
          strokeWidth="var(--icon-stroke, 1.75)"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M20 64V20H64"
          stroke="var(--ornament-secondary)"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M20 38H38V20"
          stroke="var(--ornament-primary)"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M38 38C46 38 52 32 52 24"
          stroke="var(--ornament-subtle)"
          strokeWidth="1.25"
          strokeLinecap="round"
        />
        <circle cx="29" cy="29" r="2.5" fill="var(--ornament-primary)" />
        <circle cx="76" cy="14" r="1.75" fill="var(--ornament-secondary)" />
        <circle cx="14" cy="76" r="1.75" fill="var(--ornament-secondary)" />
      </g>
    </svg>
  );
}

export interface HeritageFrameSvgProps {
  className?: string;
}

/**
 * 四角典藏裝飾框層（供 Showcase 開場與展演畫面覆疊使用）
 */
export function HeritageFrameSvg({ className }: HeritageFrameSvgProps) {
  return (
    <div
      className={className ? `heritage-frame ${className}` : 'heritage-frame'}
      aria-hidden="true"
    >
      <span className="heritage-frame__corner heritage-frame__corner--tl">
        <HeritageCornerSvg position="top-left" />
      </span>
      <span className="heritage-frame__corner heritage-frame__corner--tr">
        <HeritageCornerSvg position="top-right" />
      </span>
      <span className="heritage-frame__corner heritage-frame__corner--bl">
        <HeritageCornerSvg position="bottom-left" />
      </span>
      <span className="heritage-frame__corner heritage-frame__corner--br">
        <HeritageCornerSvg position="bottom-right" />
      </span>
    </div>
  );
}

export interface GenerationBadgeSvgProps {
  generation: GenerationLevel;
  size?: 'sm' | 'md' | 'lg';
  showLabel?: boolean;
  className?: string;
}

function getGenerationTokenKey(generation: GenerationLevel): 0 | 1 | 2 | 3 | 4 {
  const n = Math.trunc(Number(generation));
  if (!Number.isFinite(n) || n <= 0) return 0;
  if (n >= 4) return 4;
  return n as 1 | 2 | 3;
}

function getGenerationLabel(generation: GenerationLevel): string {
  const n = Math.trunc(Number(generation));
  if (!Number.isFinite(n) || n <= 0) return '先祖';
  return `第 ${n} 代`;
}

/**
 * 世代識別徽章：結合「色調＋專屬幾何圖形＋文字標籤」，符合非純色無障礙規範
 */
export function GenerationBadgeSvg({
  generation,
  size = 'md',
  showLabel = true,
  className,
}: GenerationBadgeSvgProps) {
  const tokenKey = getGenerationTokenKey(generation);
  const label = getGenerationLabel(generation);
  const iconSize = size === 'lg' ? 22 : size === 'sm' ? 14 : 18;

  const badgeStyle = {
    '--gen-badge-fg': `var(--gen-${tokenKey}-fg)`,
    '--gen-badge-bg': `var(--gen-${tokenKey}-bg)`,
    '--gen-badge-border': `var(--gen-${tokenKey}-border)`,
  } as CSSProperties;

  return (
    <span
      className={[
        'gen-badge-svg',
        `gen-badge-svg--${size}`,
        className ?? '',
      ]
        .filter(Boolean)
        .join(' ')}
      style={badgeStyle}
      data-generation={tokenKey}
    >
      <svg
        width={iconSize}
        height={iconSize}
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
      >
        {tokenKey === 0 && (
          <>
            <path
              d="M12 3L20 12L12 21L4 12L12 3Z"
              stroke="currentColor"
              strokeWidth="var(--icon-stroke, 1.75)"
              strokeLinejoin="round"
            />
            <circle cx="12" cy="12" r="2.5" fill="currentColor" />
          </>
        )}
        {tokenKey === 1 && (
          <>
            <circle
              cx="12"
              cy="12"
              r="8.5"
              stroke="currentColor"
              strokeWidth="var(--icon-stroke, 1.75)"
            />
            <path
              d="M12 7V17M8.5 13.5C9.5 12 10.7 11.5 12 11.5C13.3 11.5 14.5 12 15.5 13.5"
              stroke="currentColor"
              strokeWidth="var(--icon-stroke, 1.75)"
              strokeLinecap="round"
            />
            <circle cx="12" cy="7.5" r="1.75" fill="currentColor" />
          </>
        )}
        {tokenKey === 2 && (
          <>
            <path
              d="M12 19V7M12 13C8.5 13 6 10.5 6 7C9.5 7 12 9.5 12 13ZM12 13C15.5 13 18 10.5 18 7C14.5 7 12 9.5 12 13Z"
              stroke="currentColor"
              strokeWidth="var(--icon-stroke, 1.75)"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M8 19H16"
              stroke="currentColor"
              strokeWidth="var(--icon-stroke, 1.75)"
              strokeLinecap="round"
            />
          </>
        )}
        {tokenKey === 3 && (
          <>
            <path
              d="M12 19V5M12 12L6.5 8M12 12L17.5 8"
              stroke="currentColor"
              strokeWidth="var(--icon-stroke, 1.75)"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="12" cy="5" r="2" fill="currentColor" />
            <circle cx="6.5" cy="8" r="2" fill="currentColor" />
            <circle cx="17.5" cy="8" r="2" fill="currentColor" />
          </>
        )}
        {tokenKey === 4 && (
          <>
            <path
              d="M12 3.5L14.2 9.8L20.5 12L14.2 14.2L12 20.5L9.8 14.2L3.5 12L9.8 9.8L12 3.5Z"
              stroke="currentColor"
              strokeWidth="var(--icon-stroke, 1.75)"
              strokeLinejoin="round"
            />
            <circle cx="12" cy="12" r="2" fill="currentColor" />
          </>
        )}
      </svg>
      {showLabel && <span className="gen-badge-svg__label tabular-nums">{label}</span>}
    </span>
  );
}

export interface DeceasedHaloIconProps {
  size?: number;
  showLabel?: boolean;
  label?: string;
  className?: string;
}

/**
 * 已歿長輩低調光環／桂葉緬懷標記（色彩＋圖示＋文字並陳）
 */
export function DeceasedHaloIcon({
  size = 18,
  showLabel = false,
  label = '已歿',
  className,
}: DeceasedHaloIconProps) {
  const svgElement = (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden={showLabel ? 'true' : undefined}
      role={showLabel ? undefined : 'img'}
      aria-label={showLabel ? undefined : label}
      className={showLabel ? undefined : className}
    >
      {/* 柔和紀念光環 */}
      <ellipse
        cx="12"
        cy="7"
        rx="6.5"
        ry="2.5"
        stroke="currentColor"
        strokeWidth="var(--icon-stroke, 1.75)"
      />
      {/* 雙側簡約橄欖／桂枝弧線 */}
      <path
        d="M5.5 12.5C5.5 16.5 8.2 19.5 12 20.5C15.8 19.5 18.5 16.5 18.5 12.5"
        stroke="currentColor"
        strokeWidth="var(--icon-stroke, 1.75)"
        strokeLinecap="round"
      />
      <path
        d="M12 11.5V16.5M9.75 14H14.25"
        stroke="currentColor"
        strokeWidth="var(--icon-stroke, 1.75)"
        strokeLinecap="round"
      />
    </svg>
  );

  if (!showLabel) {
    return svgElement;
  }

  return (
    <span
      className={className ? `deceased-halo-pill ${className}` : 'deceased-halo-pill'}
    >
      {svgElement}
      <span>{label}</span>
    </span>
  );
}

export interface DefaultPortraitSvgProps {
  name?: string;
  generation?: GenerationLevel;
  gender?: Gender;
  className?: string;
}

/**
 * 無照片或圖片載入失敗時之優雅典藏 SVG 肖像剪影退回畫面
 */
export function DefaultPortraitSvg({
  name,
  generation,
  gender,
  className,
}: DefaultPortraitSvgProps) {
  const tokenKey = generation !== undefined ? getGenerationTokenKey(generation) : 1;
  const monogram = name ? Array.from(name.trim())[0] ?? '潘' : '潘';
  const showShoulderAccent = gender === '女';

  return (
    <svg
      className={className}
      viewBox="0 0 320 380"
      fill="none"
      aria-hidden="true"
      preserveAspectRatio="xMidYMid slice"
    >
      {/* 溫潤基底與細緻同心光紋 */}
      <rect width="320" height="380" fill="var(--bg-surface-muted)" />
      <circle
        cx="160"
        cy="168"
        r="128"
        stroke="var(--portrait-pattern)"
        strokeWidth="1.5"
      />
      <circle
        cx="160"
        cy="168"
        r="96"
        stroke="var(--portrait-pattern)"
        strokeWidth="1.25"
        strokeDasharray="4 6"
      />

      {/* 四角典藏內框 */}
      <path
        d="M20 56V26C20 22.686 22.686 20 26 20H56M300 56V26C300 22.686 297.314 20 294 20H264M20 324V354C20 357.314 22.686 360 26 360H56M300 324V354C300 357.314 297.314 360 294 360H264"
        stroke="var(--portrait-border)"
        strokeWidth="1.5"
        strokeLinecap="round"
      />

      {/* 植物桂葉弧紋裝飾 */}
      <path
        d="M66 258C44 218 44 152 72 108M254 258C276 218 276 152 248 108"
        stroke="var(--portrait-accent)"
        strokeWidth="1.5"
        strokeLinecap="round"
        opacity="0.65"
      />
      <path
        d="M54 190C64 185 71 178 75 168M58 148C68 147 76 142 82 134M266 190C256 185 249 178 245 168M262 148C252 147 244 142 238 134"
        stroke="var(--portrait-accent)"
        strokeWidth="1.4"
        strokeLinecap="round"
        opacity="0.55"
      />

      {/* 典雅人物剪影輪廓 */}
      <circle
        cx="160"
        cy="142"
        r="44"
        fill="var(--bg-surface)"
        stroke="var(--portrait-silhouette)"
        strokeWidth="2"
      />
      <path
        d={
          showShoulderAccent
            ? 'M82 308C86 248 118 214 160 214C202 214 234 248 238 308'
            : 'M76 308C80 244 114 212 160 212C206 212 240 244 244 308'
        }
        fill="var(--bg-surface)"
        stroke="var(--portrait-silhouette)"
        strokeWidth="2"
        strokeLinecap="round"
      />
      {/* 領口細緻衣紋 */}
      <path
        d="M136 216L160 246L184 216"
        stroke="var(--portrait-accent)"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.8"
      />

      {/* 世代印章落款（以首字與世代色呼應） */}
      <rect
        x="134"
        y="116"
        width="52"
        height="52"
        rx="26"
        fill={`var(--gen-${tokenKey}-bg)`}
        stroke={`var(--gen-${tokenKey}-border)`}
        strokeWidth="1.5"
      />
      <text
        x="160"
        y="151"
        textAnchor="middle"
        fill={`var(--gen-${tokenKey}-fg)`}
        fontSize="26"
        fontWeight="700"
        fontFamily="var(--font-display)"
      >
        {monogram}
      </text>

      {/* 下方簡約橫線落款 */}
      <path
        d="M112 336H208"
        stroke="var(--portrait-border)"
        strokeWidth="1.25"
        strokeLinecap="round"
      />
      <circle cx="160" cy="336" r="3" fill="var(--portrait-accent)" />
    </svg>
  );
}

/* ==========================================================================
   Showcase 控制列純內嵌 SVG 圖示（統一線寬 var(--icon-stroke, 1.75)）
   ========================================================================== */

interface ControlIconProps {
  size?: number;
}

export function ShowcasePrevIcon({ size = 20 }: ControlIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M15 6L9 12L15 18"
        stroke="currentColor"
        strokeWidth="var(--icon-stroke, 1.75)"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ShowcaseNextIcon({ size = 20 }: ControlIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M9 6L15 12L9 18"
        stroke="currentColor"
        strokeWidth="var(--icon-stroke, 1.75)"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ShowcasePlayIcon({ size = 20 }: ControlIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M8 5.5L18.5 12L8 18.5V5.5Z"
        stroke="currentColor"
        strokeWidth="var(--icon-stroke, 1.75)"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ShowcasePauseIcon({ size = 20 }: ControlIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect
        x="6.5"
        y="5.5"
        width="4"
        height="13"
        rx="1"
        stroke="currentColor"
        strokeWidth="var(--icon-stroke, 1.75)"
      />
      <rect
        x="13.5"
        y="5.5"
        width="4"
        height="13"
        rx="1"
        stroke="currentColor"
        strokeWidth="var(--icon-stroke, 1.75)"
      />
    </svg>
  );
}

export function ShowcaseFocusTreeIcon({ size = 20 }: ControlIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle
        cx="12"
        cy="12"
        r="7"
        stroke="currentColor"
        strokeWidth="var(--icon-stroke, 1.75)"
      />
      <circle cx="12" cy="12" r="2.25" fill="currentColor" />
      <path
        d="M12 2.5V5.5M12 18.5V21.5M2.5 12H5.5M18.5 12H21.5"
        stroke="currentColor"
        strokeWidth="var(--icon-stroke, 1.75)"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function ShowcaseExitIcon({ size = 20 }: ControlIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 4V11M12 11H6V16M12 11H18V16"
        stroke="currentColor"
        strokeWidth="var(--icon-stroke, 1.75)"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect
        x="9"
        y="2"
        width="6"
        height="4"
        rx="1"
        stroke="currentColor"
        strokeWidth="var(--icon-stroke, 1.75)"
      />
      <rect
        x="3"
        y="16"
        width="6"
        height="5"
        rx="1"
        stroke="currentColor"
        strokeWidth="var(--icon-stroke, 1.75)"
      />
      <rect
        x="15"
        y="16"
        width="6"
        height="5"
        rx="1"
        stroke="currentColor"
        strokeWidth="var(--icon-stroke, 1.75)"
      />
    </svg>
  );
}

export function ShowcaseThemeIcon({
  isProjection,
  size = 20,
}: {
  isProjection: boolean;
  size?: number;
}) {
  if (isProjection) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle
          cx="12"
          cy="12"
          r="4"
          stroke="currentColor"
          strokeWidth="var(--icon-stroke, 1.75)"
        />
        <path
          d="M12 2.5V5M12 19V21.5M5.28 5.28L7.05 7.05M16.95 16.95L18.72 18.72M2.5 12H5M19 12H21.5M5.28 18.72L7.05 16.95M16.95 7.05L18.72 5.28"
          stroke="currentColor"
          strokeWidth="var(--icon-stroke, 1.75)"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M20 14.5A8.5 8.5 0 1 1 9.5 4 7 7 0 0 0 20 14.5Z"
        stroke="currentColor"
        strokeWidth="var(--icon-stroke, 1.75)"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ShowcasePortraitToggleIcon({ size = 20 }: ControlIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect
        x="4"
        y="3"
        width="16"
        height="18"
        rx="2.5"
        stroke="currentColor"
        strokeWidth="var(--icon-stroke, 1.75)"
      />
      <circle
        cx="12"
        cy="10"
        r="3"
        stroke="currentColor"
        strokeWidth="var(--icon-stroke, 1.75)"
      />
      <path
        d="M7.5 18C8.2 15.6 9.9 14.5 12 14.5C14.1 14.5 15.8 15.6 16.5 18"
        stroke="currentColor"
        strokeWidth="var(--icon-stroke, 1.75)"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function ShowcaseAmbientIcon({ size = 20 }: ControlIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 3L13.7 8.3L19 10L13.7 11.7L12 17L10.3 11.7L5 10L10.3 8.3L12 3Z"
        stroke="currentColor"
        strokeWidth="var(--icon-stroke, 1.75)"
        strokeLinejoin="round"
      />
      <path
        d="M18.5 15.5L19.3 17.7L21.5 18.5L19.3 19.3L18.5 21.5L17.7 19.3L15.5 18.5L17.7 17.7L18.5 15.5Z"
        stroke="currentColor"
        strokeWidth="var(--icon-stroke, 1.75)"
        strokeLinejoin="round"
      />
      <circle cx="5.5" cy="18.5" r="1.25" fill="currentColor" />
    </svg>
  );
}

export function ShowcaseBranchIcon({ size = 20 }: ControlIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 20V10M12 10L6.5 5.5M12 10L17.5 5.5M12 15L6 13M12 15L18 13"
        stroke="currentColor"
        strokeWidth="var(--icon-stroke, 1.75)"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="6.5" cy="5.5" r="2" stroke="currentColor" strokeWidth="var(--icon-stroke, 1.75)" />
      <circle cx="17.5" cy="5.5" r="2" stroke="currentColor" strokeWidth="var(--icon-stroke, 1.75)" />
      <circle cx="12" cy="4" r="2" stroke="currentColor" strokeWidth="var(--icon-stroke, 1.75)" />
    </svg>
  );
}

export function ShowcaseCulturalIcon({ size = 20 }: ControlIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M4 19.5V5.5C4 4.4 4.9 3.5 6 3.5H18C19.1 3.5 20 4.4 20 5.5V19.5L16 17.5L12 19.5L8 17.5L4 19.5Z"
        stroke="currentColor"
        strokeWidth="var(--icon-stroke, 1.75)"
        strokeLinejoin="round"
      />
      <path
        d="M8.5 8.5H15.5M8.5 12H13.5"
        stroke="currentColor"
        strokeWidth="var(--icon-stroke, 1.75)"
        strokeLinecap="round"
      />
    </svg>
  );
}
