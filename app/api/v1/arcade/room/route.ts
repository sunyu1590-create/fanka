import { NextRequest } from "next/server";
import { context, ApiError, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { bjDateString } from "@/lib/growth";
import { BLIND_BOX_BY_ID, ROOM_FURNITURE, ROOM_SKINS } from "@/lib/arcade-catalog";
import {
  isMissingArcadeTable,
  loadAndSyncArcadeProfile,
  makeExchangeCode,
  pushInboxItem,
  type RoomPlacedItem,
} from "@/lib/arcade-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, false);
    const visitCode = (req.nextUrl.searchParams.get("code") || "").trim().toUpperCase();
    const admin = adminClient();

    if (visitCode) {
      const { data: target, error } = await admin
        .from("arcade_profiles")
        .select("user_id,owned_ids,showcase_items,showcase_skin,showcase_hugs,room_layout,room_skin")
        .eq("showcase_code", visitCode)
        .maybeSingle();
      if (error && isMissingArcadeTable(error)) throw new ApiError(503, "串门功能初始化中");
      if (!target) throw new ApiError(404, "没找到这个参观口令");
      const { data: prof } = await admin
        .from("profiles")
        .select("nickname")
        .eq("id", target.user_id)
        .maybeSingle();
      return {
        visit: {
          code: visitCode,
          nickname: String(prof?.nickname || "黑卡旅人"),
          ownedCount: Array.isArray(target.owned_ids) ? target.owned_ids.length : 0,
          showcaseItems: Array.isArray(target.showcase_items) ? target.showcase_items : [],
          showcaseSkin: String(target.showcase_skin || "velvet"),
          hugs: Number(target.showcase_hugs || 0),
          roomLayout: Array.isArray(target.room_layout) ? target.room_layout : [],
          roomSkin: String(target.room_skin || "cream"),
          isSelf: Boolean(user && String(target.user_id) === user.id),
        },
      };
    }

    if (!user) {
      return {
        signedIn: false,
        roomLayout: [],
        roomSkin: "cream",
        ownedIds: [],
        showcaseCode: null,
        showcaseHugs: 0,
      };
    }

    const synced = await loadAndSyncArcadeProfile(user.id);
    let code = synced.profile.showcase_code;
    if (!code && synced.migrationReady) {
      code = makeExchangeCode();
      await admin
        .from("arcade_profiles")
        .update({ showcase_code: code })
        .eq("user_id", user.id);
    }

    return {
      signedIn: true,
      roomLayout: synced.profile.room_layout || [],
      roomSkin: synced.profile.room_skin || "cream",
      ownedIds: synced.profile.owned_ids || [],
      showcaseCode: code,
      showcaseHugs: synced.profile.showcase_hugs || 0,
    };
  });
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, true);
    if (!user) throw new ApiError(401, "请先登录");
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const action = String(body.action || "save_room");
    const admin = adminClient();

    if (action === "hug") {
      const code = String(body.code || "").trim().toUpperCase();
      if (!code) throw new ApiError(400, "请输入好友的参观口令");
      const { data: target } = await admin
        .from("arcade_profiles")
        .select("user_id,showcase_hugs")
        .eq("showcase_code", code)
        .maybeSingle();
      if (!target) throw new ApiError(404, "没找到这个参观口令");
      if (String(target.user_id) === user.id) throw new ApiError(400, "不能给自己贴抱抱哦，发给朋友吧");
      const today = bjDateString();
      const { error: hugErr } = await admin.from("arcade_showcase_hugs").insert({
        target_user_id: target.user_id,
        sender_id: user.id,
        hug_date: today,
      });
      if (hugErr) {
        if (isMissingArcadeTable(hugErr)) throw new ApiError(503, "抱抱功能初始化中");
        throw new ApiError(400, "今天已经给这位朋友贴过抱抱啦");
      }
      const nextHugs = Number(target.showcase_hugs || 0) + 1;
      await admin
        .from("arcade_profiles")
        .update({ showcase_hugs: nextHugs })
        .eq("user_id", target.user_id);
      await pushInboxItem({
        userId: String(target.user_id),
        kind: "showcase_hug",
        title: "你的展台收到一枚「贴抱抱」",
        body: "有朋友来逛过你的陈列柜，送出了一颗温暖抱抱。",
        iconPath: "/images/explore/props/prop-hug.webp",
        href: "/atlas",
      });
      return { hugs: nextHugs, notice: "已贴上暖心抱抱！" };
    }

    const synced = await loadAndSyncArcadeProfile(user.id);
    if (!synced.migrationReady) throw new ApiError(503, "小屋云端存档初始化中");

    const validFurn = new Set<string>(ROOM_FURNITURE.map((f) => f.id));
    const owned = new Set(synced.profile.owned_ids);
    const validSkin = ROOM_SKINS.some((s) => s.id === body.roomSkin) ? String(body.roomSkin) : "cream";
    const layout: RoomPlacedItem[] = Array.isArray(body.roomLayout)
      ? body.roomLayout
          .map((raw) => {
            if (!raw || typeof raw !== "object") return null;
            const r = raw as Partial<RoomPlacedItem>;
            const kind = r.kind === "box" ? "box" : "furn";
            const id = String(r.id || "");
            if (kind === "furn" && !validFurn.has(id)) return null;
            if (kind === "box" && (!BLIND_BOX_BY_ID.has(id) || !owned.has(id))) return null;
            return {
              uid: String(r.uid || `rm-${Math.random().toString(36).slice(2, 8)}`).slice(0, 24),
              kind,
              id,
              x: Math.min(92, Math.max(8, Number(r.x) || 50)),
              y: Math.min(92, Math.max(12, Number(r.y) || 60)),
              scale: Math.min(1.8, Math.max(0.5, Number(r.scale) || 1)),
            } as RoomPlacedItem;
          })
          .filter((x): x is RoomPlacedItem => Boolean(x))
          .slice(0, 24)
      : [];

    await admin
      .from("arcade_profiles")
      .update({ room_layout: layout, room_skin: validSkin, updated_at: new Date().toISOString() })
      .eq("user_id", user.id);
    return { roomLayout: layout, roomSkin: validSkin, notice: "盲盒小屋已保存到云端" };
  });
}
