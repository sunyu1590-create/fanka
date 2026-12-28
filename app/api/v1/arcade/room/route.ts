import { NextRequest } from "next/server";
import { context, ApiError, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { bjDateString } from "@/lib/growth";
import { BLIND_BOX_BY_ID, ROOM_FURNITURE, ROOM_SKINS, computeRoomComfort, getPetImage, getPetStage } from "@/lib/arcade-catalog";
import {
  isMissingArcadeTable,
  loadAndSyncArcadeProfile,
  makeExchangeCode,
  nextArcadeUpdatedAt,
  pushInboxItem,
  type RoomPlacedItem,
} from "@/lib/arcade-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type PetPos = { x: number; y: number };
type StoredRoomEntry = RoomPlacedItem | { uid: "__pet__"; kind: "pet"; id: "pet"; x: number; y: number; scale: number };

function clampPetPos(raw: unknown): PetPos | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as { x?: unknown; y?: unknown };
  const x = Number(r.x);
  const y = Number(r.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return {
    x: Math.min(92, Math.max(8, Math.round(x * 100) / 100)),
    y: Math.min(96, Math.max(45, Math.round(y * 100) / 100)),
  };
}

function splitRoomLayout(raw: unknown): { items: RoomPlacedItem[]; petPos: PetPos | null } {
  if (!Array.isArray(raw)) return { items: [], petPos: null };
  const items: RoomPlacedItem[] = [];
  let petPos: PetPos | null = null;
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const e = entry as { uid?: unknown; kind?: unknown; x?: unknown; y?: unknown };
    if (e.kind === "pet" || e.uid === "__pet__") {
      petPos = clampPetPos(e);
      continue;
    }
    items.push(entry as RoomPlacedItem);
  }
  return { items, petPos };
}

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, false);
    const visitCode = (req.nextUrl.searchParams.get("code") || "").trim().toUpperCase();
    const admin = adminClient();

    if (visitCode) {
      const { data: target, error } = await admin
        .from("arcade_profiles")
        .select("user_id,owned_ids,showcase_items,showcase_skin,showcase_hugs,room_layout,room_skin,pet_state,pet_outfit")
        .eq("showcase_code", visitCode)
        .maybeSingle();
      if (error && isMissingArcadeTable(error)) throw new ApiError(503, "串门功能初始化中");
      if (!target) throw new ApiError(404, "没找到这个参观口令");
      const [profRes, notesRes] = await Promise.all([
        admin.from("profiles").select("nickname").eq("id", target.user_id).maybeSingle(),
        admin
          .from("arcade_room_notes")
          .select("id,author_name,content,sticker_id,created_at")
          .eq("target_user_id", target.user_id)
          .order("created_at", { ascending: false })
          .limit(12),
      ]);
      const tPet = (target.pet_state || {}) as { petId?: string; name?: string; xp?: number };
      const { items: tLayout, petPos: tPetPos } = splitRoomLayout(target.room_layout);
      return {
        visit: {
          code: visitCode,
          nickname: String(profRes.data?.nickname || "黑卡旅人"),
          ownedCount: Array.isArray(target.owned_ids) ? target.owned_ids.length : 0,
          showcaseItems: Array.isArray(target.showcase_items) ? target.showcase_items : [],
          showcaseSkin: String(target.showcase_skin || "velvet"),
          hugs: Number(target.showcase_hugs || 0),
          roomLayout: tLayout,
          petPos: tPetPos,
          roomSkin: String(target.room_skin || "cream"),
          comfort: computeRoomComfort(tLayout),
          pet: tPet.petId
            ? {
                petId: tPet.petId,
                name: tPet.name || "小伙伴",
                image: getPetImage(tPet.petId, Number(tPet.xp || 0)),
                stageLabel: getPetStage(Number(tPet.xp || 0)).label,
                outfit: Array.isArray(target.pet_outfit) ? target.pet_outfit : [],
              }
            : null,
          notes: notesRes.error && isMissingArcadeTable(notesRes.error) ? [] : notesRes.data || [],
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

    const { data: ownNotes } = await admin
      .from("arcade_room_notes")
      .select("id,author_name,content,sticker_id,created_at")
      .eq("target_user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(12);
    const pet = synced.profile.pet_state || {};

    const { items: ownLayout, petPos: ownPetPos } = splitRoomLayout(synced.profile.room_layout);
    return {
      signedIn: true,
      roomLayout: ownLayout,
      petPos: ownPetPos,
      roomSkin: synced.profile.room_skin || "cream",
      ownedIds: synced.profile.owned_ids || [],
      showcaseCode: code,
      showcaseHugs: synced.profile.showcase_hugs || 0,
      comfort: computeRoomComfort(ownLayout),
      pet: pet.petId
        ? {
            petId: pet.petId,
            name: pet.name || "小伙伴",
            image: getPetImage(pet.petId, Number(pet.xp || 0)),
            stageLabel: getPetStage(Number(pet.xp || 0)).label,
            outfit: synced.profile.pet_outfit || [],
          }
        : null,
      notes: ownNotes || [],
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
      let nextHugs = Number(target.showcase_hugs || 0);
      let hugUpdated = false;
      let expectedHugs = nextHugs;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        nextHugs = expectedHugs + 1;
        const { data: updatedHug, error: hugUpdErr } = await admin
          .from("arcade_profiles")
          .update({ showcase_hugs: nextHugs })
          .eq("user_id", target.user_id)
          .eq("showcase_hugs", expectedHugs)
          .select("showcase_hugs")
          .maybeSingle();
        if (!hugUpdErr && updatedHug) {
          nextHugs = Number(updatedHug.showcase_hugs);
          hugUpdated = true;
          break;
        }
        const { data: freshTarget } = await admin
          .from("arcade_profiles")
          .select("showcase_hugs")
          .eq("user_id", target.user_id)
          .maybeSingle();
        expectedHugs = Number(freshTarget?.showcase_hugs ?? expectedHugs);
      }
      if (!hugUpdated) {
        nextHugs = expectedHugs;
      }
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

    if (action === "leave_note") {
      const code = String(body.code || "").trim().toUpperCase();
      const content = String(body.content || "").trim().slice(0, 48);
      if (!code || content.length < 2) throw new ApiError(400, "留一句暖心串门便利贴吧");
      const { data: target } = await admin.from("arcade_profiles").select("user_id").eq("showcase_code", code).maybeSingle();
      if (!target) throw new ApiError(404, "没找到这个参观口令");
      const { data: meProf } = await admin.from("profiles").select("nickname").eq("id", user.id).maybeSingle();
      const authorName = String(meProf?.nickname || "路过的朋友").slice(0, 12);
      const { data: note, error: nErr } = await admin
        .from("arcade_room_notes")
        .insert({
          target_user_id: target.user_id,
          author_id: user.id,
          author_name: authorName,
          content,
          sticker_id: "sc-note",
        })
        .select("id,author_name,content,sticker_id,created_at")
        .single();
      if (nErr) throw new ApiError(500, "留言失败，请重试");
      if (String(target.user_id) !== user.id) {
        await pushInboxItem({
          userId: String(target.user_id),
          kind: "room_note",
          title: `${authorName} 在你家贴了便利贴`,
          body: content,
          iconPath: "/images/explore/bottles/sc-note.webp",
          href: "/explore/room",
        });
      }
      return { note, notice: "便利贴已贴在朋友家门口！" };
    }

    const synced = await loadAndSyncArcadeProfile(user.id);
    if (!synced.migrationReady) throw new ApiError(503, "小屋云端存档初始化中");

    const validFurn = new Set<string>(ROOM_FURNITURE.map((f) => f.id));
    const owned = new Set(synced.profile.owned_ids);
    const validSkin = ROOM_SKINS.some((s) => s.id === body.roomSkin) ? String(body.roomSkin) : "cream";
    const explicitPetPos = clampPetPos(body.petPos);
    const incoming = splitRoomLayout(body.roomLayout);
    const petPos = explicitPetPos ?? incoming.petPos ?? splitRoomLayout(synced.profile.room_layout).petPos;

    const layout: RoomPlacedItem[] = incoming.items
      .map((r) => {
        const kind = r.kind === "box" ? "box" : "furn";
        const id = String(r.id || "");
        if (kind === "furn" && !validFurn.has(id)) return null;
        if (kind === "box" && (!BLIND_BOX_BY_ID.has(id) || !owned.has(id))) return null;
        return {
          uid: String(r.uid || `rm-${Math.random().toString(36).slice(2, 8)}`).slice(0, 24),
          kind,
          id,
          x: Math.min(94, Math.max(6, Number(r.x) || 50)),
          y: Math.min(96, Math.max(10, Number(r.y) || 72)),
          scale: Math.min(1.85, Math.max(0.45, Number(r.scale) || 1)),
          flipX: Boolean(r.flipX),
          locked: Boolean(r.locked),
          z: typeof r.z === "number" ? Math.floor(r.z) : 0,
        } as RoomPlacedItem;
      })
      .filter((x): x is RoomPlacedItem => Boolean(x))
      .slice(0, 59);

    const stored: StoredRoomEntry[] = petPos
      ? [...layout, { uid: "__pet__", kind: "pet", id: "pet", x: petPos.x, y: petPos.y, scale: 1 }]
      : layout;

    const expectedUpdatedAt = synced.profile.updated_at;
    const nowIso = nextArcadeUpdatedAt(expectedUpdatedAt);
    let upd = admin
      .from("arcade_profiles")
      .update({ room_layout: stored, room_skin: validSkin, updated_at: nowIso })
      .eq("user_id", user.id);
    if (expectedUpdatedAt) upd = upd.eq("updated_at", expectedUpdatedAt);
    const { data: updatedRow, error: updErr } = await upd.select("updated_at").maybeSingle();
    if (updErr) throw new ApiError(500, "保存小屋失败，请重试");
    if (!updatedRow) throw new ApiError(409, "操作过于频繁，请刷新后重试");
    return { roomLayout: layout, petPos, roomSkin: validSkin, comfort: computeRoomComfort(layout), notice: "盲盒小屋已保存到云端" };
  });
}
