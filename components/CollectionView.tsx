"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownUp, Image, BookOpen, Bookmark, Check, ChevronDown, ChevronUp, Layers, LayoutGrid, List, ListOrdered, Loader2, MoreHorizontal, Pencil, Plus, Share2, ShieldCheck, Trash2, X } from "lucide-react";
import { cloudRequest, publicRequest } from "@/lib/cloud";
import { confirmInApp } from "@/lib/in-app-dialog";
import ChoiceSelect from "./ChoiceSelect";
import SharePanel, { type SharePayload } from "./SharePanel";
import SeriesUrgeBar from "./growth/SeriesUrgeBar";

type Chapter = { id: string; clientId: number; title: string; excerpt: string; image: string | null; status: string; chapter: number; date: string; read?: boolean };
type Series = {
  id: string; creatorId: string; title: string; description: string; coverUrl: string | null;
  kind: "serial" | "tutorial" | "resource"; channel: "community" | "ai"; categoryId: number | null;
  status: "ongoing" | "completed"; reviewStatus: "pending" | "approved" | "rejected"; reviewNote: string | null;
  isPublic: boolean; pendingPublic: Record<string, unknown> | null;
  creator: { id: string; nickname: string; avatarUrl: string | null } | null;
  chapters: Chapter[]; publishedCount: number; followCount: number;
  following: boolean; notify: boolean; progressPostId: string | null; isOwner: boolean;
  readCount: number; progressPercent: number; nextChapterId: string | null; lastReadAt: string | null;
};
type OwnPost = { id: number; cloudId?: string; title: string; seriesId?: string };
type Props = {
  id: string;
  accountId: string | null;
  ownPosts?: OwnPost[];
  onBack: () => void;
  onOpenChapter: (chapter: Chapter) => void;
  onLogin: () => void;
  onNotice: (message: string) => void;
  onChanged?: () => void;
};

const KIND_LABEL: Record<string, string> = { serial: "连载", tutorial: "教程", resource: "资源" };

export default function CollectionView({ id, accountId, ownPosts = [], onBack, onOpenChapter, onLogin, onNotice, onChanged }: Props) {
  const [series, setSeries] = useState<Series | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"read" | "manage">("read");
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ title: "", description: "", coverUrl: "", kind: "serial", status: "ongoing" });
  const [tocOrder, setTocOrder] = useState<"asc" | "desc">("asc");
  const [tocLimit, setTocLimit] = useState(12);
  const [tocView, setTocView] = useState<"feed" | "list">("feed");
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("heika-collection-toc-view");
      if (saved === "list" || saved === "feed") setTocView(saved);
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    if (!moreOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (moreRef.current && !moreRef.current.contains(event.target as Node)) {
        setMoreOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMoreOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [moreOpen]);

  const changeTocView = (next: "feed" | "list") => {
    setTocView(next);
    try {
      window.localStorage.setItem("heika-collection-toc-view", next);
    } catch {
      // ignore storage errors
    }
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await publicRequest<Series>(`/api/v1/series?id=${encodeURIComponent(id)}`);
      if (!data) throw new Error("合集不存在或暂不可见");
      setSeries(data);
      setForm({ title: data.title, description: data.description, coverUrl: data.coverUrl || "", kind: data.kind, status: data.status });
    } catch (e) {
      setError(e instanceof Error ? e.message : "合集加载失败");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { void load(); }, [load]);

  const chapters = useMemo(() => series?.chapters || [], [series]);

  const toggleFollow = async () => {
    if (!accountId) { onLogin(); return; }
    if (!series || busy) return;
    setBusy(true);
    try {
      await cloudRequest("/api/v1/series", { action: "follow", id: series.id, value: !series.following });
      setSeries({ ...series, following: !series.following, followCount: series.followCount + (series.following ? -1 : 1) });
    } catch (e) {
      onNotice(e instanceof Error ? e.message : "操作失败");
    } finally {
      setBusy(false);
    }
  };

  const sharePayload: SharePayload | null = useMemo(() => {
    if (!series) return null;
    const url = typeof window !== "undefined" ? `${window.location.origin}${window.location.pathname}?series=${series.id}` : `https://heika.cloud/?series=${series.id}`;
    const blurb = (series.description || `${KIND_LABEL[series.kind] || "合集"} · ${series.publishedCount} 章`).slice(0, 80);
    return {
      title: series.title,
      blurb,
      url,
      text: `${series.title}\n${blurb}\n${url}`,
      cover: series.coverUrl || undefined,
      author: series.creator?.nickname || "黑卡创作者",
      source: `黑卡 HEIKA · ${KIND_LABEL[series.kind] || "合集"}`,
    };
  }, [series]);

  const share = () => {
    if (!series) return;
    setShareOpen(true);
  };

  const save = async () => {
    if (!series || busy) return;
    setBusy(true);
    try {
      await cloudRequest("/api/v1/series", {
        id: series.id,
        title: form.title.trim(),
        description: form.description.trim(),
        coverUrl: form.coverUrl.trim() || undefined,
        kind: form.kind,
        status: form.status,
      });
      await load();
      onChanged?.();
      onNotice("合集资料已保存，已即时生效");
    } catch (e) {
      onNotice(e instanceof Error ? e.message : "保存失败");
    } finally {
      setBusy(false);
    }
  };

  const addPosts = async (postIds: string[]) => {
    if (!series || !postIds.length) return;
    setBusy(true);
    try {
      await cloudRequest("/api/v1/series", { action: "add_items", id: series.id, postIds });
      setAdding(false);
      await load();
      onChanged?.();
      onNotice(`已加入 ${postIds.length} 篇作品`);
    } catch (e) {
      onNotice(e instanceof Error ? e.message : "加入失败");
    } finally {
      setBusy(false);
    }
  };

  const removeChapter = async (chapter: Chapter) => {
    if (!series) return;
    const confirmed = await confirmInApp(`将《${chapter.title}》移出合集？作品本身不会被删除。`, { title: "移出合集", confirmLabel: "移出" });
    if (!confirmed) return;
    setBusy(true);
    try {
      await cloudRequest("/api/v1/series", { action: "remove_item", id: series.id, postId: chapter.id });
      await load();
      onChanged?.();
      onNotice("已移出合集，作品保留");
    } catch (e) {
      onNotice(e instanceof Error ? e.message : "移出失败");
    } finally {
      setBusy(false);
    }
  };

  const move = async (index: number, direction: -1 | 1) => {
    if (!series) return;
    const next = [...chapters];
    const target = index + direction;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    setSeries({ ...series, chapters: next.map((chapter, position) => ({ ...chapter, chapter: position + 1 })) });
    try {
      await cloudRequest("/api/v1/series", { action: "reorder", id: series.id, postIds: next.map((chapter) => chapter.id) });
    } catch (e) {
      onNotice(e instanceof Error ? e.message : "排序未保存");
      void load();
    }
  };

  const removeSeries = async () => {
    if (!series) return;
    const confirmed = await confirmInApp("合集会被删除，其中作品会保留为独立作品。", { title: "删除合集", confirmLabel: "删除合集", danger: true });
    if (!confirmed) return;
    setBusy(true);
    try {
      await cloudRequest("/api/v1/series", { action: "delete", id: series.id });
      onChanged?.();
      onBack();
    } catch (e) {
      onNotice(e instanceof Error ? e.message : "删除失败");
    } finally {
      setBusy(false);
    }
  };

  const candidates = useMemo(() => ownPosts.filter((post) => post.seriesId !== id), [ownPosts, id]);

  if (loading) return <section className="page collection-page"><button className="back settings-back" type="button" onClick={onBack}><span aria-hidden="true">‹</span> 返回</button><div className="collection-empty"><Loader2 size={18} className="spin"/> 正在加载合集…</div></section>;
  if (error || !series) return <section className="page collection-page"><button className="back settings-back" type="button" onClick={onBack}><span aria-hidden="true">‹</span> 返回</button><div className="collection-empty">{error || "合集不存在"}</div></section>;

  /* ---------------- 作者管理：资料 / 章节 / 审核 三个分组，与阅读页分开 ---------------- */
  if (mode === "manage") {
    return <section className="page collection-page collection-manage-page">
      <button className="back settings-back" type="button" onClick={() => setMode("read")}><span aria-hidden="true">‹</span> 返回合集</button>
      <div className="collection-manage-title"><h1>管理合集</h1><p>阅读页只负责阅读，资料与章节集中在这里。</p></div>

      <section className="collection-manage-group" aria-labelledby="manage-profile-title">
        <div className="collection-manage-head"><h2 id="manage-profile-title">合集资料</h2></div>
        <div className="collection-edit-form">
          <label><span>合集名称</span><input value={form.title} maxLength={48} onChange={(event) => setForm({ ...form, title: event.target.value })}/></label>
          <label><span>简介</span><textarea value={form.description} maxLength={240} rows={3} onChange={(event) => setForm({ ...form, description: event.target.value })}/></label>
          <label><span>封面地址</span><input value={form.coverUrl} placeholder="https://…（可选）" onChange={(event) => setForm({ ...form, coverUrl: event.target.value })}/></label>
          <div className="collection-cover-entry"><a className="collection-ghost" href={`/series/${series.id}/cover`}><Image size={15} />打开封面编辑器</a><small>支持自动生成、官方模板、上传图片与作品图片</small></div>
          <div className="collection-edit-row">
            <label><span>类型</span><ChoiceSelect label="合集类型" value={form.kind} onChange={(value) => setForm({ ...form, kind: value })} options={[{value:"serial",label:"连载"},{value:"tutorial",label:"教程"},{value:"resource",label:"资源"}]}/></label>
            <label><span>状态</span><ChoiceSelect label="连载状态" value={form.status} onChange={(value) => setForm({ ...form, status: value })} options={[{value:"ongoing",label:"连载中"},{value:"completed",label:"已完结"}]}/></label>
          </div>
          <div className="collection-edit-actions"><button type="button" className="collection-primary" disabled={busy || form.title.trim().length < 2} onClick={() => void save()}><Check size={14}/>{busy ? "保存中…" : "保存资料"}</button></div>
        </div>
      </section>

      <section className="collection-manage-group" aria-labelledby="manage-chapter-title">
        <div className="collection-manage-head"><h2 id="manage-chapter-title">章节管理</h2><span>{chapters.length} 章</span></div>
        {chapters.length ? <ol className="collection-chapter-list collection-chapter-list-manage">
          {chapters.map((chapter, index) => <li key={chapter.id} className={series.progressPostId === chapter.id ? "is-progress" : ""}>
            <button type="button" className="collection-chapter-open" onClick={() => { if (chapter.status === "published") { void cloudRequest("/api/v1/series", { action: "progress", id: series.id, postId: chapter.id }).catch(() => {}); setMode("read"); onOpenChapter(chapter); } }}>
              <span className="collection-chapter-index">{String(chapter.chapter).padStart(2, "0")}</span>
              <span className="collection-chapter-copy"><strong>{chapter.title}</strong>{chapter.excerpt && <small>{chapter.excerpt}</small>}<i>{chapter.date}{chapter.status !== "published" ? ` · ${chapter.status === "draft" ? "草稿" : "审核中"}` : ""}</i></span>
            </button>
            <span className="collection-chapter-tools">
              <button type="button" aria-label="上移" disabled={index === 0} onClick={() => void move(index, -1)}><ChevronUp size={14}/></button>
              <button type="button" aria-label="下移" disabled={index === chapters.length - 1} onClick={() => void move(index, 1)}><ChevronDown size={14}/></button>
              <button type="button" aria-label="移出合集" onClick={() => void removeChapter(chapter)}><X size={14}/></button>
            </span>
          </li>)}
        </ol> : <div className="collection-empty"><Layers size={18}/> 合集还没有章节，先添加一篇已有作品。</div>}
        <button type="button" className="collection-ghost collection-add-first" onClick={() => setAdding(true)}><Plus size={15}/>添加已有作品</button>
      </section>

      <section className="collection-manage-group" aria-labelledby="manage-review-title">
        <div className="collection-manage-head"><h2 id="manage-review-title"><ShieldCheck size={15}/>上架状态</h2></div>
        <div className="collection-review-state is-approved">
          <strong>已上架</strong>
          <small>合集创建与资料修改都不需要审核，保存后立即对外生效。</small>
        </div>
      </section>

      <section className="collection-manage-group is-danger" aria-labelledby="manage-danger-title">
        <div className="collection-manage-head"><h2 id="manage-danger-title">删除合集</h2></div>
        <p className="collection-danger-note">删除后合集不可恢复，其中作品会保留为独立作品，不会被删除。</p>
        <button type="button" className="collection-danger-button" disabled={busy} onClick={() => void removeSeries()}><Trash2 size={14}/>删除合集</button>
      </section>

      {adding && <div className="collection-picker" role="dialog" aria-label="选择要加入合集的作品">
        <div className="collection-picker-head"><strong>选择作品</strong><button type="button" aria-label="关闭" onClick={() => setAdding(false)}><X size={16}/></button></div>
        <p>从你已发布或草稿中的作品里挑选，可多选。</p>
        <div className="collection-picker-list">
          {candidates.length ? candidates.map((post) => {
            const key = post.cloudId || String(post.id);
            return <label key={key}><input type="checkbox" value={key}/><span>{post.title}</span></label>;
          }) : <p className="collection-empty">没有可加入的作品，先去发布一篇。</p>}
        </div>
        <div className="collection-picker-actions">
          <button type="button" className="collection-ghost" onClick={() => setAdding(false)}>取消</button>
          <button type="button" className="collection-primary" disabled={busy} onClick={(event) => {
            const inputs = (event.currentTarget.closest(".collection-picker") as HTMLElement)?.querySelectorAll<HTMLInputElement>('input[type="checkbox"]:checked');
            const ids = inputs ? Array.from(inputs).map((input) => input.value) : [];
            if (!ids.length) { onNotice("请先选择作品"); return; }
            void addPosts(ids);
          }}><Check size={14}/>加入合集</button>
        </div>
      </div>}
    </section>;
  }

  /* ---------------- 阅读页：数字书籍式封面 / 进度 / 目录 ---------------- */
  const publishedChapters = chapters.filter((chapter) => chapter.status === "published");
  const sortedChapters = tocOrder === "asc" ? publishedChapters : [...publishedChapters].reverse();
  const visibleChapters = sortedChapters.slice(0, tocLimit);
  const nextChapter = series.nextChapterId
    ? publishedChapters.find((chapter) => chapter.id === series.nextChapterId) || null
    : publishedChapters.find((chapter) => !chapter.read) || publishedChapters[0] || null;
  const lastRead = publishedChapters.find((chapter) => chapter.id === series.progressPostId) || null;
  const readCount = series.readCount || 0;
  const percent = series.progressPercent || 0;

  const openChapter = (chapter: Chapter) => {
    if (chapter.status !== "published") return;
    onOpenChapter(chapter);
  };

  return <section className="page collection-page collection-book">
    <button className="back settings-back" type="button" onClick={onBack}><span aria-hidden="true">‹</span> 返回</button>

    <header className={`book-hero${series.coverUrl ? " has-cover" : ""}`}>
      <div className={`book-cover ${series.coverUrl ? "has-image" : `series-cover-art tone-${series.id.charCodeAt(0) % 5}`}`}>
        {series.coverUrl
          ? <img src={series.coverUrl} alt="" loading="eager" decoding="async" />
          : <>
            <em>{KIND_LABEL[series.kind] || "合集"}</em>
            <strong>{series.title}</strong>
            <i>{series.creator?.nickname || "HEIKA"}</i>
          </>}
      </div>
      <div className="book-copy">
        <div className="book-eyebrow">
          <span>{KIND_LABEL[series.kind] || "连载"}</span>
          <span>{series.status === "completed" ? "已完结" : "连载中"}</span>
          <span>{series.publishedCount} 篇</span>
        </div>
        <h1>{series.title}</h1>
        {series.description && <p>{series.description}</p>}
        <div className="book-author">
          {series.creator?.avatarUrl
            ? <img src={series.creator.avatarUrl} alt="" loading="lazy" />
            : <span className="book-avatar-fallback">{(series.creator?.nickname || "创").slice(0, 1)}</span>}
          <span>{series.creator?.nickname || "创作者"}</span>
          <i>·</i>
          <span>{series.followCount} 人收藏</span>
        </div>
        <div className="book-progress" aria-label={`阅读进度 ${percent}%`}>
          <div className="book-progress-head"><span>{readCount ? `已读 ${readCount} / ${series.publishedCount} 篇` : "还没开始读"}</span><b>{percent}%</b></div>
          <span className="book-progress-track"><i style={{ width: `${percent}%` }} /></span>
          {lastRead && <small>上次读到：{lastRead.title}</small>}
        </div>
      </div>
    </header>

    <div className="book-actions">
      {nextChapter && <button type="button" className="collection-primary book-primary" onClick={() => openChapter(nextChapter)}>
        <BookOpen size={16} />{readCount ? "继续阅读" : "开始阅读"}
      </button>}
      <button type="button" className={`collection-ghost book-follow-btn${series.following ? " active" : ""}`} onClick={() => void toggleFollow()} disabled={busy}>
        <Bookmark size={15} fill={series.following ? "currentColor" : "none"} />{series.following ? "已收藏" : "收藏"}
      </button>
      <div className="book-more-wrap" ref={moreRef}>
        <button
          type="button"
          className={`collection-ghost book-more-trigger${moreOpen ? " active" : ""}`}
          aria-label="更多操作"
          aria-expanded={moreOpen}
          aria-haspopup="menu"
          onClick={() => setMoreOpen((open) => !open)}
        >
          <MoreHorizontal size={18} />
        </button>
        {moreOpen && (
          <div className="book-more-menu" role="menu" aria-label="合集更多操作">
            <button type="button" role="menuitem" onClick={() => { setMoreOpen(false); void share(); }}>
              <Share2 size={15} />
              <span>分享合集</span>
            </button>
            {series.isOwner && (
              <>
                <span className="book-more-divider" aria-hidden="true" />
                <button type="button" role="menuitem" onClick={() => { setMoreOpen(false); setMode("manage"); }}>
                  <Pencil size={15} />
                  <span>管理章节与信息</span>
                </button>
                <a role="menuitem" href={`/series/${series.id}/cover`} onClick={() => setMoreOpen(false)}>
                  <Image size={15} />
                  <span>自定义封面</span>
                </a>
              </>
            )}
          </div>
        )}
      </div>
    </div>

    {series.following && <label className="collection-notify">
      <input type="checkbox" checked={series.notify} disabled={busy} onChange={(event) => {
        const next = event.target.checked;
        setSeries({ ...series, notify: next });
        void cloudRequest("/api/v1/series", { action: "notify", id: series.id, notify: next })
          .then(() => onNotice(next ? "已开启更新提醒" : "已关闭更新提醒"))
          .catch((error) => { setSeries({ ...series, notify: !next }); onNotice(error instanceof Error ? error.message : "设置失败"); });
      }} />
      <span>有新章节时提醒我</span>
    </label>}

    {(series.isPublic && series.reviewStatus === "approved") || series.isOwner ? (
      <SeriesUrgeBar
        seriesId={series.id}
        accountId={accountId}
        onLogin={onLogin}
        onNotice={onNotice}
      />
    ) : null}

    <section className="book-toc">
      <div className="book-toc-head">
        <div><h2><ListOrdered size={16} /> 目录</h2><small>{series.publishedCount} 篇 · {readCount} 篇已读</small></div>
        <div className="book-toc-controls">
          <div className="book-view-toggle" role="group" aria-label="目录视图模式">
            <button type="button" className={tocView === "feed" ? "active" : ""} aria-pressed={tocView === "feed"} aria-label="信息流模式" onClick={() => changeTocView("feed")}>
              <LayoutGrid size={13} />
              <span>信息流</span>
            </button>
            <button type="button" className={tocView === "list" ? "active" : ""} aria-pressed={tocView === "list"} aria-label="列表模式" onClick={() => changeTocView("list")}>
              <List size={13} />
              <span>列表</span>
            </button>
          </div>
          <button type="button" className="book-order" onClick={() => setTocOrder((current) => current === "asc" ? "desc" : "asc")}>
            <ArrowDownUp size={13} />{tocOrder === "asc" ? "正序" : "倒序"}
          </button>
        </div>
      </div>
      {publishedChapters.length ? <>
        {tocView === "feed" ? (
          <ol className="book-chapters-feed">
            {visibleChapters.map((chapter) => {
              const absoluteIndex = publishedChapters.findIndex((item) => item.id === chapter.id) + 1;
              const isCurrent = series.progressPostId === chapter.id;
              return (
                <li key={chapter.id} className={`${chapter.read ? "is-read" : ""}${isCurrent ? " is-current" : ""}`}>
                  <button type="button" className={`book-feed-card${chapter.image ? " has-media" : ""}`} onClick={() => openChapter(chapter)}>
                    {chapter.image && (
                      <span className="book-feed-media">
                        <img src={chapter.image} alt="" loading="lazy" decoding="async" />
                      </span>
                    )}
                    <span className="book-feed-body">
                      <span className="book-feed-meta">
                        <span className="book-chapter-index">#{String(absoluteIndex).padStart(2, "0")}</span>
                        {chapter.date && <small>{chapter.date}</small>}
                        {chapter.read ? <span className="book-chapter-state is-read"><Check size={11} />已读</span>
                          : isCurrent ? <span className="book-chapter-state is-current">正在读</span>
                            : chapter.status === "published" ? null : <span className="book-chapter-state">未发布</span>}
                      </span>
                      <strong>{chapter.title}</strong>
                      {chapter.excerpt && <p>{chapter.excerpt}</p>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        ) : (
          <ol className="book-chapters">
            {visibleChapters.map((chapter) => {
              const absoluteIndex = publishedChapters.findIndex((item) => item.id === chapter.id) + 1;
              const isCurrent = series.progressPostId === chapter.id;
              return <li key={chapter.id} className={`${chapter.read ? "is-read" : ""}${isCurrent ? " is-current" : ""}`}>
                <button type="button" className="book-chapter" onClick={() => openChapter(chapter)}>
                  <span className="book-chapter-index">{String(absoluteIndex).padStart(2, "0")}</span>
                  <span className="book-chapter-copy">
                    <strong>{chapter.title}</strong>
                    <small>{chapter.date}{chapter.excerpt ? ` · ${chapter.excerpt}` : ""}</small>
                  </span>
                  {chapter.read ? <span className="book-chapter-state is-read"><Check size={12} />已读</span>
                    : isCurrent ? <span className="book-chapter-state is-current">正在读</span>
                      : chapter.status === "published" ? null : <span className="book-chapter-state">未发布</span>}
                </button>
              </li>;
            })}
          </ol>
        )}
        {sortedChapters.length > visibleChapters.length && <button type="button" className="book-more" onClick={() => setTocLimit((current) => current + 20)}>展开更多（还有 {sortedChapters.length - visibleChapters.length} 篇）</button>}
      </> : <div className="collection-empty"><Layers size={18} /> 合集还没有章节{series.isOwner ? "，去「更多 → 管理章节与信息」里添加已有作品。" : "。"}</div>}
      {chapters.length > publishedChapters.length && <p className="book-toc-note">另有 {chapters.length - publishedChapters.length} 篇未发布的章节，仅作者可见。</p>}
    </section>
    <SharePanel
      open={shareOpen}
      payload={sharePayload}
      clientId={accountId}
      target={series ? { type: "series", id: series.id } : null}
      onClose={() => setShareOpen(false)}
      onNotice={onNotice}
    />
  </section>;
}
