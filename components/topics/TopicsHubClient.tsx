"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { goBack } from "@/lib/nav-history";
import { HeikaPageMotion } from "@/components/motion/HeikaMotion";
import { ArrowLeft, Bell, BellRing, Plus, Search, X } from "lucide-react";
import { cloudFetch, cloudRequest } from "@/lib/cloud";
import { formatTopicCount, topicHref, type TopicSummary } from "@/lib/topics";
import { TopicIcon } from "@/components/TopicIcon";
import "./topics.css";

type HubTab = "hot" | "followed" | "all";

export default function TopicsHubClient({ initialTopics }: { initialTopics: TopicSummary[] }) {
  const router = useRouter();
  const [topics, setTopics] = useState<TopicSummary[]>(initialTopics);
  const [tab, setTab] = useState<HubTab>("hot");
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);
  const [toast, setToast] = useState("");
  const [signedIn, setSignedIn] = useState<boolean | null>(null);

  const showToast = (message: string) => {
    setToast(message);
  };

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 2400);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Refresh follow state once on client mount (SSR runs without user session cookie forwarding).
  useEffect(() => {
    let alive = true;
    void cloudFetch("/api/v1/topics", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((payload) => {
        if (alive && Array.isArray(payload?.data)) setTopics(payload.data as TopicSummary[]);
      })
      .catch(() => {});

    void cloudFetch("/api/v1/topic-follows", { cache: "no-store" })
      .then(async (res) => {
        if (!alive) return;
        if (res.status === 401) {
          setSignedIn(false);
          return;
        }
        if (!res.ok) return;
        setSignedIn(true);
        const payload = await res.json();
        const followIds = new Set<number>(
          Array.isArray(payload?.data?.items)
            ? payload.data.items.map((item: { topic_id: number }) => Number(item.topic_id))
            : [],
        );
        setTopics((current) =>
          current.map((topic) => ({ ...topic, following: followIds.has(topic.id) })),
        );
      })
      .catch(() => {});

    return () => {
      alive = false;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().replace(/^#+/, "").toLocaleLowerCase("zh-CN");
    let list = topics.filter((topic) => !q || topic.name.toLocaleLowerCase("zh-CN").includes(q));
    if (tab === "followed") {
      list = list.filter((topic) => Boolean(topic.following));
    }
    const copy = [...list];
    if (tab === "hot") {
      copy.sort(
        (a, b) =>
          b.postCount - a.postCount ||
          (b.followerCount || 0) - (a.followerCount || 0) ||
          b.participantCount - a.participantCount ||
          a.id - b.id,
      );
    } else if (tab === "all") {
      copy.sort((a, b) => b.id - a.id);
    }
    return copy;
  }, [topics, query, tab]);

  const followedCount = useMemo(() => topics.filter((topic) => topic.following).length, [topics]);

  const toggleFollow = async (topic: TopicSummary) => {
    if (signedIn === false) {
      showToast("登录后可订阅话题");
      router.push("/?login=1");
      return;
    }
    const next = !topic.following;
    setBusyId(topic.id);
    setTopics((current) =>
      current.map((item) =>
        item.id === topic.id
          ? {
              ...item,
              following: next,
              followerCount: Math.max(0, (item.followerCount || 0) + (next ? 1 : -1)),
            }
          : item,
      ),
    );
    try {
      await cloudRequest("/api/v1/topic-follows", { topicId: topic.id, follow: next });
      setSignedIn(true);
      showToast(next ? `已订阅 #${topic.name}` : `已取消订阅 #${topic.name}`);
    } catch (error) {
      setTopics((current) =>
        current.map((item) =>
          item.id === topic.id
            ? {
                ...item,
                following: !next,
                followerCount: Math.max(0, (item.followerCount || 0) + (next ? -1 : 1)),
              }
            : item,
        ),
      );
      showToast(error instanceof Error ? error.message : "请先登录后再订阅");
    } finally {
      setBusyId(null);
    }
  };

  const createTopic = async () => {
    const clean = newName.trim().replace(/^#+/, "");
    if (clean.length < 2 || clean.length > 24) {
      showToast("话题名称需为 2–24 个字");
      return;
    }
    setCreating(true);
    try {
      const created = (await cloudRequest("/api/v1/topics", { name: clean })) as TopicSummary;
      setTopics((current) =>
        current.some((item) => item.id === created.id) ? current : [created, ...current],
      );
      setNewName("");
      setCreateOpen(false);
      showToast(`已创建 #${created.name}`);
      router.push(topicHref(created.name));
    } catch (error) {
      showToast(error instanceof Error ? error.message : "创建话题失败，请先登录");
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="hk-topic-shell">
      <header className="hk-topic-topbar">
        <div className="hk-topic-topbar-inner">
          <div className="hk-topic-nav-left">
            <button type="button" className="hk-topic-back" onClick={() => goBack(router, "/?tab=discover", { dir: "pop" })}>
              <ArrowLeft size={16} />
              <span>返回</span>
            </button>
            <span className="hk-topic-topbar-title">
              <TopicIcon name="" iconKey="brand" size="sm" variant="inline" />
              <span>话题广场</span>
            </span>
          </div>
          <div className="hk-topic-nav-right">
            <button
              type="button"
              className="hk-topic-btn hk-topic-btn--primary"
              onClick={() => setCreateOpen((open) => !open)}
            >
              {createOpen ? <X size={15} /> : <Plus size={15} />}
              <span>{createOpen ? "收起" : "新建话题"}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="hk-topic-container">
        <HeikaPageMotion variant="push">
        <section className="hk-topics-header">
          <div className="hk-topics-header-title">
            <TopicIcon name="" iconKey="brand" size="lg" variant="badge" />
            <div>
              <h1>话题</h1>
              <div className="hk-topic-stats" style={{ marginTop: 4 }}>
                <span><strong>{formatTopicCount(topics.length)}</strong> 个话题</span>
                {followedCount > 0 && <span><strong>{followedCount}</strong> 个已订阅</span>}
              </div>
            </div>
          </div>

          <label className="hk-topics-search" aria-label="搜索话题">
            <Search size={15} />
            <input
              type="search"
              placeholder="搜索话题"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
        </section>

        {createOpen && (
          <form
            className="hk-topics-create-bar"
            onSubmit={(event) => {
              event.preventDefault();
              void createTopic();
            }}
          >
            <input
              type="text"
              placeholder="输入新话题名称（2–24 字）"
              value={newName}
              maxLength={24}
              onChange={(event) => setNewName(event.target.value)}
              autoFocus
            />
            <button type="submit" className="hk-topic-btn hk-topic-btn--primary" disabled={creating}>
              {creating ? "创建中…" : "创建并进入"}
            </button>
          </form>
        )}

        <div className="hk-topic-toolbar" style={{ paddingTop: 0 }}>
          <div className="hk-topic-tabs" role="tablist" aria-label="话题筛选">
            <button
              type="button"
              role="tab"
              aria-selected={tab === "hot"}
              className={`hk-topic-tab${tab === "hot" ? " is-active" : ""}`}
              onClick={() => setTab("hot")}
            >
              热门
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "followed"}
              className={`hk-topic-tab${tab === "followed" ? " is-active" : ""}`}
              onClick={() => setTab("followed")}
            >
              已订阅{followedCount > 0 ? ` ${followedCount}` : ""}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "all"}
              className={`hk-topic-tab${tab === "all" ? " is-active" : ""}`}
              onClick={() => setTab("all")}
            >
              最新
            </button>
          </div>
        </div>

        {filtered.length ? (
          <div className="hk-topics-grid">
            {filtered.map((topic) => (
              <div key={topic.id} className="hk-topic-hub-card">
                <Link href={topicHref(topic.name)} className="hk-topic-hub-link">
                  <TopicIcon name={topic.name} iconKey={topic.iconKey} size="md" variant="badge" />
                  <span className="hk-topic-hub-copy">
                    <strong>{topic.name}</strong>
                    <small>
                      {formatTopicCount(topic.postCount)} 篇
                      {(topic.followerCount || 0) > 0 ? ` · ${formatTopicCount(topic.followerCount || 0)} 订阅` : ""}
                    </small>
                  </span>
                </Link>
                <button
                  type="button"
                  className={`hk-topic-btn${topic.following ? "" : " hk-topic-btn--primary"}`}
                  style={{ height: 32, padding: "0 10px", fontSize: 12 }}
                  aria-pressed={Boolean(topic.following)}
                  disabled={busyId === topic.id}
                  onClick={() => void toggleFollow(topic)}
                >
                  {topic.following ? <BellRing size={13} /> : <Bell size={13} />}
                  <span>{topic.following ? "已订阅" : "订阅"}</span>
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="hk-topic-empty">
            <TopicIcon name="" iconKey="brand" size="lg" variant="badge" />
            <span>
              {tab === "followed" ? "还没有订阅任何话题" : "没有找到匹配的话题"}
            </span>
            {query.trim() && (
              <button
                type="button"
                className="hk-topic-btn hk-topic-btn--primary"
                onClick={() => {
                  setNewName(query.trim().replace(/^#+/, ""));
                  setCreateOpen(true);
                }}
              >
                <Plus size={14} />
                <span>创建「{query.trim().replace(/^#+/, "")}」</span>
              </button>
            )}
          </div>
        )}
        </HeikaPageMotion>
      </main>

      {toast && (
        <div className="hk-topic-toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}
