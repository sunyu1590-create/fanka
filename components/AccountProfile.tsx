"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { BadgeCheck, Check, ChevronDown, ImagePlus, Image as ImageIcon, Trash2, UserRound } from "lucide-react";
import { browserDb } from "@/lib/browser-db";
import { cloudRequest } from "@/lib/cloud";
import { tags } from "@/lib/content";
import AnimatedNotice from "./AnimatedNotice";
import ChoiceSelect from "./ChoiceSelect";
import { confirmInApp } from "@/lib/in-app-dialog";
import AvatarCropper from "./AvatarCropper";
import CoverEditor, { type CoverMeta } from "./CoverEditor";

export type ProfileDetails = {
  gender: string;
  mbti: string;
  birthday: string;
  hobbies: string[];
  visibility: { gender: boolean; mbti: boolean; birthday: boolean; hobbies: boolean };
};
type ProfileBadge = { id: string; label: string; description: string; color: string; awardedAt?: string };

const emptyDetails: ProfileDetails = {
  gender: "", mbti: "", birthday: "", hobbies: [],
  visibility: { gender: false, mbti: false, birthday: false, hobbies: false },
};
const mbtiOptions = ["INTJ", "INTP", "ENTJ", "ENTP", "INFJ", "INFP", "ENFJ", "ENFP", "ISTJ", "ISFJ", "ESTJ", "ESFJ", "ISTP", "ISFP", "ESTP", "ESFP"];
const detailLabels: Record<keyof ProfileDetails["visibility"], string> = { gender: "性别", mbti: "MBTI", birthday: "生日", hobbies: "爱好" };

function Avatar({ src, label, className = "" }: { src?: string; label: string; className?: string }) {
  return <span className={`account-avatar-preview ${className}`}>
    <UserRound size={22} aria-hidden="true" />
    {src && <img src={src} alt={label} onError={(event) => { event.currentTarget.hidden = true; }} />}
  </span>;
}

/** APP 内嵌（需求 4.2）：读取容器会话里的用户标识，只取 sub 做一致性校验。 */
function nativeBridgeUser(): string | null {
  try {
    const bridge = (window as unknown as { HeikaNative?: { session?: () => string } }).HeikaNative;
    const raw = bridge?.session?.();
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { access_token?: string };
    const token = parsed.access_token || "";
    const payload = token.split(".")[1] || "";
    const json = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/")));
    return typeof json?.sub === "string" ? json.sub : null;
  } catch {
    return null;
  }
}

/** 保存/变更真实成功后通知原生刷新（无桥接时静默忽略）。 */
function notifyNativeProfile(detail: Record<string, unknown>, andClose = false) {
  try {
    const bridge = (window as unknown as { HeikaNative?: { post?: (message: string) => void } }).HeikaNative;
    if (!bridge?.post) return;
    bridge.post(JSON.stringify({ type: "profile-updated", payload: detail }));
    if (andClose) bridge.post(JSON.stringify({ type: "close" }));
  } catch {
    /* 网页独立使用时无桥接 */
  }
}

type SavePhase = "idle" | "loading" | "success" | "error";

export default function AccountProfile({
  name,
  bio,
  avatar,
  cover,
  coverMeta,
  accountId,
  details = emptyDetails,
  onSave,
  onClose,
  onNotice,
  mode = "modal",
}: {
  name: string;
  bio: string;
  avatar?: string;
  cover?: string;
  coverMeta?: CoverMeta;
  accountId?: string | null;
  details?: ProfileDetails;
  onSave: (name: string, bio: string, avatar: string | undefined, details: ProfileDetails) => void;
  onClose: () => void;
  onNotice?: (message: string) => void;
  mode?: "page" | "modal";
}) {
  const [nickname, setNickname] = useState(name),
    [description, setDescription] = useState(bio),
    [profileDetails, setProfileDetails] = useState<ProfileDetails>(details),
    [hobbyInput, setHobbyInput] = useState(""),
    [file, setFile] = useState<File>(),
    [filePreview, setFilePreview] = useState<string>(),
    [badges, setBadges] = useState<ProfileBadge[]>([]),
    [error, setError] = useState(""),
    [savePhase, setSavePhase] = useState<SavePhase>("idle"),
    [moreOpen, setMoreOpen] = useState(false),
    [cropFile, setCropFile] = useState<File | null>(null),
    [coverFile, setCoverFile] = useState<File | null>(null),
    [currentCover, setCurrentCover] = useState<string | undefined>(cover),
    [currentCoverMeta, setCurrentCoverMeta] = useState<CoverMeta | undefined>(coverMeta),
    [coverBusy, setCoverBusy] = useState(false);

  const busy = savePhase === "loading";

  useEffect(() => {
    if (!file) { setFilePreview(undefined); return; }
    const url = URL.createObjectURL(file);
    setFilePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    let alive = true;
    void browserDb().then(async (db) => {
      const { data } = await db.auth.getUser();
      if (!alive || !data.user) return;
      const result = await cloudRequest("/api/v1/me/access-codes") as { badges?: ProfileBadge[] } | null;
      if (alive) setBadges(result?.badges || []);
    }).catch(() => {});
    return () => { alive = false; };
  }, []);

  const addHobby = () => {
    const hobby = hobbyInput.trim();
    if (!hobby) return;
    if (profileDetails.hobbies.includes(hobby)) { setHobbyInput(""); return; }
    if (profileDetails.hobbies.length >= 8) { setError("爱好最多选择 8 项"); return; }
    setProfileDetails((value) => ({ ...value, hobbies: [...value.hobbies, hobby] }));
    setHobbyInput("");
    setError("");
  };

  const save = async () => {
    if (busy || savePhase === "success") return;
    if (!nickname.trim() || nickname.trim().length > 24 || description.length > 80 || profileDetails.hobbies.length > 8) {
      setError("昵称为 1–24 字，签名不超过 80 字");
      setSavePhase("error");
      return;
    }
    setSavePhase("loading");
    setError("");
    try {
      const db = await browserDb();
      const { data: { user } } = await db.auth.getUser();
      // 需求 4.2：APP 内嵌时校验网页登录用户与 APP 账号一致，防止串号保存。
      const bridgeUser = nativeBridgeUser();
      if (bridgeUser && user && bridgeUser !== user.id) {
        throw new Error("当前网页登录账号与 APP 账号不一致，请返回 APP 后重新进入");
      }
      let url = avatar;
      if (user) {
        if (file) {
          const path = `${user.id}/${crypto.randomUUID()}`;
          const { error: uploadError } = await db.storage.from("heika-avatars").upload(path, file, { contentType: file.type });
          if (uploadError) throw new Error("头像上传失败，请重试");
          url = db.storage.from("heika-avatars").getPublicUrl(path).data.publicUrl;
        }
        await cloudRequest("/api/v1/me", {
          nickname: nickname.trim(),
          bio: description.trim(),
          avatar_url: url || null,
          details: Object.entries(profileDetails.visibility).map(([attribute, is_public]) => ({
            attribute,
            value: attribute === "hobbies" ? profileDetails.hobbies : profileDetails[attribute as "gender" | "mbti" | "birthday"],
            is_public,
          })),
        }, "PATCH");
      } else if (file) {
        throw new Error("登录后可上传头像");
      }
      onSave(nickname.trim(), description.trim(), url, profileDetails);
      setSavePhase("success");
      // 保存真实成功后再通知原生刷新并返回（需求 4.2）。
      notifyNativeProfile({ id: accountId, nickname: nickname.trim(), bio: description.trim(), avatar: url, cover: currentCover, coverMeta: currentCoverMeta }, true);
      window.setTimeout(() => onClose(), 900);
    } catch (cause) {
      // 失败保留全部已填内容与裁剪结果，可直接重试（需求 4.1 / 五）。
      setSavePhase("error");
      setError(cause instanceof Error ? cause.message : "保存失败，请重试");
    }
  };

  return <div className={`account-profile-form pf-form ${mode}`}>
    {mode === "modal" && (
      <header className="pf-modal-head">
        <span className="pf-eyebrow">PROFILE</span>
        <h2>编辑个人资料</h2>
        <p>更新你希望其他探索者看到的信息。</p>
      </header>
    )}

    {/* 主页预览卡：把当前编辑结果实时拼成一张公开主页卡片 */}
    <section className="pf-hero pf-glass" aria-label="公开主页预览">
      <div
        className={`pf-hero-cover${currentCover ? " has-image" : ""}`}
        style={currentCover ? { backgroundImage: `url("${currentCover}")` } : undefined}
      >
        <span className="pf-hero-cover-glow" aria-hidden="true" />
        {!currentCover && <span className="pf-hero-cover-word" aria-hidden="true">HEIKA</span>}
        <span className="pf-hero-cover-shade" aria-hidden="true" />
      </div>
      <div className="pf-hero-body">
        <span className="pf-hero-avatar"><Avatar src={filePreview || avatar} label="头像预览" /></span>
        <div className="pf-hero-copy">
          <span className="pf-hero-kicker">公开主页预览</span>
          <strong>{nickname.trim() || "你的昵称"}</strong>
          <p>{description.trim() || "写一句话，让别人更快认识你。"}</p>
        </div>
        {badges.length > 0 && (
          <div className="pf-hero-badges">
            {badges.map((badge) => (
              <span key={badge.id} title={badge.description} style={{ "--profile-badge-color": badge.color } as CSSProperties}>
                <BadgeCheck size={13} aria-hidden="true" />{badge.label}
              </span>
            ))}
          </div>
        )}
      </div>
    </section>

    {/* 01 头像与封面 */}
    <section className="pf-glass pf-section" aria-labelledby="account-profile-images-title">
      <div className="pf-section-head">
        <span className="pf-index">01</span>
        <div>
          <h3 id="account-profile-images-title">头像与封面</h3>
          <p>选图后进入裁剪或取景，确认前不会改动已保存的资料。</p>
        </div>
      </div>
      <div className="pf-media-grid">
        <label className="pf-media-tile pf-media-avatar">
          <span className="pf-tile-label">头像</span>
          <span className="pf-avatar-row">
            <span className="pf-avatar-preview"><Avatar src={filePreview || avatar} label="头像预览" /></span>
            <span className="pf-avatar-copy">
              <strong>{file ? file.name : "更换头像"}</strong>
              <small>圆形裁剪 · JPEG、PNG 或 WebP</small>
            </span>
            <span className="pf-tile-action"><ImagePlus size={17} /></span>
          </span>
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => {
            const selected = event.target.files?.[0];
            event.target.value = "";
            if (!selected) return;
            if (!["image/jpeg", "image/png", "image/webp"].includes(selected.type)) {
              setError("请选择 JPEG、PNG 或 WebP 图片");
              return;
            }
            setError("");
            // 先进入圆形裁剪，确认后才会替换当前头像。
            setCropFile(selected);
          }}/>
        </label>
        <div className="pf-media-tile pf-media-cover">
          <span className="pf-tile-label">封面</span>
          <span className="pf-cover-row">
            <span className="pf-cover-thumb" style={currentCover ? { backgroundImage: `url("${currentCover}")` } : undefined}>
              {!currentCover && <ImageIcon size={18} />}
            </span>
            <span className="pf-cover-copy">
              <strong>{currentCover ? "已设置封面" : "还没有封面"}</strong>
              <small>{currentCover ? "支持拖动取景与缩放" : "未设置时使用默认品牌背景"}</small>
            </span>
          </span>
          <div className="pf-cover-actions">
            <label className="pf-chip-button">
              {coverBusy ? "处理中…" : currentCover ? "更换封面" : "设置封面"}
              <input type="file" accept="image/jpeg,image/png,image/webp" disabled={coverBusy || !accountId} onChange={(event) => {
                const selected = event.target.files?.[0];
                event.target.value = "";
                if (!selected) return;
                if (!["image/jpeg", "image/png", "image/webp"].includes(selected.type)) { setError("封面只支持 JPEG、PNG 或 WebP"); return; }
                if (selected.size > 12 * 1024 * 1024) { setError("封面图片不能超过 12 MB"); return; }
                setError("");
                setCoverFile(selected);
              }} />
            </label>
            {currentCover && <button type="button" className="pf-chip-button is-danger" disabled={coverBusy} onClick={async () => {
              if (!await confirmInApp("移除当前封面？主页会回到默认品牌背景。", { title: "移除封面", confirmLabel: "移除", danger: true })) return;
              setCoverBusy(true);
              try {
                const { browserDb } = await import("@/lib/browser-db");
                const db = await browserDb();
                const { data } = await db.auth.getSession();
                if (!data.session) throw new Error("登录后才能修改封面");
                const response = await fetch("/api/v1/me/cover", { method: "DELETE", headers: { Authorization: `Bearer ${data.session.access_token}` } });
                if (!response.ok) throw new Error("封面移除失败");
                setCurrentCover(undefined);
                setCurrentCoverMeta(undefined);
                window.dispatchEvent(new CustomEvent("heika-profile-updated", { detail: { id: accountId, cover: "", coverMeta: undefined } }));
                notifyNativeProfile({ id: accountId, cover: "", coverMeta: undefined });
                onNotice?.("封面已移除");
              } catch (cause) { setError(cause instanceof Error ? cause.message : "封面移除失败"); }
              finally { setCoverBusy(false); }
            }}><Trash2 size={13} /> 移除</button>}
          </div>
        </div>
      </div>
    </section>

    {/* 02 昵称与签名 */}
    <section className="pf-glass pf-section" aria-labelledby="account-profile-name-title">
      <div className="pf-section-head">
        <span className="pf-index">02</span>
        <div>
          <h3 id="account-profile-name-title">昵称与签名</h3>
          <p>会展示在你的公开主页、评论区与私聊中。</p>
        </div>
      </div>
      <div className="pf-fields">
        <label className="pf-field">
          <span className="pf-field-label">昵称</span>
          <span className="pf-input-wrap">
            <input value={nickname} maxLength={24} onChange={(event) => setNickname(event.target.value)} placeholder="设置公开昵称" />
            <small className="pf-count">{nickname.length}/24</small>
          </span>
        </label>
        <label className="pf-field">
          <span className="pf-field-label">签名</span>
          <span className="pf-input-wrap">
            <textarea value={description} maxLength={80} rows={3} onChange={(event) => setDescription(event.target.value)} placeholder="一句话介绍自己" />
            <small className="pf-count">{description.length}/80</small>
          </span>
        </label>
      </div>
    </section>

    {/* 03 更多资料：折叠区 */}
    <section className="pf-glass pf-section pf-section-fold" aria-labelledby="account-profile-more-title">
      <button type="button" className="pf-fold-toggle" aria-expanded={moreOpen} aria-controls="account-profile-more-panel" onClick={() => setMoreOpen((open) => !open)}>
        <span className="pf-section-head">
          <span className="pf-index">03</span>
          <span>
            <h3 id="account-profile-more-title">更多资料</h3>
            <p>性别、MBTI、生日、爱好与公开范围</p>
          </span>
        </span>
        <span className="pf-fold-cue">{moreOpen ? "收起" : "展开"} <ChevronDown size={16} /></span>
      </button>
      {moreOpen && <div id="account-profile-more-panel" className="pf-more-panel">
        <div className="pf-facts-grid">
          <label className="pf-field"><span className="pf-field-label">性别</span><ChoiceSelect label="性别" value={profileDetails.gender} options={[{value:"",label:"暂不填写"},{value:"female",label:"女"},{value:"male",label:"男"},{value:"nonbinary",label:"非二元"},{value:"undisclosed",label:"不愿透露"}]} onChange={(gender) => setProfileDetails((value) => ({ ...value, gender }))}/></label>
          <label className="pf-field"><span className="pf-field-label">MBTI</span><ChoiceSelect label="MBTI" value={profileDetails.mbti} options={[{value:"",label:"暂不填写"},...mbtiOptions.map((type) => ({value:type,label:type}))]} onChange={(mbti) => setProfileDetails((value) => ({ ...value, mbti }))}/></label>
          <label className="pf-field pf-birthday-field"><span className="pf-field-label">生日</span><input type="date" value={profileDetails.birthday} max={new Date().toISOString().slice(0, 10)} onChange={(event) => setProfileDetails((value) => ({ ...value, birthday: event.target.value }))} /><small className="pf-hint">只在开启公开后显示</small></label>
        </div>

        <fieldset className="pf-field pf-hobbies">
          <legend>兴趣 <small>最多 8 项</small></legend>
          <div className="pf-hobby-entry">
            <input value={hobbyInput} maxLength={20} placeholder="输入兴趣后添加" onChange={(event) => setHobbyInput(event.target.value)} onKeyDown={(event) => { if (event.key !== "Enter") return; event.preventDefault(); addHobby(); }} />
            <button type="button" disabled={!hobbyInput.trim() || profileDetails.hobbies.length >= 8} onClick={addHobby}>添加</button>
          </div>
          <div className="pf-hobby-chips">
            {profileDetails.hobbies.map((tag) => <button type="button" key={tag} aria-label={`移除爱好 ${tag}`} className="selected" onClick={() => setProfileDetails((value) => ({ ...value, hobbies: value.hobbies.filter((item) => item !== tag) }))}>{tag} <span aria-hidden="true">×</span></button>)}
          </div>
          <div className="pf-hobby-suggest">
            <small>常见方向</small>
            {tags.slice(0, 5).map((tag) => <button type="button" key={tag} disabled={profileDetails.hobbies.includes(tag) || profileDetails.hobbies.length >= 8} onClick={() => setProfileDetails((value) => ({ ...value, hobbies: [...value.hobbies, tag] }))}>{tag}</button>)}
          </div>
        </fieldset>

        <div className="pf-visibility" aria-label="资料公开设置">
          <p className="pf-block-label">公开范围</p>
          {(Object.keys(detailLabels) as (keyof ProfileDetails["visibility"])[]).map((key) => (
            <label className="pf-visibility-row" key={key}>
              <span>
                <strong>{detailLabels[key]}</strong>
                <small>{profileDetails.visibility[key] ? "已展示在公开主页" : "仅自己可见"}</small>
              </span>
              <span className="pf-switch">
                <input type="checkbox" checked={profileDetails.visibility[key]} aria-label={`公开${detailLabels[key]}`} onChange={(event) => {
                  const isVisible = event.target.checked;
                  const apply = () => setProfileDetails((value) => ({ ...value, visibility: { ...value.visibility, [key]: isVisible } }));
                  if (isVisible) void confirmInApp("公开展示" + detailLabels[key] + "？", { title: "更新个人信息展示", confirmLabel: "公开展示" }).then((confirmed) => { if (confirmed) apply(); });
                  else apply();
                }} />
              </span>
            </label>
          ))}
        </div>

        <div className="pf-badges-block">
          <p className="pf-block-label">我的认证标识</p>
          {badges.length ? <div className="pf-badge-list">{badges.map((badge) => <span key={badge.id} title={badge.description} style={{ "--profile-badge-color": badge.color } as CSSProperties}><BadgeCheck size={13} aria-hidden="true" />{badge.label}</span>)}</div> : <p className="pf-badges-empty">暂时没有认证标识。</p>}
        </div>
      </div>}
    </section>

    {cropFile && <AvatarCropper
      file={cropFile}
      onCancel={() => setCropFile(null)}
      onConfirm={(blob, previewUrl) => {
        const cropped = new File([blob], `avatar-${Date.now()}.${blob.type === "image/png" ? "png" : "jpg"}`, { type: blob.type });
        setFile(cropped);
        setFilePreview(previewUrl);
        setCropFile(null);
      }}
    />}
    {coverFile && <CoverEditor
      file={coverFile}
      nickname={nickname}
      avatar={filePreview || avatar}
      onCancel={() => setCoverFile(null)}
      onSaved={(url, meta) => {
        setCurrentCover(url);
        setCurrentCoverMeta(meta);
        setCoverFile(null);
        window.dispatchEvent(new CustomEvent("heika-profile-updated", { detail: { id: accountId, cover: url, coverMeta: meta } }));
        notifyNativeProfile({ id: accountId, cover: url, coverMeta: meta });
      }}
      onNotice={(message) => onNotice?.(message)}
    />}
    <AnimatedNotice message={error} />
    <div className="pf-save-bar pf-glass">
      <span className="pf-save-status" role="status" aria-live="polite">
        {savePhase === "loading" ? "正在保存资料…"
          : savePhase === "success" ? "保存成功"
          : savePhase === "error" ? "保存失败，内容已保留，可重试"
          : "修改仅在点击保存后生效"}
      </span>
      <div className="pf-save-actions">
        <button
          className={`primary-button account-save-button${savePhase === "loading" ? " is-loading" : ""}${savePhase === "success" ? " is-success" : ""}${savePhase === "error" ? " is-error" : ""}`}
          disabled={busy || savePhase === "success"}
          onClick={() => void save()}
        >
          {savePhase === "loading" ? "保存中…" : savePhase === "success" ? <><Check size={16}/> 保存成功</> : savePhase === "error" ? "保存失败，点击重试" : <><Check size={16}/> 保存资料</>}
        </button>
        {mode === "modal" && <button className="soft-button pf-cancel-button" disabled={busy} onClick={onClose}>取消</button>}
      </div>
    </div>
  </div>;
}
