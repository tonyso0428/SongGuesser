import type { SongLanguage } from '../../shared/types';

interface LangFlagProps {
  lang: SongLanguage;
  size?: 'sm' | 'lg';
}

/**
 * Crisp inline SVG flags so Windows browsers (whose Segoe UI Emoji omits country flags)
 * render sharp, full-color flags consistently across every OS.
 */
export function LangFlag({ lang, size = 'sm' }: LangFlagProps) {
  const width = size === 'lg' ? 28 : 20;
  const height = size === 'lg' ? 19 : 14;

  if (lang === 'ja') {
    return (
      <svg
        className="lang-flag"
        width={width}
        height={height}
        viewBox="0 0 28 20"
        aria-hidden="true"
      >
        <rect width="28" height="20" fill="#ffffff" />
        <circle cx="14" cy="10" r="5.4" fill="#bc002d" />
      </svg>
    );
  }

  if (lang === 'yue') {
    // Hong Kong Bauhinia stylized 5-petal emblem on crimson red
    return (
      <svg
        className="lang-flag"
        width={width}
        height={height}
        viewBox="0 0 28 20"
        aria-hidden="true"
      >
        <rect width="28" height="20" fill="#de2910" />
        <g transform="translate(14 10)" fill="#ffffff">
          <ellipse cx="0" cy="-4" rx="1.6" ry="3.2" transform="rotate(0)" />
          <ellipse cx="0" cy="-4" rx="1.6" ry="3.2" transform="rotate(72)" />
          <ellipse cx="0" cy="-4" rx="1.6" ry="3.2" transform="rotate(144)" />
          <ellipse cx="0" cy="-4" rx="1.6" ry="3.2" transform="rotate(216)" />
          <ellipse cx="0" cy="-4" rx="1.6" ry="3.2" transform="rotate(288)" />
          <circle cx="0" cy="0" r="1.4" fill="#de2910" />
        </g>
      </svg>
    );
  }

  if (lang === 'zh') {
    // Taiwan flag (Blue sky, white sun, red earth)
    return (
      <svg
        className="lang-flag"
        width={width}
        height={height}
        viewBox="0 0 28 20"
        aria-hidden="true"
      >
        <rect width="28" height="20" fill="#fe0000" />
        <rect width="14" height="10" fill="#000095" />
        <g transform="translate(7 5)" fill="#ffffff">
          <circle cx="0" cy="0" r="2.2" />
          <circle cx="0" cy="0" r="3.4" fill="none" stroke="#ffffff" strokeWidth="0.9" strokeDasharray="0.9 0.9" />
        </g>
      </svg>
    );
  }

  // English — crisp UK/US-inspired Union Jack flag
  return (
    <svg
      className="lang-flag"
      width={width}
      height={height}
      viewBox="0 0 28 20"
      aria-hidden="true"
    >
      <rect width="28" height="20" fill="#012169" />
      <path d="M0 0 L28 20 M28 0 L0 20" stroke="#ffffff" strokeWidth="3.6" />
      <path d="M0 0 L28 20 M28 0 L0 20" stroke="#c8102e" strokeWidth="1.8" />
      <path d="M14 0 V20 M0 10 H28" stroke="#ffffff" strokeWidth="5.2" />
      <path d="M14 0 V20 M0 10 H28" stroke="#c8102e" strokeWidth="3" />
    </svg>
  );
}
