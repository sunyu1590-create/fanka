"use client";

import type { CSSProperties } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BadgeCheck,
  Bookmark,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Code2,
  Compass,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Filter,
  Flag,
  Globe,
  History,
  Home,
  Image as LucideImage,
  Layers,
  LayoutGrid,
  Link2,
  List,
  LogIn,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Search,
  Share2,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Star,
  Trash2,
  Undo2,
  Upload,
  User,
  UserPlus,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";

export type IconParkProps = {
  size?: number;
  strokeWidth?: number;
  color?: string;
  fill?: string;
  className?: string;
  style?: CSSProperties;
};

function wrapLucide(Icon: LucideIcon, defaultStrokeWidth = 1.85) {
  return function WrappedLucideIcon({
    size = 18,
    strokeWidth,
    color = "currentColor",
    fill = "none",
    className,
    style,
  }: IconParkProps) {
    // Normalize legacy 48px-scale strokeWidth values to Lucide 24px scale.
    const resolvedStroke =
      typeof strokeWidth === "number"
        ? strokeWidth > 2.5
          ? defaultStrokeWidth
          : strokeWidth
        : defaultStrokeWidth;

    return (
      <Icon
        size={size}
        strokeWidth={resolvedStroke}
        color={color}
        fill={fill}
        className={className}
        style={{ display: "inline-block", flexShrink: 0, ...style }}
        aria-hidden="true"
      />
    );
  };
}

export const IpHome = wrapLucide(Home);
export const IpCompass = wrapLucide(Compass);
export const IpDownload = wrapLucide(Download);
export const IpUser = wrapLucide(User);
export const IpSearch = wrapLucide(Search);
export const IpSettingConfig = wrapLucide(SlidersHorizontal);
export const IpFilter = wrapLucide(Filter);
export const IpPlus = wrapLucide(Plus);
export const IpClose = wrapLucide(X);
export const IpArrowLeft = wrapLucide(ArrowLeft);
export const IpArrowRight = wrapLucide(ArrowRight);
export const IpArrowUp = wrapLucide(ArrowUp);
export const IpArrowDown = wrapLucide(ArrowDown);
export const IpChevronLeft = wrapLucide(ChevronLeft);
export const IpChevronRight = wrapLucide(ChevronRight);
export const IpChevronUp = wrapLucide(ChevronUp);
export const IpChevronDown = wrapLucide(ChevronDown);
export const IpCheck = wrapLucide(Check);
export const IpCheckOne = wrapLucide(CheckCircle2);
export const IpCertified = wrapLucide(BadgeCheck);
export const IpSparkles = wrapLucide(Sparkles);
export const IpStar = wrapLucide(Star);
export const IpCode = wrapLucide(Code2);
export const IpEarth = wrapLucide(Globe);
export const IpPreviewOpen = wrapLucide(Eye);
export const IpPreviewClose = wrapLucide(EyeOff);
export const IpSave = wrapLucide(Save);
export const IpRefresh = wrapLucide(RefreshCw);
export const IpUndo = wrapLucide(Undo2);
export const IpUpload = wrapLucide(Upload);
export const IpDelete = wrapLucide(Trash2);
export const IpEdit = wrapLucide(Pencil);
export const IpLink = wrapLucide(Link2);
export const IpCopy = wrapLucide(Copy);
export const IpShare = wrapLucide(Share2);
export const IpExternal = wrapLucide(ExternalLink);
export const IpShield = wrapLucide(ShieldCheck);
export const IpBookmark = wrapLucide(Bookmark);
export const IpFileText = wrapLucide(FileText);
export const IpLayers = wrapLucide(Layers);
export const IpPeoples = wrapLucide(Users);
export const IpUserAdd = wrapLucide(UserPlus);
export const IpHistory = wrapLucide(History);
export const IpBookOpen = wrapLucide(BookOpen);
export const IpApplication = wrapLucide(LayoutGrid);
export const IpList = wrapLucide(List);
export const IpFlag = wrapLucide(Flag);
export const IpShoppingBag = wrapLucide(ShoppingBag);
export const IpLogIn = wrapLucide(LogIn);
export const IpMore = wrapLucide(MoreHorizontal);
export const IpImage = wrapLucide(LucideImage);
