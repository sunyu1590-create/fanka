"use client";

import type { CSSProperties, ReactNode } from "react";

export type IconParkProps = {
  size?: number;
  strokeWidth?: number;
  color?: string;
  fill?: string;
  className?: string;
  style?: CSSProperties;
};

function createIcon(paths: (fill?: string) => ReactNode) {
  return function IconParkGlyph({
    size = 18,
    strokeWidth = 3,
    color = "currentColor",
    fill = "none",
    className,
    style,
  }: IconParkProps) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 48 48"
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        style={{ display: "inline-block", flexShrink: 0, ...style }}
        aria-hidden="true"
      >
        {paths(fill)}
      </svg>
    );
  };
}

export const IpHome = createIcon(() => (
  <>
    <path d="M9 18V42H39V18L24 6L9 18Z" />
    <path d="M19 29V42H29V29H19Z" />
  </>
));

export const IpCompass = createIcon(() => (
  <>
    <circle cx="24" cy="24" r="18" />
    <path d="M17 31L21 21L31 17L27 27L17 31Z" />
  </>
));

export const IpDownload = createIcon(() => (
  <>
    <path d="M6 24V38C6 39.6569 7.34315 41 9 41H39C40.6569 41 42 39.6569 42 38V24" />
    <path d="M33 23L24 32L15 23" />
    <path d="M24 7V32" />
  </>
));

export const IpUser = createIcon(() => (
  <>
    <circle cx="24" cy="14" r="8" />
    <path d="M40 41C40 33.268 32.8366 27 24 27C15.1634 27 8 33.268 8 41" />
  </>
));

export const IpSearch = createIcon(() => (
  <>
    <circle cx="21" cy="21" r="13" />
    <path d="M31 31L41 41" />
  </>
));

export const IpSettingConfig = createIcon(() => (
  <>
    <path d="M41.5 10H35.5" />
    <path d="M27.5 6V14" />
    <path d="M27.5 10H6.5" />
    <path d="M13.5 24H6.5" />
    <path d="M21.5 20V28" />
    <path d="M41.5 24H21.5" />
    <path d="M41.5 38H35.5" />
    <path d="M27.5 34V42" />
    <path d="M27.5 38H6.5" />
  </>
));

export const IpFilter = createIcon(() => (
  <path d="M6 9L20.4 25.8178V38.4444L27.6 42V25.8178L42 9H6Z" />
));

export const IpPlus = createIcon(() => (
  <>
    <path d="M24 10V38" />
    <path d="M10 24H38" />
  </>
));

export const IpClose = createIcon(() => (
  <>
    <path d="M12 12L36 36" />
    <path d="M36 12L12 36" />
  </>
));

export const IpArrowLeft = createIcon(() => (
  <>
    <path d="M10 24H38" />
    <path d="M20 14L10 24L20 34" />
  </>
));

export const IpArrowRight = createIcon(() => (
  <>
    <path d="M10 24H38" />
    <path d="M28 14L38 24L28 34" />
  </>
));

export const IpArrowUp = createIcon(() => (
  <>
    <path d="M24 38V10" />
    <path d="M14 20L24 10L34 20" />
  </>
));

export const IpArrowDown = createIcon(() => (
  <>
    <path d="M24 10V38" />
    <path d="M14 28L24 38L34 28" />
  </>
));

export const IpChevronLeft = createIcon(() => <path d="M30 12L18 24L30 36" />);
export const IpChevronRight = createIcon(() => <path d="M18 12L30 24L18 36" />);

export const IpCheck = createIcon(() => <path d="M10 24L20 34L39 14" />);

export const IpCheckOne = createIcon(() => (
  <>
    <circle cx="24" cy="24" r="18" />
    <path d="M16 24L22 30L34 18" />
  </>
));

export const IpCertified = createIcon(() => (
  <>
    <path d="M24 6L29.5 10.5L36.5 10.5L37.5 17.5L42 23L37.5 28.5L36.5 35.5L29.5 35.5L24 40L18.5 35.5L11.5 35.5L10.5 28.5L6 23L10.5 17.5L11.5 10.5L18.5 10.5L24 6Z" />
    <path d="M17 23L22 28L32 18" />
  </>
));

export const IpSparkles = createIcon(() => (
  <>
    <path d="M24 6L27.5 18.5L40 22L27.5 25.5L24 38L20.5 25.5L8 22L20.5 18.5L24 6Z" />
    <path d="M38 7V13" />
    <path d="M35 10H41" />
  </>
));

export const IpStar = createIcon((fill) => (
  <path
    d="M24 7L29.1 17.3L40.5 19L32.2 27L34.2 38.3L24 33L13.8 38.3L15.8 27L7.5 19L18.9 17.3L24 7Z"
    fill={fill}
  />
));

export const IpCode = createIcon(() => (
  <>
    <path d="M16 14L6 24L16 34" />
    <path d="M32 14L42 24L32 34" />
    <path d="M27 10L21 38" />
  </>
));

export const IpEarth = createIcon(() => (
  <>
    <circle cx="24" cy="24" r="18" />
    <path d="M6 24H42" />
    <path d="M24 6C29.5 11.5 32 17.5 32 24C32 30.5 29.5 36.5 24 42C18.5 36.5 16 30.5 16 24C16 17.5 18.5 11.5 24 6Z" />
  </>
));

export const IpPreviewOpen = createIcon(() => (
  <>
    <path d="M24 36C34 36 42 24 42 24C42 24 34 12 24 12C14 12 6 24 6 24C6 24 14 36 24 36Z" />
    <circle cx="24" cy="24" r="5" />
  </>
));

export const IpPreviewClose = createIcon(() => (
  <>
    <path d="M6 16C11 23 17 26 24 26C31 26 37 23 42 16" />
    <path d="M29 26L32 33" />
    <path d="M19 26L16 33" />
    <path d="M37 22L42 27" />
    <path d="M11 22L6 27" />
  </>
));

export const IpSave = createIcon(() => (
  <>
    <path d="M8 9C8 7.89543 8.89543 7 10 7H32L40 15V39C40 40.1046 39.1046 41 38 41H10C8.89543 41 8 40.1046 8 39V9Z" />
    <path d="M16 7V17H30V7" />
    <path d="M15 28H33V41H15V28Z" />
  </>
));

export const IpRefresh = createIcon(() => (
  <>
    <path d="M40 12V20H32" />
    <path d="M38.5 20C36.8 13.7 31 9 24 9C15.7 9 9 15.7 9 24C9 32.3 15.7 39 24 39C30.4 39 35.8 35 38 29.4" />
  </>
));

export const IpUndo = createIcon(() => (
  <>
    <path d="M11 16H29C35.0751 16 40 20.9249 40 27C40 33.0751 35.0751 38 29 38H15" />
    <path d="M17 10L11 16L17 22" />
  </>
));

export const IpUpload = createIcon(() => (
  <>
    <path d="M6 24V38C6 39.6569 7.34315 41 9 41H39C40.6569 41 42 39.6569 42 38V24" />
    <path d="M33 16L24 7L15 16" />
    <path d="M24 32V7" />
  </>
));

export const IpDelete = createIcon(() => (
  <>
    <path d="M9 12H39" />
    <path d="M15 12V8H33V12" />
    <path d="M12 12L14 40H34L36 12" />
    <path d="M20 20V32" />
    <path d="M28 20V32" />
  </>
));

export const IpEdit = createIcon(() => (
  <>
    <path d="M11 40H37" />
    <path d="M29 8L37 16L19 34H11V26L29 8Z" />
  </>
));

export const IpLink = createIcon(() => (
  <>
    <path d="M20 28L28 20" />
    <path d="M19 17L24 12C27.3 8.7 32.7 8.7 36 12C39.3 15.3 39.3 20.7 36 24L31 29" />
    <path d="M29 31L24 36C20.7 39.3 15.3 39.3 12 36C8.7 32.7 8.7 27.3 12 24L17 19" />
  </>
));

export const IpCopy = createIcon(() => (
  <>
    <rect x="16" y="16" width="24" height="24" rx="4" />
    <path d="M32 16V10C32 8.89543 31.1046 8 30 8H10C8.89543 8 8 8.89543 8 10V30C8 31.1046 8.89543 32 10 32H16" />
  </>
));

export const IpShare = createIcon(() => (
  <>
    <circle cx="35" cy="11" r="5" />
    <circle cx="13" cy="24" r="5" />
    <circle cx="35" cy="37" r="5" />
    <path d="M17.5 21.5L30.5 13.5" />
    <path d="M17.5 26.5L30.5 34.5" />
  </>
));

export const IpExternal = createIcon(() => (
  <>
    <path d="M28 8H40V20" />
    <path d="M40 8L22 26" />
    <path d="M36 28V38C36 39.1046 35.1046 40 34 40H10C8.89543 40 8 39.1046 8 38V14C8 12.8954 8.89543 12 10 12H20" />
  </>
));

export const IpShield = createIcon(() => (
  <>
    <path d="M24 6L9 12V23C9 32.5 15.4 40.3 24 42C32.6 40.3 39 32.5 39 23V12L24 6Z" />
    <path d="M17 24L22 29L32 19" />
  </>
));

export const IpBookmark = createIcon((fill) => (
  <path
    d="M12 8C12 6.89543 12.8954 6 14 6H34C35.1046 6 36 6.89543 36 8V42L24 34L12 42V8Z"
    fill={fill}
  />
));

export const IpFileText = createIcon(() => (
  <>
    <path d="M10 6H30L38 14V42H10V6Z" />
    <path d="M17 20H31" />
    <path d="M17 28H31" />
    <path d="M17 35H25" />
  </>
));

export const IpLayers = createIcon(() => (
  <>
    <path d="M24 8L6 17L24 26L42 17L24 8Z" />
    <path d="M6 25L24 34L42 25" />
    <path d="M6 33L24 42L42 33" />
  </>
));

export const IpPeoples = createIcon(() => (
  <>
    <circle cx="19" cy="15" r="6" />
    <path d="M7 39C7 32.9249 12.3726 28 19 28C25.6274 28 31 32.9249 31 39" />
    <circle cx="33" cy="17" r="4.5" />
    <path d="M33 28C37.4183 28 41 31.5817 41 36" />
  </>
));

export const IpUserAdd = createIcon(() => (
  <>
    <circle cx="20" cy="14" r="7" />
    <path d="M8 39C8 32.3726 13.3726 27 20 27C23.5 27 26.6 28.5 28.8 30.8" />
    <path d="M35 28V40" />
    <path d="M29 34H41" />
  </>
));

export const IpHistory = createIcon(() => (
  <>
    <circle cx="24" cy="24" r="17" />
    <path d="M24 14V24L31 29" />
  </>
));

export const IpBookOpen = createIcon(() => (
  <>
    <path d="M24 12C20 9 13 8 7 10V36C13 34 20 35 24 38" />
    <path d="M24 12C28 9 35 8 41 10V36C35 34 28 35 24 38V12Z" />
  </>
));

export const IpApplication = createIcon(() => (
  <>
    <rect x="8" y="8" width="13" height="13" rx="3" />
    <rect x="27" y="8" width="13" height="13" rx="3" />
    <rect x="8" y="27" width="13" height="13" rx="3" />
    <rect x="27" y="27" width="13" height="13" rx="3" />
  </>
));

export const IpFlag = createIcon(() => (
  <>
    <path d="M10 42V8" />
    <path d="M10 10H36L31 19L36 28H10" />
  </>
));

export const IpShoppingBag = createIcon(() => (
  <>
    <path d="M9 15H39L36 41H12L9 15Z" />
    <path d="M17 15V12C17 8.68629 19.6863 6 23 6H25C28.3137 6 31 8.68629 31 12V15" />
  </>
));

export const IpLogIn = createIcon(() => (
  <>
    <path d="M24 8H38V40H24" />
    <path d="M8 24H30" />
    <path d="M22 16L30 24L22 32" />
  </>
));

export const IpMore = createIcon(() => (
  <>
    <circle cx="12" cy="24" r="2.5" fill="currentColor" stroke="none" />
    <circle cx="24" cy="24" r="2.5" fill="currentColor" stroke="none" />
    <circle cx="36" cy="24" r="2.5" fill="currentColor" stroke="none" />
  </>
));

export const IpImage = createIcon(() => (
  <>
    <rect x="6" y="8" width="36" height="32" rx="4" />
    <circle cx="16" cy="18" r="3" />
    <path d="M42 32L31 21L18 34L13 29L6 36" />
  </>
));
