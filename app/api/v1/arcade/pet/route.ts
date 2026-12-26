import { NextRequest } from "next/server";
import { context, ApiError, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { bjDateString } from "@/lib/growth";
import {
  PET_DESTINATIONS,
  PET_SPECIES,
  getPetImage,
  getPetStage,
} from "@/lib/arcade-catalog";
import {
  isMissingArcadeTable,
  loadAndSyncArcadeProfile,
  pushInboxItem,
  type PetState,
} from "@/lib/arcade-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

function formatPetPayload(pet: PetState, today: string) {
  const species = PET_SPECIES.find((s) => s.id === pet.petId) || null;
  const xp = Math.max(0, Number(pet.xp || 0));
  const stage = getPetStage(xp);
  const travel = pet.travel?.active ? pet.travel : null;
  const travelReady = Boolean(travel && Date.parse(travel.returnAt) <= Date.now());
  return {
    adopted: Boolean(species),
    petId: species?.id || null,
    species,
    name: pet.name || species?.name || "",
    xp,
    mood: Math.min(100, Math.max(10, Number(pet.mood ?? 85))),
    stage,
    image: species ? getPetImage(species.id, xp) : null,
    fedToday: pet.lastFedDate === today,
    pettedToday: pet.lastPetDate === today,
    travel,
    travelReady,
  };
}

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, false);
    const today = bjDateString();
    if (!user) {
      return { signedIn: false, pet: formatPetPayload({}, today), postcards: [] };
    }
    const synced = await loadAndSyncArcadeProfile(user.id);
    const admin = adminClient();
    const { data: postcards, error } = await admin
      .from("arcade_pet_postcards")
      .select("id,pet_id,dest_name,title,line,sticker_id,created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(20);
    return {
      signedIn: true,
      migrationReady: synced.migrationReady,
      pet: formatPetPayload(synced.profile.pet_state || {}, today),
      postcards: error && isMissingArcadeTable(error) ? [] : postcards || [],
      fragments: synced.profile.fragments,
      bonusTickets: synced.profile.bonus_tickets,
    };
  });
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, true);
    if (!user) throw new ApiError(401, "请先登录");
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const action = String(body.action || "");
    const today = bjDateString();
    const synced = await loadAndSyncArcadeProfile(user.id);
    if (!synced.migrationReady) throw new ApiError(503, "宠物小屋初始化中");

    const admin = adminClient();
    const pet: PetState = { ...(synced.profile.pet_state || {}) };
    const nowIso = new Date().toISOString();

    if (action === "adopt") {
      const rawId = String(body.petId || "");
      const species = PET_SPECIES.find((s) => s.id === rawId);
      if (!species) throw new ApiError(400, "请选择一只可爱的小伙伴");
      const customName = String(body.name || "").trim().slice(0, 8) || species.name;
      const next: PetState = {
        petId: species.id,
        name: customName,
        xp: Math.max(0, Number(pet.xp || 0)),
        mood: 92,
        lastFedDate: pet.lastFedDate || null,
        lastPetDate: pet.lastPetDate || null,
        travel: null,
      };
      await admin.from("arcade_profiles").update({ pet_state: next, updated_at: nowIso }).eq("user_id", user.id);
      return { pet: formatPetPayload(next, today), notice: `欢迎「${customName}」来到你的探索小屋！` };
    }

    if (!pet.petId) throw new ApiError(400, "先领养一只小宠物吧");
    const species = PET_SPECIES.find((s) => s.id === pet.petId) || PET_SPECIES[0];

    if (action === "feed") {
      if (pet.lastFedDate === today) throw new ApiError(400, "今天已经喂过小零食啦，明天再来");
      const beforeStage = getPetStage(Number(pet.xp || 0)).stage;
      pet.xp = Number(pet.xp || 0) + 18;
      pet.mood = Math.min(100, Number(pet.mood ?? 85) + 12);
      pet.lastFedDate = today;
      const afterStage = getPetStage(pet.xp).stage;
      await admin.from("arcade_profiles").update({ pet_state: pet, updated_at: nowIso }).eq("user_id", user.id);
      const evolved = afterStage > beforeStage;
      if (evolved) {
        await pushInboxItem({
          userId: user.id,
          kind: "pet_evolve",
          title: `${pet.name || species.name} 进化啦！`,
          body: `成长到「${getPetStage(pet.xp).label}」，快去看看新模样。`,
          iconPath: getPetImage(species.id, pet.xp),
          href: "/explore/pet",
        });
      }
      return {
        pet: formatPetPayload(pet, today),
        evolved,
        notice: evolved ? `惊喜进化！「${getPetStage(pet.xp).label}」解锁！` : "投喂小点心成功，成长 +18！",
      };
    }

    if (action === "pet") {
      const bonusXp = pet.lastPetDate === today ? 0 : 8;
      pet.xp = Number(pet.xp || 0) + bonusXp;
      pet.mood = Math.min(100, Number(pet.mood ?? 85) + 5);
      pet.lastPetDate = today;
      await admin.from("arcade_profiles").update({ pet_state: pet, updated_at: nowIso }).eq("user_id", user.id);
      const line = species.lines[Math.floor(Math.random() * species.lines.length)];
      return {
        pet: formatPetPayload(pet, today),
        line,
        notice: bonusXp > 0 ? `摸摸头好开心，成长 +${bonusXp}` : line,
      };
    }

    if (action === "travel_start") {
      if (pet.travel?.active) throw new ApiError(400, "小家伙还在外面散步呢");
      const dest = PET_DESTINATIONS[Math.floor(Math.random() * PET_DESTINATIONS.length)];
      const returnAt = new Date(Date.now() + 2 * 3600 * 1000).toISOString();
      pet.travel = { active: true, destName: dest.name, startedAt: nowIso, returnAt };
      await admin.from("arcade_profiles").update({ pet_state: pet, updated_at: nowIso }).eq("user_id", user.id);
      return { pet: formatPetPayload(pet, today), notice: `${pet.name || species.name} 背上小包去「${dest.name}」旅行啦！` };
    }

    if (action === "travel_claim") {
      if (!pet.travel?.active) throw new ApiError(400, "小家伙现在在家呢");
      const dest = PET_DESTINATIONS.find((d) => d.name === pet.travel?.destName) || PET_DESTINATIONS[0];
      pet.travel = null;
      pet.xp = Number(pet.xp || 0) + 15;
      pet.mood = 100;
      const newShards = synced.profile.fragments + 1;
      await admin
        .from("arcade_profiles")
        .update({ pet_state: pet, fragments: newShards, updated_at: nowIso })
        .eq("user_id", user.id);
      const { data: card } = await admin
        .from("arcade_pet_postcards")
        .insert({
          user_id: user.id,
          pet_id: species.id,
          dest_name: dest.name,
          title: dest.title,
          line: dest.line,
          sticker_id: dest.stickerId,
        })
        .select("id,pet_id,dest_name,title,line,sticker_id,created_at")
        .single();
      await pushInboxItem({
        userId: user.id,
        kind: "pet_postcard",
        title: `收到来自「${dest.name}」的明信片`,
        body: dest.line,
        iconPath: "/images/explore/props/prop-postcard.webp",
        href: "/explore/pet",
      });
      return {
        pet: formatPetPayload(pet, today),
        postcard: card || null,
        fragments: newShards,
        notice: "带回一张旅行明信片与 1 枚糖果碎片！",
      };
    }

    throw new ApiError(400, "不支持的操作");
  });
}
