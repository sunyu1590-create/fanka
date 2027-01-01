"use client";

import { Fragment, type MouseEvent, type ReactNode } from "react";
import Link from "next/link";
import { FileText, Link2, Package } from "lucide-react";
import { parseCommentSegments, type CommentSegment } from "@/lib/comment-tokens";
import { guardedExternalHref } from "@/lib/safety-prefs-client";
import "./comment-inline.css";

export type CommentNavSegment = Extract<CommentSegment, { type: "post" | "app" | "link" }>;

export type CommentInlineTextProps = {
  text: string;
  onNavigate?: (href: string, segment: CommentNavSegment) => boolean | void;
  className?: string;
};

const MENTION_RE = /(@[\u4e00-\u9fa5A-Za-z0-9_-]{1,20})/g;
const MENTION_FULL_RE = /^@[\u4e00-\u9fa5A-Za-z0-9_-]{1,20}$/;

function renderMentions(text: string, keyPrefix: string): ReactNode {
  if (!text || !text.includes("@")) return text;
  const parts = text.split(MENTION_RE);
  return parts.map((part, index) => (
    MENTION_FULL_RE.test(part)
      ? <span className="comment-mention" key={`${keyPrefix}-m-${index}`}>{part}</span>
      : <Fragment key={`${keyPrefix}-t-${index}`}>{part}</Fragment>
  ));
}

export default function CommentInlineText({ text, onNavigate, className }: CommentInlineTextProps) {
  if (!text) return null;
  const segments = parseCommentSegments(text);

  const handleInternalClick = (event: MouseEvent<HTMLAnchorElement>, href: string, segment: CommentNavSegment) => {
    event.stopPropagation();
    if (onNavigate?.(href, segment) === true) {
      event.preventDefault();
    }
  };

  const content = segments.map((segment, index) => {
    if (segment.type === "text") {
      return (
        <Fragment key={`seg-${index}`}>
          {renderMentions(segment.text, `seg-${index}`)}
        </Fragment>
      );
    }

    if (segment.type === "post") {
      return (
        <Link
          key={`seg-post-${index}`}
          href={segment.href}
          className="cmt-pill cmt-pill-post"
          title={segment.title}
          onClick={(event) => handleInternalClick(event, segment.href, segment)}
        >
          <FileText size={11} className="cmt-pill-icon" aria-hidden="true" />
          <span className="cmt-pill-label">{segment.title}</span>
        </Link>
      );
    }

    if (segment.type === "app") {
      return (
        <Link
          key={`seg-app-${index}`}
          href={segment.href}
          className="cmt-pill cmt-pill-app"
          title={segment.name}
          onClick={(event) => handleInternalClick(event, segment.href, segment)}
        >
          <Package size={11} className="cmt-pill-icon" aria-hidden="true" />
          <span className="cmt-pill-label">{segment.name}</span>
        </Link>
      );
    }

    if (segment.isInternal) {
      return (
        <Link
          key={`seg-link-${index}`}
          href={segment.url}
          className="cmt-pill cmt-pill-link"
          title={segment.raw}
          onClick={(event) => handleInternalClick(event, segment.url, segment)}
        >
          <Link2 size={11} className="cmt-pill-icon" aria-hidden="true" />
          <span className="cmt-pill-label">{segment.label}</span>
        </Link>
      );
    }

    return (
      <a
        key={`seg-ext-${index}`}
        href={guardedExternalHref(segment.url)}
        target="_blank"
        rel="noreferrer noopener"
        className="cmt-pill cmt-pill-link"
        title={segment.raw}
        onClick={(event) => event.stopPropagation()}
      >
        <Link2 size={11} className="cmt-pill-icon" aria-hidden="true" />
        <span className="cmt-pill-label">{segment.label}</span>
      </a>
    );
  });

  if (className) {
    return <span className={`cmt-inline-text ${className}`}>{content}</span>;
  }
  return <>{content}</>;
}
