"use client";

import { useEffect, useState } from "react";
import { BellRing, Check, Sparkles } from "lucide-react";
import { cloudFetch, cloudRequest } from "@/lib/cloud";

export default function SeriesUrgeBar({
  seriesId,
  accountId,
  onLogin,
  onNotice,
}: {
  seriesId: string;
  accountId: string | null;
  onLogin: () => void;
  onNotice: (message: string) => void;
}) {
  const [totalUrges, setTotalUrges] = useState(0);
  const [urgedToday, setUrgedToday] = useState(false);
  const [isOwner, setIsOwner] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [pulse, setPulse] = useState(false);

  useEffect(() => {
    let alive = true;
    setLoaded(false);
    void cloudFetch(`/api/v1/series/${encodeURIComponent(seriesId)}/urge`, { cache: "no-store" })
      .then((res) => res.json())
      .then((json) => {
        if (!alive || !json.data) return;
        setTotalUrges(Number(json.data.totalUrges || 0));
        setUrgedToday(Boolean(json.data.urgedToday));
        setIsOwner(Boolean(json.data.isOwner));
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setLoaded(true);
      });
    return () => {
      alive = false;
    };
  }, [seriesId, accountId]);

  const urge = async () => {
    if (!accountId) {
      onLogin();
      return;
    }
    if (busy || urgedToday || isOwner) return;
    setBusy(true);
    try {
      const res = (await cloudRequest(`/api/v1/series/${encodeURIComponent(seriesId)}/urge`, {})) as {
        alreadyUrged?: boolean;
        urgedToday?: boolean;
        totalUrges?: number;
      };
      setUrgedToday(true);
      if (typeof res.totalUrges === "number") setTotalUrges(res.totalUrges);
      if (!res.alreadyUrged) {
        setPulse(true);
        window.setTimeout(() => setPulse(false), 650);
        onNotice("已轻轻催更作者，更新后会优先提醒关注的小伙伴");
      } else {
        onNotice("今天已经催更过啦，明天再来提醒作者");
      }
    } catch (err) {
      onNotice(err instanceof Error ? err.message : "催更失败，请稍后再试");
    } finally {
      setBusy(false);
    }
  };

  if (!loaded) return null;

  if (isOwner) {
    return (
      <div className="growth-urge-bar is-owner" aria-label="催更热度">
        <div className="growth-urge-copy">
          <Sparkles size={15} />
          <span>
            {totalUrges > 0
              ? `已有 ${totalUrges} 位读者轻轻催更了这套合集`
              : "读者觉得好看时，会在这里给你留个催更信号"}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className={`growth-urge-bar${pulse ? " is-pulse" : ""}`} aria-label="催更互动">
      <div className="growth-urge-copy">
        <BellRing size={15} />
        <span>
          {totalUrges > 0
            ? `${totalUrges} 位读者在等作者更新`
            : "喜欢这套合集？轻轻提醒作者继续写"}
        </span>
      </div>
      <button
        type="button"
        className={`growth-urge-btn${urgedToday ? " is-done" : ""}`}
        disabled={busy || urgedToday}
        onClick={() => void urge()}
      >
        {urgedToday ? (
          <>
            <Check size={14} />
            今日已催更
          </>
        ) : busy ? (
          "发送中…"
        ) : (
          "催更一下"
        )}
      </button>
    </div>
  );
}
