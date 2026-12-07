"use client";

import { useState } from "react";
import { Loader2, Star } from "lucide-react";
import { cloudFetch } from "@/lib/cloud";

type Review = { id: string; nickname: string; rating: number; body: string; createdAt: string };
type OwnReview = { id: string; rating: number; body: string; status: string } | null;

export default function ProductReviews({
  productId, accountId, canReview, summary, reviews, myReview, onLogin, onNotice,
}: {
  productId: string;
  accountId: string | null;
  canReview: boolean;
  summary: { average: number; count: number };
  reviews: Review[];
  myReview: OwnReview;
  onLogin: () => void;
  onNotice: (message: string) => void;
}) {
  const [rating, setRating] = useState(myReview?.rating || 5);
  const [body, setBody] = useState(myReview?.body || "");
  const [own, setOwn] = useState<OwnReview>(myReview);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const submit = async () => {
    if (!accountId) { onLogin(); return; }
    if (!canReview) return;
    if (body.trim().length < 3) { setError("评价至少需要 3 个字。"); return; }
    setSaving(true);
    setError("");
    try {
      const response = await cloudFetch("/api/v1/store", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "review_submit", productId, rating, body: body.trim() }),
      });
      const result = await response.json().catch(() => null) as { data?: { review?: OwnReview }; error?: string } | null;
      if (!response.ok || !result?.data?.review) throw new Error(result?.error || "提交评价失败，请稍后重试");
      setOwn(result.data.review);
      onNotice("评价已提交，审核后会公开展示");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "提交评价失败，请稍后重试");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="store-detail-block store-reviews" aria-labelledby="store-reviews-title">
      <header className="store-reviews-head">
        <div><h2 id="store-reviews-title">购买评价</h2><p>{summary.count ? `${summary.average.toFixed(1)} 分 · ${summary.count} 条已审核评价` : "还没有公开评价"}</p></div>
        {summary.count > 0 && <span className="store-rating-summary"><Star size={14} fill="currentColor" />{summary.average.toFixed(1)}</span>}
      </header>

      {own && <div className="store-own-review"><small>你的评价 · {own.status === "visible" ? "已公开" : own.status === "hidden" ? "暂未公开" : "审核中"}</small><p>{"★".repeat(Math.max(1, Math.min(5, own.rating)))} · {own.body}</p></div>}

      {!own && canReview && <div className="store-review-form">
        <div className="store-rating-picker" role="group" aria-label="选择评分">
          {[1, 2, 3, 4, 5].map((value) => <button type="button" key={value} aria-label={`${value} 星`} aria-pressed={rating === value} className={rating >= value ? "selected" : ""} onClick={() => setRating(value)}><Star size={18} fill={rating >= value ? "currentColor" : "none"} /></button>)}
        </div>
        <textarea value={body} onChange={(event) => setBody(event.target.value)} maxLength={1000} rows={3} placeholder="分享真实的使用体验，至少 3 个字" />
        {error && <p role="alert" className="store-form-error">{error}</p>}
        <button type="button" disabled={saving || body.trim().length < 3} onClick={() => void submit()}>{saving ? <Loader2 size={15} className="spin" /> : null}提交评价</button>
      </div>}
      {!accountId && <p className="store-muted"><button type="button" className="store-inline-action" onClick={onLogin}>登录</button>后可评价已购买的商品。</p>}
      {accountId && !own && !canReview && <p className="store-muted">完成购买并收到商品后，可以提交一条真实评价。</p>}

      {reviews.length > 0 && <ul className="store-review-list">{reviews.map((review) => (
        <li key={review.id}><header><strong>{review.nickname}</strong><span>{"★".repeat(Math.max(1, Math.min(5, review.rating)))}</span></header><p>{review.body}</p><small>{new Date(review.createdAt).toLocaleDateString("zh-CN")}</small></li>
      ))}</ul>}
    </section>
  );
}
