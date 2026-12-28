import { NextRequest } from "next/server";
import { context, ApiError, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { bjDateString } from "@/lib/growth";
import {
  PET_DESTINATIONS,
  PET_FOODS,
  PET_OUTFITS,
  PET_SPECIES,
  PET_TOYS,
  computeRoomComfort,
  getPetImage,
  getPetStage,
} from "@/lib/arcade-catalog";
import {
  isMissingArcadeTable,
  loadAndSyncArcadeProfile,
  nextArcadeUpdatedAt,
  pushInboxItem,
  type PetDiaryEntry,
  type PetRosterMember,
  type PetState,
} from "@/lib/arcade-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

function formatPetPayload(
  pet: PetState,
  today: string,
  outfit: string[],
  inventory: Record<string, number>,
  diary: PetDiaryEntry[],
  roster: PetRosterMember[],
  roomComfort: ReturnType<typeof computeRoomComfort>,
) {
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
    mood: Math.min(100, Math.max(10, Number(pet.mood ?? 88))),
    hunger: Math.min(100, Math.max(10, Number(pet.hunger ?? 76))),
    clean: Math.min(100, Math.max(10, Number(pet.clean ?? 84))),
    bond: Math.min(100, Math.max(10, Number(pet.bond ?? 42))),
    stage,
    image: species ? getPetImage(species.id, xp) : null,
    fedToday: pet.lastFedDate === today,
    pettedToday: pet.lastPetDate === today,
    playedToday: pet.lastPlayDate === today,
    cleanedToday: pet.lastCleanDate === today,
    outfit,
    inventory,
    diary,
    roster,
    travel,
    travelReady,
    roomComfort,
  };
}

function appendDiary(diary: PetDiaryEntry[], date: string, line: string, stickerId: string): PetDiaryEntry[] {
  const filtered = diary.filter((d) => !(d.date === date && d.line === line));
  return [{ date, line, stickerId }, ...filtered].slice(0, 24);
}

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, false);
    const today = bjDateString();
    if (!user) {
      const emptyComfort = computeRoomComfort([]);
      return {
        signedIn: false,
        pet: formatPetPayload({}, today, [], { "food-milk": 2, "food-cookie": 1, "toy-yarn": 1 }, [], [], emptyComfort),
        postcards: [],
        roomLayout: [],
        roomSkin: "cream",
      };
    }
    const synced = await loadAndSyncArcadeProfile(user.id);
    const admin = adminClient();
    const { data: postcards, error } = await admin
      .from("arcade_pet_postcards")
      .select("id,pet_id,dest_name,title,line,sticker_id,created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(30);
    const comfort = computeRoomComfort(synced.profile.room_layout || []);
    return {
      signedIn: true,
      migrationReady: synced.migrationReady,
      pet: formatPetPayload(
        synced.profile.pet_state || {},
        today,
        synced.profile.pet_outfit || [],
        synced.profile.pet_inventory || {},
        synced.profile.pet_diary || [],
        synced.profile.pet_roster || [],
        comfort,
      ),
      postcards: error && isMissingArcadeTable(error) ? [] : postcards || [],
      roomLayout: synced.profile.room_layout || [],
      roomSkin: synced.profile.room_skin || "cream",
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
    let outfit = [...(synced.profile.pet_outfit || [])];
    const inventory: Record<string, number> = { ...(synced.profile.pet_inventory || {}) };
    let diary: PetDiaryEntry[] = [...(synced.profile.pet_diary || [])];
    let roster: PetRosterMember[] = [...(synced.profile.pet_roster || [])];
    const comfort = computeRoomComfort(synced.profile.room_layout || []);
    const expectedUpdatedAt = synced.profile.updated_at;
    const nowIso = nextArcadeUpdatedAt(expectedUpdatedAt);

    const syncRosterCurrent = (cur: PetState, curOutfit: string[]) => {
      if (!cur.petId) return;
      const idx = roster.findIndex((r) => r.petId === cur.petId);
      const snap: PetRosterMember = {
        petId: cur.petId,
        name: cur.name || PET_SPECIES.find((s) => s.id === cur.petId)?.name || "小伙伴",
        xp: Number(cur.xp || 0),
        mood: Number(cur.mood ?? 88),
        hunger: Number(cur.hunger ?? 76),
        clean: Number(cur.clean ?? 84),
        bond: Number(cur.bond ?? 42),
        outfit: curOutfit,
        lastFedDate: cur.lastFedDate || null,
        lastPetDate: cur.lastPetDate || null,
        travel: cur.travel || null,
      };
      if (idx >= 0) roster[idx] = snap;
      else roster = [...roster, snap].slice(0, 5);
    };

    const persist = async (extra: Record<string, unknown> = {}) => {
      syncRosterCurrent(pet, outfit);
      let upd = admin
        .from("arcade_profiles")
        .update({
          pet_state: pet,
          pet_outfit: outfit,
          pet_inventory: inventory,
          pet_diary: diary,
          pet_roster: roster,
          updated_at: nowIso,
          ...extra,
        })
        .eq("user_id", user.id);
      if (expectedUpdatedAt) upd = upd.eq("updated_at", expectedUpdatedAt);
      const { data: updatedRow, error: updErr } = await upd.select("updated_at").maybeSingle();
      if (updErr) throw new ApiError(500, "保存失败，请重试");
      if (!updatedRow) throw new ApiError(409, "操作过于频繁，请刷新后重试");
    };

    if (action === "adopt" || action === "switch_pet") {
      const rawId = String(body.petId || "");
      const species = PET_SPECIES.find((s) => s.id === rawId);
      if (!species) throw new ApiError(400, "请选择一只可爱的小伙伴");
      if (pet.petId) syncRosterCurrent(pet, outfit);
      const existing = roster.find((r) => r.petId === species.id);
      const customName = String(body.name || "").trim().slice(0, 8) || existing?.name || species.name;
      pet.petId = species.id;
      pet.name = customName;
      pet.xp = existing ? existing.xp : 0;
      pet.mood = existing ? existing.mood : 92;
      pet.hunger = existing?.hunger ?? 80;
      pet.clean = existing?.clean ?? 88;
      pet.bond = existing?.bond ?? 35;
      pet.lastFedDate = existing?.lastFedDate || null;
      pet.lastPetDate = existing?.lastPetDate || null;
      pet.travel = existing?.travel || null;
      outfit = existing?.outfit ? [...existing.outfit] : [];
      if (!existing) {
        diary = appendDiary(diary, today, `今天第一次搬进小屋，以后请多关照啦！`, "mood-flower");
      }
      await persist();
      return {
        pet: formatPetPayload(pet, today, outfit, inventory, diary, roster, comfort),
        notice: existing ? `已切换为「${customName}」陪你玩` : `欢迎「${customName}」来到你的探索小屋！`,
      };
    }

    if (!pet.petId) throw new ApiError(400, "先领养一只小宠物吧");
    const species = PET_SPECIES.find((s) => s.id === pet.petId) || PET_SPECIES[0];

    if (action === "buy_item") {
      const itemId = String(body.itemId || "");
      const isFood = PET_FOODS.some((f) => f.id === itemId);
      const isToy = PET_TOYS.some((t) => t.id === itemId);
      if (!isFood && !isToy) throw new ApiError(400, "没找到这件小物");
      if (synced.profile.fragments < 1) throw new ApiError(400, "需要 1 枚糖果碎片兑换，翻卡/开重复盲盒就能攒哦");
      inventory[itemId] = Math.min(99, (inventory[itemId] || 0) + 1);
      const nextFrags = synced.profile.fragments - 1;
      await persist({ fragments: nextFrags });
      return {
        pet: formatPetPayload(pet, today, outfit, inventory, diary, roster, comfort),
        fragments: nextFrags,
        notice: "兑换成功，已放进宠物小背包！",
      };
    }

    if (action === "feed" || action === "use_food") {
      const foodId = String(body.itemId || "");
      const food = PET_FOODS.find((f) => f.id === foodId);
      if (action === "feed" && pet.lastFedDate === today) {
        throw new ApiError(400, "今日免费投喂已完成，可用零食包加餐哦");
      }
      if (action === "use_food") {
        if (!food) throw new ApiError(400, "无效的零食");
        if ((inventory[food.id] || 0) < 1) throw new ApiError(400, "这款零食吃光啦，用 1 碎片换一个吧");
        inventory[food.id] -= 1;
      }
      const beforeStage = getPetStage(Number(pet.xp || 0)).stage;
      const gainXp = (food ? food.xp : 18) + comfort.xpBonus;
      const gainHunger = food ? food.hunger : 24;
      pet.xp = Number(pet.xp || 0) + gainXp;
      pet.hunger = Math.min(100, Number(pet.hunger ?? 76) + gainHunger);
      pet.mood = Math.min(100, Number(pet.mood ?? 88) + 10 + Math.floor(comfort.moodBonus / 2));
      pet.bond = Math.min(100, Number(pet.bond ?? 42) + 4);
      if (action === "feed") pet.lastFedDate = today;
      const afterStage = getPetStage(pet.xp).stage;
      const evolved = afterStage > beforeStage;
      diary = appendDiary(
        diary,
        today,
        food ? `吃到了超香的「${food.name}」，开心转了两圈！` : `享用了今日暖心小点心，成长值 +${gainXp}。`,
        "mood-milktea",
      );
      await persist();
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
        pet: formatPetPayload(pet, today, outfit, inventory, diary, roster, comfort),
        evolved,
        line: food ? `好好吃！「${food.name}」味儿满分～` : "谢谢投喂，力量满满！",
        notice: evolved ? `惊喜进化！「${getPetStage(pet.xp).label}」解锁！` : `成长 +${gainXp}${comfort.xpBonus ? `（含小屋加成 +${comfort.xpBonus}）` : ""}`,
      };
    }

    if (action === "play_toy") {
      const toyId = String(body.itemId || "");
      const toy = PET_TOYS.find((t) => t.id === toyId) || PET_TOYS[0];
      if (toyId && (inventory[toy.id] || 0) < 1) {
        throw new ApiError(400, "先用 1 枚碎片兑换这件小玩具吧");
      }
      pet.mood = Math.min(100, Number(pet.mood ?? 88) + toy.mood + comfort.playBonus);
      pet.bond = Math.min(100, Number(pet.bond ?? 42) + Math.min(12, Math.round(toy.bond / 2)) + Math.floor(comfort.playBonus / 2));
      pet.hunger = Math.max(15, Number(pet.hunger ?? 76) - 6);
      if (pet.lastPlayDate !== today) {
        pet.xp = Number(pet.xp || 0) + 10;
        pet.lastPlayDate = today;
      }
      diary = appendDiary(diary, today, `和主人玩了一会儿「${toy.name}」，尾巴摇个不停。`, "mood-giggle");
      await persist();
      return {
        pet: formatPetPayload(pet, today, outfit, inventory, diary, roster, comfort),
        line: `呜呼～最喜欢玩「${toy.name}」啦！`,
        notice: `开心玩耍！亲密度上升`,
      };
    }

    if (action === "clean") {
      pet.clean = 100;
      pet.mood = Math.min(100, Number(pet.mood ?? 88) + 8);
      if (pet.lastCleanDate !== today) {
        pet.xp = Number(pet.xp || 0) + 8;
        pet.lastCleanDate = today;
      }
      diary = appendDiary(diary, today, `洗完泡泡澡香喷喷的，毛毛蓬松像朵云。`, "mood-rainbow");
      await persist();
      return {
        pet: formatPetPayload(pet, today, outfit, inventory, diary, roster, comfort),
        line: "洗香香啦，快摸摸我蓬松的毛毛～",
        notice: "清洁度已满格 100！",
      };
    }

    if (action === "toggle_outfit") {
      const accId = String(body.itemId || "");
      if (!PET_OUTFITS.some((a) => a.id === accId)) throw new ApiError(400, "无效的换装饰品");
      if (outfit.includes(accId)) {
        outfit = outfit.filter((x) => x !== accId);
      } else {
        outfit = [...outfit.slice(-2), accId];
      }
      await persist();
      return {
        pet: formatPetPayload(pet, today, outfit, inventory, diary, roster, comfort),
        notice: outfit.includes(accId) ? "换上新配饰，好乖好可爱！" : "已摘下配饰",
      };
    }

    if (action === "pet") {
      const bonusXp = pet.lastPetDate === today ? 0 : 8 + Math.floor(comfort.playBonus / 2);
      pet.xp = Number(pet.xp || 0) + bonusXp;
      pet.mood = Math.min(100, Number(pet.mood ?? 88) + 5 + Math.floor(comfort.moodBonus / 3));
      pet.bond = Math.min(100, Number(pet.bond ?? 42) + 2);
      pet.lastPetDate = today;
      await persist();
      const line = species.lines[Math.floor(Math.random() * species.lines.length)];
      return {
        pet: formatPetPayload(pet, today, outfit, inventory, diary, roster, comfort),
        line,
        notice: bonusXp > 0 ? `摸摸头好开心，成长 +${bonusXp}` : line,
      };
    }

    if (action === "travel_start") {
      if (pet.travel?.active) throw new ApiError(400, "小家伙还在外面散步呢");
      const destId = String(body.destId || "");
      const dest =
        PET_DESTINATIONS.find((d) => d.id === destId) ||
        PET_DESTINATIONS[Math.floor(Math.random() * PET_DESTINATIONS.length)];
      const returnAt = new Date(Date.now() + 90 * 60 * 1000).toISOString();
      pet.travel = { active: true, destName: dest.name, startedAt: nowIso, returnAt };
      diary = appendDiary(diary, today, `背起小包出发去「${dest.name}」旅行啦！`, "mood-idea");
      await persist();
      return {
        pet: formatPetPayload(pet, today, outfit, inventory, diary, roster, comfort),
        notice: `${pet.name || species.name} 去「${dest.name}」旅行啦！`,
      };
    }

    if (action === "travel_claim") {
      if (!pet.travel?.active) throw new ApiError(400, "小家伙现在在家呢");
      const returnAtMs = Date.parse(String(pet.travel.returnAt || ""));
      if (!Number.isFinite(returnAtMs) || returnAtMs > Date.now()) {
        throw new ApiError(409, "小家伙还在旅行途中，等它回来再领明信片吧");
      }
      const dest = PET_DESTINATIONS.find((d) => d.name === pet.travel?.destName) || PET_DESTINATIONS[0];
      pet.travel = null;
      const gainXp = 16 + Math.floor(comfort.xpBonus / 2);
      pet.xp = Number(pet.xp || 0) + gainXp;
      pet.mood = 100;
      const bonusShard = Math.random() * 100 < 25 + comfort.postcardBonus ? 2 : 1;
      const newShards = synced.profile.fragments + bonusShard;
      diary = appendDiary(diary, today, `从「${dest.name}」带回了明信片和 ${bonusShard} 枚碎片！`, dest.stickerId);
      await persist({ fragments: newShards });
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
        pet: formatPetPayload(pet, today, outfit, inventory, diary, roster, comfort),
        postcard: card || null,
        fragments: newShards,
        notice: bonusShard > 1 ? `大惊喜！带回明信片与 ${bonusShard} 枚糖果碎片！` : "带回一张旅行明信片与 1 枚糖果碎片！",
      };
    }

    throw new ApiError(400, "不支持的操作");
  });
}
