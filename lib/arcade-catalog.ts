/**
 * Canonical HEIKA Explore Arcade V5 Asset & Gameplay Catalog.
 *
 * - 80 blind-box collectibles across 10 series (8 per series: 10 existing + 70 new Seedream 5.0 Flash)
 * - 20 3D mood & reaction stickers (mood diary, drift bottles, story wall stamps)
 * - 10 3D journal decoration cutouts (DIY scrapbook wall, poster corner stamps)
 * - Duo 3-question quiz bank + time-of-day easter egg metadata
 *
 * Pure Chinese UI labels — zero English filler tags.
 */

export type RarityCode = "common" | "rare" | "epic" | "hidden";

export const RARITY_META: Record<
  RarityCode,
  { label: string; color: string; bg: string; weight: number }
> = {
  common: { label: "普通", color: "#DCE4F0", bg: "rgba(59,66,82,0.88)", weight: 46 },
  rare: { label: "稀有", color: "#BCE5FF", bg: "rgba(30,120,214,0.92)", weight: 32 },
  epic: { label: "珍藏", color: "#E4D4FF", bg: "rgba(107,76,230,0.92)", weight: 16 },
  hidden: { label: "隐藏", color: "#FFF6D6", bg: "linear-gradient(90deg,#f59e0b,#ec4899)", weight: 6 },
};

export type BlindBoxBuff =
  | { type: "oracle_reroll"; label: string }
  | { type: "lucky_flip"; label: string }
  | { type: "poster_gold_ink"; label: string }
  | { type: "wishlist_aura"; label: string };

export type BlindBoxSeries = {
  id: string;
  name: string;
  tagline: string;
  hue: string;
  unlockThemeId: string;
  rewardLabel: string;
};

/**
 * HEIKA Explore Arcade V6 Extended Catalog:
 * - 6 new blind-box series x 8 = 48 new blind boxes (combined total: 16 series · 128 boxes)
 * - 5 adoptable pets x 4 evolution stages (egg -> baby -> grown -> crown = 20 images)
 * - 20 3D tier crests, chests, keys, props & milestone badges
 * - 12 3D room furniture items for My Blind-Box Room
 * - Daily lucky bonus table, 5-tier collector ladder, daily trivia quiz bank,
 *   pet travel postcard destinations, 21-day check-in rewards, 3-star achievements.
 *
 * Pure Chinese UI copy. Zero English filler tags.
 */

type RawV6Item = [string, string, RarityCode, string, string, string];

function buildV3Series(seriesId: string, rows: RawV6Item[]): BlindBoxItem[] {
  return rows.map(([id, name, rarity, file, line, hue]) => ({
    id,
    name,
    seriesId,
    rarity,
    image: `/images/explore/gacha-v3/${file}.webp`,
    line,
    hue,
  }));
}

export const V6_BLIND_BOX_SERIES: BlindBoxSeries[] = [
  { id: "nightmarket", name: "夜市小吃街", tagline: "暖黄灯火与烟火小甜食", hue: "#FFB38A", unlockThemeId: "amber", rewardLabel: "暖灯夜市框" },
  { id: "potion", name: "魔法药水铺", tagline: "星沙冒泡的奇思妙想瓶", hue: "#C2A8FF", unlockThemeId: "prism", rewardLabel: "星雾魔法框" },
  { id: "musicbox", name: "音乐八音盒", tagline: "轻轻旋开的温柔旋律", hue: "#FFD89B", unlockThemeId: "cream", rewardLabel: "金线琴谱框" },
  { id: "camping", name: "露营小森林", tagline: "篝火晚风与草木清香", hue: "#9CE0B6", unlockThemeId: "emerald", rewardLabel: "松林露营框" },
  { id: "konbini", name: "甜品便利店", tagline: "街角亮灯的治愈小补给", hue: "#FFC1D4", unlockThemeId: "risograph", rewardLabel: "糖果小票框" },
  { id: "auspicious", name: "祥云瑞兽馆", tagline: "东方锦鲤与福气小萌兽", hue: "#FFE28F", unlockThemeId: "ink", rewardLabel: "祥云宣纸框" },
];

export const V6_BLIND_BOX_ITEMS: BlindBoxItem[] = [
  ...buildV3Series("nightmarket", [
    ["nm-tanghulu", "冰糖小葫芦", "common", "nm-tanghulu", "咔嚓一口，把今天的烦恼裹成甜。", "#FF9BA8"],
    ["nm-takoyaki", "章鱼小丸子", "common", "nm-takoyaki", "冒着热气的小圆满，趁热分享。", "#F4C28E"],
    ["nm-eggwaffle", "港式鸡蛋仔", "rare", "nm-eggwaffle", "外酥里软，掰一颗好运给你。", "#FFD882"],
    ["nm-bao", "蒸笼小笼包", "common", "nm-bao", "鼓鼓的肚子里装满今日开心。", "#F5E9D3"],
    ["nm-noodle", "暖盒烤冷面", "rare", "nm-noodle", "下班路上的小确幸永远准时。", "#E7B57E"],
    ["nm-icejelly", "樱花冰粉碗", "epic", "nm-icejelly", "透亮清凉，一口降温所有焦躁。", "#FFB8D2"],
    ["nm-lantern", "夜市小灯笼", "epic", "nm-lantern", "再晚回家，街口也有暖光等你。", "#FFA488"],
    ["nm-dango", "三色糯团子", "rare", "nm-dango", "粉白绿一串，日子也要软糯一点。", "#C2E6B8"],
  ]),
  ...buildV3Series("potion", [
    ["mp-potion", "星沙药水瓶", "rare", "mp-potion", "摇一摇，把好灵感晃到最亮。", "#9BB8FF"],
    ["mp-hat", "星缀小女巫", "epic", "mp-hat", "戴上它，今天允许自己多点幻想。", "#BFA2FF"],
    ["mp-broom", "丝带小扫帚", "common", "mp-broom", "轻轻一扫，把杂念留在昨天。", "#E3B88E"],
    ["mp-orb", "琥珀水晶灯", "epic", "mp-orb", "照见你心里最笃定的那个答案。", "#FFD180"],
    ["mp-book", "烫金咒语书", "rare", "mp-book", "翻开这一页，念出你自己的名字。", "#D6B692"],
    ["mp-quill", "发光羽毛笔", "common", "mp-quill", "落笔不迟疑，好句子会自己长出来。", "#FFF2C8"],
    ["mp-elixir", "粉红心动剂", "rare", "mp-elixir", "噗噗冒泡，给今天加一点喜欢。", "#FFACC6"],
    ["mp-bat", "领结小蝙蝠", "common", "mp-bat", "夜行小绅士，陪你守着安静时分。", "#A9A6DE"],
  ]),
  ...buildV3Series("musicbox", [
    ["mb-swan", "天鹅八音盒", "hidden", "mb-swan", "旋转三圈，让温柔准时开场。", "#FFE7B8"],
    ["mb-guitar", "薄荷小吉他", "rare", "mb-guitar", "扫一个简单和弦，心情立刻放晴。", "#9EE5D5"],
    ["mb-violin", "圆润小提琴", "epic", "mb-violin", "把没说出口的话交给琴弦去讲。", "#E6B38A"],
    ["mb-horn", "金色小圆号", "common", "mb-horn", "嘀嘀嗒嗒，宣布好消息登场。", "#FFD87A"],
    ["mb-bear", "耳机小棕熊", "rare", "mb-bear", "戴上耳机，世界调成静音模式。", "#DFBD9C"],
    ["mb-kalimba", "拇指卡林巴", "common", "mb-kalimba", "叮叮咚咚，每颗音符都在微笑。", "#F2C69C"],
    ["mb-drum", "波点小手鼓", "common", "mb-drum", "拍拍节奏，不开心也能跳走。", "#FFB4C2"],
    ["mb-stand", "音符乐谱架", "epic", "mb-stand", "今天的旋律由你自己谱写。", "#EBD28F"],
  ]),
  ...buildV3Series("camping", [
    ["cp-tent", "奶油小帐篷", "rare", "cp-tent", "支起一顶小小屋顶，风就吹进来。", "#B8DEC2"],
    ["cp-lamp", "复古露营灯", "common", "cp-lamp", "晚风微凉，暖黄灯火正好。", "#FFE090"],
    ["cp-campfire", "烤棉花糖火", "epic", "cp-campfire", "噼啪作响，把烦恼丢进夜色里。", "#FFB088"],
    ["cp-mug", "松树搪瓷杯", "common", "cp-mug", "喝一口热茶，抬头就是满天星。", "#8CC9AA"],
    ["cp-binocular", "焦糖望远镜", "rare", "cp-binocular", "把远方的山和云都拉近一点看。", "#D6B08E"],
    ["cp-chair", "帆布折叠椅", "common", "cp-chair", "坐下来，什么也不做也很好。", "#ECE2CC"],
    ["cp-pack", "姜黄小背包", "rare", "cp-pack", "轻装出发，总有新风景在路上。", "#F5C672"],
    ["cp-compass", "黄铜指南针", "epic", "cp-compass", "方向不在地图上，在你心里。", "#D8BE82"],
  ]),
  ...buildV3Series("konbini", [
    ["cv-sandwich", "草莓三明治", "common", "cv-sandwich", "厚厚奶油，早安的第一口满足。", "#FFB4C8"],
    ["cv-bun", "黄油菠萝包", "common", "cv-bun", "脆脆酥皮，像阳光一样暖烘烘。", "#FAD08C"],
    ["cv-sundae", "抹茶冰淇淋", "rare", "cv-sundae", "一点微苦一点甜，刚刚好。", "#A5DEB2"],
    ["cv-bag", "烘焙小纸袋", "common", "cv-bag", "拎着香喷喷的晚餐走过街角。", "#DFBC96"],
    ["cv-cocoa", "棉花糖可可", "rare", "cv-cocoa", "捧在手心里，整个人都暖下来。", "#C99F84"],
    ["cv-popsicle", "双拼小冰棒", "rare", "cv-popsicle", "咬开夏天，藏着彩色的脆光。", "#9BD8FF"],
    ["cv-tin", "曲奇小铁盒", "epic", "cv-tin", "留一块最酥的饼干给明天的自己。", "#9EC8F5"],
    ["cv-onigiri", "微笑小饭团", "epic", "cv-onigiri", "简单朴素，却最能填满能量。", "#EBE5D8"],
  ]),
  ...buildV3Series("auspicious", [
    ["rb-lion", "红金小醒狮", "epic", "rb-lion", "咚咚锵！霉运退散好运到。", "#FFA18C"],
    ["rb-neko", "福气招财猫", "rare", "rb-neko", "摇一摇小铃铛，好消息快快来。", "#FFE29A"],
    ["rb-rabbit", "玉兔捣仙药", "rare", "rb-rabbit", "月光温柔洒在每个晚归的肩头。", "#E8E2F6"],
    ["rb-koi", "珠光小锦鲤", "epic", "rb-koi", "转个好运圈，所愿皆如期而至。", "#FFB394"],
    ["rb-qilin", "青玉小麒麟", "hidden", "rb-qilin", "踏云而来，把整年的福气送给你。", "#8CE6CC"],
    ["rb-panda", "竹笋小熊猫", "common", "rb-panda", "慢慢嚼，慢慢过，生活不赶路。", "#C4E6B8"],
    ["rb-bird", "朱雀小灯笼", "hidden", "rb-bird", "流光振羽，点亮下一个好季节。", "#FFA878"],
    ["rb-dragon", "薄荷小龙宝", "hidden", "rb-dragon", "抱着小珍珠，守护你的每次出发。", "#90E6CE"],
  ]),
];

export type PetSpecies = {
  id: "mochi" | "puff" | "yuzu" | "star" | "boba";
  name: string;
  title: string;
  hue: string;
  desc: string;
  lines: string[];
};

export const PET_SPECIES: PetSpecies[] = [
  {
    id: "mochi",
    name: "团子猫",
    title: "糯米小白猫",
    hue: "#FFD6E2",
    desc: "软软粘人，最爱蹲在你手账角角打呼噜。",
    lines: ["喵～今天也翻到了好故事吗？", "呼噜呼噜，摸摸头就有灵感啦。", "我替你把小烦恼藏进枕头底下了。", "陪你喝口温水，慢慢来呀。"],
  },
  {
    id: "puff",
    name: "云朵兔",
    title: "垂耳棉花兔",
    hue: "#FFE5EE",
    desc: "竖起长耳朵，替你先听见每一个好消息。",
    lines: ["蹦蹦～今天天气很适合笑一下！", "刚叼来一根甜甜的小胡萝卜。", "悄悄告诉你，运气正在靠近。", "累了就靠着我软软的耳朵休息吧。"],
  },
  {
    id: "yuzu",
    name: "柚子犬",
    title: "元气小柴犬",
    hue: "#FFD38C",
    desc: "永远摇着短尾巴，是乐园里的气氛担当。",
    lines: ["汪！今天也要元气满满出发！", "我帮你守着今天的小幸运呢。", "走累了吗？去草坪晒会太阳吧。", "刚刚闻到好消息的味道啦！"],
  },
  {
    id: "star",
    name: "星尘狐",
    title: "微光小星狐",
    hue: "#C8B8FF",
    desc: "来自夜航星河，尾巴尖藏着一点点星光。",
    lines: ["嘘，今晚的星星在眨眼睛哦。", "把愿望写下来，我替你寄去银河。", "安静的时刻往往最容易遇见好点子。", "尾巴亮一下，送你一颗小幸运。"],
  },
  {
    id: "boba",
    name: "珍珠熊",
    title: "焦糖奶茶熊",
    hue: "#E6C19C",
    desc: "甜度七分刚好的小棕熊，最懂治愈午后。",
    lines: ["叮～你点的微甜好心情送到啦。", "抱抱我，今天辛苦啦。", "来颗QQ弹弹的快乐珍珠吗？", "下午三点，记得伸个懒腰哦。"],
  },
];

export const PET_STAGE_META = [
  { stage: 0, key: "egg", label: "宠物蛋", minXp: 0 },
  { stage: 1, key: "baby", label: "幼崽期", minXp: 20 },
  { stage: 2, key: "grown", label: "成长期", minXp: 80 },
  { stage: 3, key: "crown", label: "王冠形态", minXp: 180 },
] as const;

export function getPetStage(xp: number): (typeof PET_STAGE_META)[number] {
  if (xp >= 180) return PET_STAGE_META[3];
  if (xp >= 80) return PET_STAGE_META[2];
  if (xp >= 20) return PET_STAGE_META[1];
  return PET_STAGE_META[0];
}

export function getPetImage(petId: string, xp: number): string {
  const safeId = PET_SPECIES.some((p) => p.id === petId) ? petId : "mochi";
  const stage = getPetStage(xp).key;
  return `/images/explore/pets/${safeId}-${stage}.webp`;
}

export const PET_DESTINATIONS = [
  { id: "lighthouse", name: "海边灯塔", title: "海风寄来的咸味问候", line: "在薄荷色灯塔下捡到一颗亮贝壳，想着带给你。", stickerId: "mood-sun", dayImage: "/images/explore/pets-v2/sc-lighthouse-day.webp", nightImage: "/images/explore/pets-v2/sc-lighthouse-night.webp" },
  { id: "bookstore", name: "旧书街角", title: "纸页间的下午茶", line: "在二楼窗边晒了一小时太阳，听完一张老唱片。", stickerId: "mood-idea", dayImage: "/images/explore/pets-v2/sc-bookstore-day.webp", nightImage: "/images/explore/pets-v2/sc-bookstore-night.webp" },
  { id: "forest", name: "云端森林", title: "松风与露珠小信", line: "穿过青苔小路遇见会唱歌的风铃，开心转圈圈。", stickerId: "mood-flower", dayImage: "/images/explore/pets-v2/sc-forest-day.webp", nightImage: "/images/explore/pets-v2/sc-forest-night.webp" },
  { id: "market", name: "夜市灯巷", title: "暖灯下的一串小团子", line: "逛完满街糖果色灯笼，把最甜那颗留给了你。", stickerId: "mood-firework", dayImage: "/images/explore/pets-v2/sc-market-day.webp", nightImage: "/images/explore/pets-v2/sc-market-night.webp" },
  { id: "startrain", name: "星河车站", title: "晚班车上的星光", line: "窗外划过一道橘色彗星，默默替你许了个好愿。", stickerId: "mood-goodnight", dayImage: "/images/explore/pets-v2/sc-startrain-day.webp", nightImage: "/images/explore/pets-v2/sc-startrain-night.webp" },
  { id: "onsen", name: "雪山温泉", title: "冒热气的小松树池", line: "泡得脸颊红扑扑，把一片洁白小雪花夹在信封里。", stickerId: "mood-rain", dayImage: "/images/explore/pets-v2/sc-onsen-day.webp", nightImage: "/images/explore/pets-v2/sc-onsen-night.webp" },
  { id: "sakuratram", name: "樱花电车", title: "风吹过粉白车窗", line: "绿色小电车叮当驶过樱花坡，拍下了满满春天。", stickerId: "mood-rainbow", dayImage: "/images/explore/pets-v2/sc-sakuratram-day.webp", nightImage: "/images/explore/pets-v2/sc-sakuratram-night.webp" },
  { id: "sweetville", name: "甜品小镇", title: "糖霜屋檐下的午后", line: "路过奶油蛋糕屋，忍住没偷吃，带回来分享给你。", stickerId: "mood-milktea", dayImage: "/images/explore/pets-v2/sc-sweetville-day.webp", nightImage: "/images/explore/pets-v2/sc-sweetville-night.webp" },
];

export const PET_FOODS = [
  ["food-milk", "温牛奶", 14, 18],
  ["food-cookie", "小熊曲奇", 16, 20],
  ["food-fish", "香烤鱼干", 20, 24],
  ["food-carrot", "脆胡萝卜", 15, 20],
  ["food-cake", "草莓蛋糕", 28, 30],
  ["food-pudding", "焦糖布丁", 22, 24],
  ["food-icecream", "双球脆筒", 20, 26],
  ["food-bento", "饭团便当", 26, 36],
  ["food-peach", "水蜜桃", 16, 18],
  ["food-soup", "蘑菇浓汤", 24, 32],
  ["food-donut", "彩针甜甜圈", 18, 22],
  ["food-candy", "星星硬糖", 12, 16],
  ["food-cheese", "三角奶酪", 16, 20],
  ["food-pancake", "枫糖松饼", 24, 28],
  ["food-juice", "气泡橙汁", 15, 18],
  ["food-honey", "金蜜小罐", 22, 26],
].map(([id, name, xp, hunger]) => ({
  id: String(id),
  name: String(name),
  xp: Number(xp),
  hunger: Number(hunger),
  image: `/images/explore/pets-v2/${id}.webp`,
}));

export const PET_TOYS = [
  ["toy-yarn", "毛线球", 14, 16],
  ["toy-wand", "逗猫棒", 16, 18],
  ["toy-frisbee", "小飞盘", 18, 20],
  ["toy-ball", "波点皮球", 14, 16],
  ["toy-duck", "橡皮小鸭", 15, 18],
  ["toy-bell", "红丝铃铛", 12, 16],
  ["toy-tunnel", "布艺隧道", 20, 22],
  ["toy-swing", "木头秋千", 22, 24],
  ["toy-blocks", "字母积木", 16, 18],
  ["toy-bubbles", "彩虹泡泡", 18, 22],
  ["toy-plush-bear", "布偶小熊", 15, 20],
  ["toy-pinwheel", "糖果风车", 14, 18],
].map(([id, name, mood, bond]) => ({
  id: String(id),
  name: String(name),
  mood: Number(mood),
  bond: Number(bond),
  image: `/images/explore/pets-v2/${id}.webp`,
}));

export const PET_OUTFITS = [
  ["acc-scarf-red", "暖红围巾"],
  ["acc-bow-pink", "粉蝴蝶结"],
  ["acc-hat-straw", "雏菊草帽"],
  ["acc-glasses-round", "琥珀圆镜"],
  ["acc-crown-gold", "珍珠皇冠"],
  ["acc-backpack", "姜黄小包"],
  ["acc-beret-mint", "薄荷贝雷"],
  ["acc-cape-star", "星点披风"],
  ["acc-flower-clip", "花朵发夹"],
  ["acc-bell-collar", "铃铛项圈"],
  ["acc-headphone", "云朵耳机"],
  ["acc-sunglasses", "茶色墨镜"],
].map(([id, name]) => ({
  id: String(id),
  name: String(name),
  image: `/images/explore/pets-v2/${id}.webp`,
}));

export const PET_CARE_ITEMS = [
  ["care-bowl-pink", "粉猫爪食盆"],
  ["care-bowl-mint", "薄荷双格碗"],
  ["care-brush", "木柄梳毛刷"],
  ["care-soap", "泡泡香皂"],
  ["care-towel", "熊耳小浴巾"],
  ["care-shower", "复古小花洒"],
  ["care-cushion", "花瓣圆坐垫"],
  ["care-suitcase", "旅行行李箱"],
].map(([id, name]) => ({
  id: String(id),
  name: String(name),
  image: `/images/explore/pets-v2/${id}.webp`,
}));

export type FurnitureCategory =
  | "desk"
  | "chair"
  | "bed"
  | "storage"
  | "light"
  | "decor"
  | "plant"
  | "living";

export type RoomFurnitureItem = {
  id: string;
  name: string;
  image: string;
  slot: "floor" | "wall" | "deco";
  category: FurnitureCategory;
  comfort: number;
  buff?: "mood" | "xp" | "postcard" | "play";
  /** Realistic physical width as a % of the unified 16:9 stage width at scale=1.0 */
  baseWidthPct: number;
  /** Render in bottom rug layer underneath furniture & pet */
  isRug?: boolean;
  /** Interactive pet zone when dragging the pet near this furniture */
  petZone?: "nap" | "cuddle" | "play";
};

function inferFurniturePhysics(
  id: string,
  slot: "floor" | "wall" | "deco",
  category: FurnitureCategory,
): { baseWidthPct: number; isRug?: boolean; petZone?: "nap" | "cuddle" | "play" } {
  // Rugs: wide flat floor layer beneath furniture & pet
  if (id === "furn-rug" || id.startsWith("rug-")) {
    return { baseWidthPct: id === "rug-cat" ? 21 : 25, isRug: true, petZone: "cuddle" };
  }
  // Beds & large sofas
  if (id === "bed-canopy" || id === "bed-cloud") return { baseWidthPct: 22, petZone: "nap" };
  if (id === "bed-daybed" || id === "chaise-butter") return { baseWidthPct: 20, petZone: "nap" };
  if (id === "furn-sofa" || id === "sofa-mint" || id === "sofa-pink") return { baseWidthPct: 19.5, petZone: "cuddle" };
  if (id === "hammock-mini") return { baseWidthPct: 18, petZone: "play" };
  if (id === "sofa-single") return { baseWidthPct: 13.5, petZone: "cuddle" };
  if (id === "pet-bed-cat" || id === "pet-bed-bear") return { baseWidthPct: 12.5, petZone: "nap" };
  if (id === "beanbag-peach") return { baseWidthPct: 11.5, petZone: "cuddle" };
  if (id === "furn-cushion" || id === "pillow-stack") return { baseWidthPct: 7.8, petZone: "cuddle" };
  if (id === "blanket-basket") return { baseWidthPct: 7.8, petZone: "nap" };

  // Wardrobes / tall cabinets / shelves / big desks & tables
  if (id === "wardrobe-cream" || id === "cabinet-glass") return { baseWidthPct: 15.5 };
  if (id === "furn-shelf" || id === "cubby-cube" || id === "shelf-ladder") return { baseWidthPct: 13.5 };
  if (id === "sideboard-oak" || id === "drawer-mint" || id === "table-picnic" || id === "table-study" || id === "table-oak") {
    return { baseWidthPct: 15 };
  }
  if (id === "desk-mint" || id === "desk-white" || id === "table-vanity" || id === "table-craft" || id === "table-console") {
    return { baseWidthPct: 14.5 };
  }
  if (id === "furn-tea-table" || id === "table-round" || id === "table-coffee-glass" || id === "table-fold" || id === "table-bar") {
    return { baseWidthPct: 12.5 };
  }
  if (id === "table-side" || id === "table-nightstand" || id === "cart-tea" || id === "trunk-vintage") {
    return { baseWidthPct: 10 };
  }

  // Chairs & stools
  if (id === "bench-cream") return { baseWidthPct: 14, petZone: "cuddle" };
  if (id === "chair-egg" || id === "chair-rocking" || id === "chair-velvet") return { baseWidthPct: 12, petZone: "cuddle" };
  if (id === "chair-rattan" || id === "chair-desk" || id === "chair-shell" || id === "chair-wood" || id === "chair-cafe") {
    return { baseWidthPct: 9.8 };
  }
  if (category === "chair") return { baseWidthPct: 7.8 };

  // Floor lamps & tall plants
  if (id === "furn-lamp" || id === "lamp-arch") return { baseWidthPct: 9.5 };
  if (id === "furn-plant" || id === "plant-monstera" || id === "plant-olive" || id === "plant-fern") {
    return { baseWidthPct: 10.5 };
  }
  if (id === "rack-coat") return { baseWidthPct: 9.5 };
  if (id === "plant-hanging") return { baseWidthPct: 10 };

  // Windows, curtains, mirrors & wall art
  if (id === "window-bay" || id === "curtain-lace" || id === "lamp-fairy") return { baseWidthPct: 17 };
  if (id === "furn-window" || id === "window-attic") return { baseWidthPct: 15 };
  if (id === "window-round" || id === "pegboard-wall" || id === "garland-star") return { baseWidthPct: 13.5 };
  if (id === "mirror-wave") return { baseWidthPct: 10.5 };
  if (id === "furn-picture" || id === "poster-botany" || id === "poster-ocean") return { baseWidthPct: 12.5 };
  if (id === "mirror-round") return { baseWidthPct: 10 };
  if (id === "furn-clock" || id === "clock-cuckoo" || id === "calendar-wall" || id === "wreath-berry") {
    return { baseWidthPct: 8.8 };
  }
  if (id === "lamp-wall" || id === "lamp-pendant") return { baseWidthPct: 9 };

  // Small tabletop / living / deco items (radio, books, cups, small lamps, small plants)
  if (id === "furn-radio" || id === "turntable" || id === "coffee-maker" || id === "fishbowl") {
    return { baseWidthPct: 7.6 };
  }
  if (id === "furn-books" || id === "box-wicker" || id === "box-acrylic" || id === "crate-wood") {
    return { baseWidthPct: 7.2 };
  }
  if (slot === "deco") return { baseWidthPct: 6.4 };
  if (category === "plant") return { baseWidthPct: 9 };
  if (category === "light") return { baseWidthPct: 9.5 };
  return { baseWidthPct: 12 };
}

export function getRoomItemBaseWidthPct(kind: "furn" | "box", id: string): number {
  if (kind === "box") return 6.8;
  return ROOM_FURNITURE.find((f) => f.id === id)?.baseWidthPct ?? 10;
}

export const FURNITURE_CATEGORIES: Array<{ id: "all" | FurnitureCategory; label: string }> = [
  { id: "all", label: "全部" },
  { id: "desk", label: "桌几" },
  { id: "chair", label: "椅凳" },
  { id: "bed", label: "床榻沙发" },
  { id: "storage", label: "柜架收纳" },
  { id: "light", label: "灯具窗景" },
  { id: "decor", label: "地毯墙饰" },
  { id: "plant", label: "绿植花艺" },
  { id: "living", label: "厨具摆件" },
];

const RAW_ROOM_FURNITURE: Array<Omit<RoomFurnitureItem, "baseWidthPct" | "isRug" | "petZone">> = [
  // Original 12 (V6)
  { id: "furn-sofa", name: "奶油小沙发", image: "/images/explore/room/furn-sofa.webp", slot: "floor", category: "bed", comfort: 12, buff: "mood" },
  { id: "furn-lamp", name: "百褶落地灯", image: "/images/explore/room/furn-lamp.webp", slot: "floor", category: "light", comfort: 8, buff: "postcard" },
  { id: "furn-plant", name: "琴叶榕绿植", image: "/images/explore/room/furn-plant.webp", slot: "floor", category: "plant", comfort: 9, buff: "mood" },
  { id: "furn-rug", name: "杏色波浪毯", image: "/images/explore/room/furn-rug.webp", slot: "floor", category: "decor", comfort: 10, buff: "mood" },
  { id: "furn-shelf", name: "胡桃木书架", image: "/images/explore/room/furn-shelf.webp", slot: "floor", category: "storage", comfort: 11, buff: "postcard" },
  { id: "furn-window", name: "拱形蓝天窗", image: "/images/explore/room/furn-window.webp", slot: "wall", category: "light", comfort: 12, buff: "postcard" },
  { id: "furn-clock", name: "薄荷小挂钟", image: "/images/explore/room/furn-clock.webp", slot: "wall", category: "decor", comfort: 6 },
  { id: "furn-tea-table", name: "云朵矮茶几", image: "/images/explore/room/furn-tea-table.webp", slot: "floor", category: "desk", comfort: 9, buff: "xp" },
  { id: "furn-cushion", name: "花朵小抱枕", image: "/images/explore/room/furn-cushion.webp", slot: "deco", category: "bed", comfort: 7, buff: "play" },
  { id: "furn-radio", name: "复古小收音", image: "/images/explore/room/furn-radio.webp", slot: "deco", category: "living", comfort: 8, buff: "mood" },
  { id: "furn-picture", name: "晚霞小挂画", image: "/images/explore/room/furn-picture.webp", slot: "wall", category: "decor", comfort: 7 },
  { id: "furn-books", name: "丝带精装书", image: "/images/explore/room/furn-books.webp", slot: "deco", category: "living", comfort: 6, buff: "postcard" },
  // 100 NEW V7 Furniture (room-v2/)
  ...([
    // desk (14)
    ["table-oak", "原木方餐桌", "floor", "desk", 10, "xp"],
    ["table-round", "奶油圆茶几", "floor", "desk", 9, "xp"],
    ["desk-mint", "薄荷小书桌", "floor", "desk", 12, "postcard"],
    ["desk-white", "奶白写字桌", "floor", "desk", 11, "postcard"],
    ["table-side", "核桃木边几", "floor", "desk", 6],
    ["table-console", "奶油玄关桌", "floor", "desk", 8],
    ["table-vanity", "粉色梳妆台", "floor", "desk", 13, "mood"],
    ["table-coffee-glass", "波浪玻璃几", "floor", "desk", 10, "mood"],
    ["table-fold", "折叠野餐桌", "floor", "desk", 7, "play"],
    ["table-craft", "手工木桌", "floor", "desk", 11, "play"],
    ["table-nightstand", "奶黄床头柜", "floor", "desk", 7],
    ["table-bar", "迷你吧台桌", "floor", "desk", 10, "xp"],
    ["table-study", "胡桃阅读桌", "floor", "desk", 13, "postcard"],
    ["table-picnic", "格纹长餐桌", "floor", "desk", 11, "xp"],
    // chair (14)
    ["chair-wood", "日式小餐椅", "floor", "chair", 6],
    ["chair-velvet", "珊瑚扶手椅", "floor", "chair", 10, "mood"],
    ["stool-mushroom", "蘑菇圆矮凳", "floor", "chair", 8, "play"],
    ["stool-cloud", "云朵小矮凳", "floor", "chair", 8, "mood"],
    ["chair-rattan", "藤编靠背椅", "floor", "chair", 9],
    ["chair-desk", "薄荷学习椅", "floor", "chair", 9, "postcard"],
    ["chair-rocking", "暖木摇摇椅", "floor", "chair", 12, "mood"],
    ["bench-cream", "奶油长凳", "floor", "chair", 9],
    ["stool-knit", "针织圆墩凳", "floor", "chair", 7, "mood"],
    ["chair-egg", "蛋壳吊篮椅", "floor", "chair", 14, "mood"],
    ["chair-cafe", "藤面咖啡椅", "floor", "chair", 7],
    ["stool-step", "两层小踏凳", "floor", "chair", 5],
    ["chair-shell", "贝壳梳妆椅", "floor", "chair", 10, "mood"],
    ["beanbag-peach", "蜜桃豆袋", "floor", "chair", 11, "play"],
    // bed (12)
    ["bed-cloud", "云朵双人床", "floor", "bed", 18, "mood"],
    ["bed-canopy", "薄纱幔帐床", "floor", "bed", 20, "mood"],
    ["bed-daybed", "午睡单人床", "floor", "bed", 14, "mood"],
    ["sofa-mint", "薄荷双人沙发", "floor", "bed", 14, "mood"],
    ["sofa-pink", "草莓毛绒沙发", "floor", "bed", 15, "mood"],
    ["sofa-single", "焦糖单人沙发", "floor", "bed", 11, "mood"],
    ["chaise-butter", "奶黄贵妃榻", "floor", "bed", 14, "mood"],
    ["pet-bed-cat", "猫耳宠物窝", "floor", "bed", 16, "mood"],
    ["pet-bed-bear", "小熊宠物窝", "floor", "bed", 16, "mood"],
    ["hammock-mini", "室内小吊床", "floor", "bed", 15, "play"],
    ["pillow-stack", "抱枕小山堆", "deco", "bed", 8, "play"],
    ["blanket-basket", "毛毯收纳篮", "deco", "bed", 7, "mood"],
    // storage (14)
    ["shelf-ladder", "梯形展示架", "wall", "storage", 9],
    ["cabinet-glass", "玻璃手办柜", "wall", "storage", 14, "postcard"],
    ["drawer-mint", "薄荷五斗柜", "floor", "storage", 10],
    ["wardrobe-cream", "奶油双门衣柜", "wall", "storage", 12],
    ["sideboard-oak", "橡木餐边柜", "floor", "storage", 11, "xp"],
    ["box-wicker", "藤编收纳箱", "deco", "storage", 6],
    ["box-acrylic", "亚克力展盒", "deco", "storage", 8, "postcard"],
    ["crate-wood", "木条杂物箱", "deco", "storage", 5],
    ["pegboard-wall", "墙面洞洞板", "wall", "storage", 9, "play"],
    ["rack-coat", "原木挂衣架", "floor", "storage", 8],
    ["cart-tea", "茶点小推车", "floor", "storage", 10, "xp"],
    ["cubby-cube", "九宫格收纳柜", "wall", "storage", 11],
    ["trunk-vintage", "复古大皮箱", "floor", "storage", 9, "postcard"],
    ["tray-organizer", "波浪收纳托盘", "deco", "storage", 5],
    // light (12)
    ["lamp-mushroom", "琥珀蘑菇灯", "deco", "light", 9, "mood"],
    ["lamp-cat", "白猫小夜灯", "deco", "light", 10, "mood"],
    ["lamp-arch", "黄铜落地灯", "floor", "light", 10],
    ["lamp-wall", "百褶小壁灯", "wall", "light", 8],
    ["lamp-pendant", "花苞玻璃吊灯", "wall", "light", 11],
    ["lamp-sunset", "晚霞氛围灯", "deco", "light", 12, "mood"],
    ["lamp-fairy", "星芒小串灯", "wall", "light", 10, "play"],
    ["lamp-desk-green", "复古绿台灯", "deco", "light", 9, "postcard"],
    ["window-round", "晴空小舷窗", "wall", "light", 11, "postcard"],
    ["window-bay", "奶油小飘窗", "wall", "light", 15, "postcard"],
    ["window-attic", "星空斜天窗", "wall", "light", 14, "postcard"],
    ["curtain-lace", "蕾丝蝴蝶窗帘", "wall", "light", 8, "mood"],
    // decor (12)
    ["rug-daisy", "雏菊毛绒毯", "floor", "decor", 10, "mood"],
    ["rug-cloud", "软云小地毯", "floor", "decor", 10, "mood"],
    ["rug-check", "焦糖格纹毯", "floor", "decor", 9],
    ["rug-cat", "猫爪可爱垫", "floor", "decor", 10, "play"],
    ["mirror-wave", "波浪全身镜", "wall", "decor", 11],
    ["mirror-round", "金框蝴蝶圆镜", "wall", "decor", 9],
    ["poster-botany", "水彩植物画", "wall", "decor", 7],
    ["poster-ocean", "海景帆船画", "wall", "decor", 8, "postcard"],
    ["garland-star", "星星挂旗串", "wall", "decor", 8, "play"],
    ["wreath-berry", "浆果小花环", "wall", "decor", 7],
    ["clock-cuckoo", "布谷鸟挂钟", "wall", "decor", 8],
    ["calendar-wall", "插画挂墙历", "wall", "decor", 6],
    // plant (10)
    ["plant-monstera", "龟背竹盆栽", "floor", "plant", 10, "mood"],
    ["plant-cactus", "开花仙人掌", "deco", "plant", 7],
    ["plant-olive", "小橄榄树", "floor", "plant", 11, "mood"],
    ["plant-fern", "波士顿蕨", "floor", "plant", 8],
    ["plant-tulip", "郁金香花瓶", "deco", "plant", 9, "mood"],
    ["plant-sunflower", "向日葵陶罐", "deco", "plant", 9, "play"],
    ["plant-sakura", "樱花小白瓶", "deco", "plant", 10, "postcard"],
    ["plant-bamboo", "富贵竹小罐", "deco", "plant", 7],
    ["plant-succulent", "多肉木花槽", "deco", "plant", 7],
    ["plant-hanging", "绿萝垂吊篮", "wall", "plant", 9, "mood"],
    // living (12)
    ["teapot-cream", "奶油下午茶壶", "deco", "living", 8, "xp"],
    ["cup-set", "叠放马克杯", "deco", "living", 6, "xp"],
    ["toaster-mint", "薄荷面包机", "deco", "living", 8, "xp"],
    ["kettle-retro", "复古鹅颈壶", "deco", "living", 7, "xp"],
    ["cake-stand", "草莓蛋糕架", "deco", "living", 10, "xp"],
    ["coffee-maker", "奶油咖啡机", "deco", "living", 11, "xp"],
    ["globe-mini", "迷你地球仪", "deco", "living", 9, "postcard"],
    ["turntable", "黑胶唱片机", "deco", "living", 12, "mood"],
    ["camera-shelf", "胶片相机摆件", "deco", "living", 8, "postcard"],
    ["candle-trio", "香薰蜡烛组", "deco", "living", 8, "mood"],
    ["fishbowl", "双金鱼鱼缸", "deco", "living", 11, "play"],
    ["music-note-box", "旋转木马音盒", "deco", "living", 12, "play"],
  ] as const).map(([id, name, slot, category, comfort, buff]) => ({
    id,
    name,
    image: `/images/explore/room-v2/${id}.webp`,
    slot,
    category,
    comfort,
    ...(buff ? { buff } : {}),
  })),
];

export const ROOM_FURNITURE: RoomFurnitureItem[] = RAW_ROOM_FURNITURE.map((item) => ({
  ...item,
  ...inferFurniturePhysics(item.id, item.slot, item.category),
}));

export const ROOM_SKINS = [
  { id: "cream", label: "奶油阳光", bgImage: "/images/explore/room-bg/bg-sunroom.webp", backdrop: "#E5C8A6", floorLinePct: 68, wall: "linear-gradient(180deg,#F9F1E4 0%,#EFE0C8 68%,#DFC5A2 68%,#CFAF88 100%)", ink: "#3A2B1D" },
  { id: "mint", label: "薄荷书房", bgImage: "/images/explore/room-bg/bg-mintcafe.webp", backdrop: "#BFCBB0", floorLinePct: 66, wall: "linear-gradient(180deg,#E5F3EE 0%,#CDE6DD 66%,#B9CDBF 66%,#9FB7A7 100%)", ink: "#1F3B33" },
  { id: "peach", label: "蜜桃甜屋", bgImage: "/images/explore/room-bg/bg-peachloft.webp", backdrop: "#D79E92", floorLinePct: 80, wall: "linear-gradient(180deg,#FBEAEF 0%,#F3D1DC 80%,#DEC4BE 80%,#CBA9A2 100%)", ink: "#472330" },
  { id: "night", label: "星夜阁楼", bgImage: "/images/explore/room-bg/bg-nightattic.webp", backdrop: "#211C28", floorLinePct: 70, wall: "linear-gradient(180deg,#1F233A 0%,#2B304F 70%,#2A211F 70%,#1E1715 100%)", ink: "#F5F1E6" },
] as const;

export const ROOM_PRESETS = [
  {
    id: "sun-living",
    label: "奶油客厅",
    skin: "cream",
    items: [
      { uid: "pr-w", kind: "furn" as const, id: "window-bay", x: 52, y: 36, scale: 1.08 },
      { uid: "pr-r", kind: "furn" as const, id: "rug-daisy", x: 50, y: 92, scale: 1.08 },
      { uid: "pr-s", kind: "furn" as const, id: "furn-sofa", x: 46, y: 76, scale: 1.04 },
      { uid: "pr-t", kind: "furn" as const, id: "table-round", x: 51, y: 88, scale: 0.92 },
      { uid: "pr-l", kind: "furn" as const, id: "lamp-arch", x: 24, y: 76, scale: 1.05 },
      { uid: "pr-p", kind: "furn" as const, id: "plant-monstera", x: 78, y: 76, scale: 1.0 },
      { uid: "pr-pb", kind: "furn" as const, id: "pet-bed-cat", x: 26, y: 91, scale: 0.96 },
    ],
  },
  {
    id: "mint-study",
    label: "薄荷书房",
    skin: "mint",
    items: [
      { uid: "ms-w", kind: "furn" as const, id: "window-round", x: 64, y: 32, scale: 1.0 },
      { uid: "ms-sh", kind: "furn" as const, id: "shelf-ladder", x: 22, y: 73, scale: 1.08 },
      { uid: "ms-dk", kind: "furn" as const, id: "desk-mint", x: 54, y: 74, scale: 1.05 },
      { uid: "ms-ch", kind: "furn" as const, id: "chair-desk", x: 55, y: 86, scale: 0.98 },
      { uid: "ms-lp", kind: "furn" as const, id: "lamp-desk-green", x: 46, y: 63, scale: 0.9 },
      { uid: "ms-rg", kind: "furn" as const, id: "rug-check", x: 54, y: 93, scale: 1.06 },
      { uid: "ms-pl", kind: "furn" as const, id: "plant-olive", x: 82, y: 74, scale: 1.02 },
    ],
  },
  {
    id: "peach-sweet",
    label: "甜品茶角",
    skin: "peach",
    items: [
      { uid: "ps-rg", kind: "furn" as const, id: "rug-cloud", x: 50, y: 95, scale: 1.1 },
      { uid: "ps-sf", kind: "furn" as const, id: "sofa-pink", x: 32, y: 86, scale: 1.02 },
      { uid: "ps-cr", kind: "furn" as const, id: "cart-tea", x: 74, y: 86, scale: 1.0 },
      { uid: "ps-tb", kind: "furn" as const, id: "table-coffee-glass", x: 53, y: 92, scale: 0.94 },
      { uid: "ps-ck", kind: "furn" as const, id: "cake-stand", x: 53, y: 84, scale: 0.88 },
      { uid: "ps-cf", kind: "furn" as const, id: "coffee-maker", x: 74, y: 74, scale: 0.84 },
    ],
  },
  {
    id: "night-attic",
    label: "星夜阁楼",
    skin: "night",
    items: [
      { uid: "na-w", kind: "furn" as const, id: "window-attic", x: 50, y: 31, scale: 1.08 },
      { uid: "na-bd", kind: "furn" as const, id: "bed-canopy", x: 33, y: 80, scale: 1.05 },
      { uid: "na-rg", kind: "furn" as const, id: "rug-cat", x: 65, y: 93, scale: 1.06 },
      { uid: "na-sl", kind: "furn" as const, id: "lamp-sunset", x: 78, y: 77, scale: 0.98 },
      { uid: "na-fs", kind: "furn" as const, id: "lamp-fairy", x: 50, y: 42, scale: 1.12 },
      { uid: "na-tt", kind: "furn" as const, id: "turntable", x: 68, y: 86, scale: 0.95 },
    ],
  },
];

export function computeRoomComfort(layout: Array<{ kind: string; id: string }>): {
  score: number;
  moodBonus: number;
  xpBonus: number;
  postcardBonus: number;
  playBonus: number;
  tags: string[];
} {
  let score = 0;
  let moodCount = 0;
  let xpCount = 0;
  let postCount = 0;
  let playCount = 0;
  const fMap = new Map(ROOM_FURNITURE.map((f) => [f.id, f]));
  for (const it of layout) {
    if (it.kind === "box") {
      score += 8;
      continue;
    }
    const f = fMap.get(it.id);
    if (!f) continue;
    score += f.comfort;
    if (f.buff === "mood") moodCount += 1;
    if (f.buff === "xp") xpCount += 1;
    if (f.buff === "postcard") postCount += 1;
    if (f.buff === "play") playCount += 1;
  }
  const tags: string[] = [];
  if (xpCount > 0) tags.push(`喂食成长 +${Math.min(12, xpCount * 3)}`);
  if (moodCount > 0) tags.push(`心情恢复 +${Math.min(15, moodCount * 3)}`);
  if (postCount > 0) tags.push(`明信片稀有度 +${Math.min(40, postCount * 10)}%`);
  if (playCount > 0) tags.push(`互动亲密 +${Math.min(10, playCount * 2)}`);
  return {
    score,
    moodBonus: Math.min(15, moodCount * 3),
    xpBonus: Math.min(12, xpCount * 3),
    postcardBonus: Math.min(40, postCount * 10),
    playBonus: Math.min(10, playCount * 2),
    tags,
  };
}

export const PROP_ICONS = {
  tierBronze: "/images/explore/props/tier-bronze.webp",
  tierSilver: "/images/explore/props/tier-silver.webp",
  tierGold: "/images/explore/props/tier-gold.webp",
  tierStar: "/images/explore/props/tier-star.webp",
  tierMaster: "/images/explore/props/tier-master.webp",
  chestWood: "/images/explore/props/chest-wood.webp",
  chestSilver: "/images/explore/props/chest-silver.webp",
  chestGold: "/images/explore/props/chest-gold.webp",
  key: "/images/explore/props/prop-key.webp",
  makeup: "/images/explore/props/prop-makeup.webp",
  ticket: "/images/explore/props/prop-ticket.webp",
  shard: "/images/explore/props/prop-shard.webp",
  bell: "/images/explore/props/prop-bell.webp",
  letter: "/images/explore/props/prop-letter.webp",
  hug: "/images/explore/props/prop-hug.webp",
  quiz: "/images/explore/props/prop-quiz.webp",
  camera: "/images/explore/props/prop-camera.webp",
  trophy: "/images/explore/props/prop-trophy.webp",
  crown: "/images/explore/props/prop-crown.webp",
  postcard: "/images/explore/props/prop-postcard.webp",
} as const;

export type CollectorTier = {
  id: string;
  label: string;
  minCount: number;
  icon: string;
  hue: string;
  perk: string;
};

export const COLLECTOR_TIERS: CollectorTier[] = [
  { id: "bronze", label: "青铜收藏家", minCount: 0, icon: PROP_ICONS.tierBronze, hue: "#D5A177", perk: "每日免费 1 抽" },
  { id: "silver", label: "白银收藏家", minCount: 10, icon: PROP_ICONS.tierSilver, hue: "#CBD7E6", perk: "碎片合成加速体验" },
  { id: "gold", label: "黄金收藏家", minCount: 28, icon: PROP_ICONS.tierGold, hue: "#FFD87A", perk: "解锁金色展台徽记" },
  { id: "star", label: "星耀收藏家", minCount: 56, icon: PROP_ICONS.tierStar, hue: "#BDA8FF", perk: "每日好运加成光环" },
  { id: "master", label: "大师收藏家", minCount: 90, icon: PROP_ICONS.tierMaster, hue: "#FFE79B", perk: "黑卡殿堂专属头衔" },
];

export function computeCollectorTier(ownedCount: number): {
  current: CollectorTier;
  next: CollectorTier | null;
  progressPct: number;
} {
  let current = COLLECTOR_TIERS[0];
  let next: CollectorTier | null = COLLECTOR_TIERS[1];
  for (let i = 0; i < COLLECTOR_TIERS.length; i += 1) {
    if (ownedCount >= COLLECTOR_TIERS[i].minCount) {
      current = COLLECTOR_TIERS[i];
      next = COLLECTOR_TIERS[i + 1] || null;
    }
  }
  const progressPct = next
    ? Math.min(100, Math.round(((ownedCount - current.minCount) / Math.max(1, next.minCount - current.minCount)) * 100))
    : 100;
  return { current, next, progressPct };
}

/** Daily lucky color & item bonus based on Beijing date string. */
export function getDailyLuckyBonus(dateStr: string): {
  colorName: string;
  colorHex: string;
  itemName: string;
  tip: string;
  rewardLabel: string;
} {
  const pool = [
    { colorName: "奶黄", colorHex: "#FFE08A", itemName: "一杯温茶", tip: "慢一点决定，今天更容易踩中好节奏。", rewardLabel: "+1 糖果碎片" },
    { colorName: "薄荷", colorHex: "#8BE6CE", itemName: "旧书一页", tip: "清爽的心情是最好的幸运符。", rewardLabel: "+1 扭蛋券" },
    { colorName: "樱粉", colorHex: "#FFB3C6", itemName: "小甜点", tip: "给今天的自己多一点点偏爱。", rewardLabel: "+1 糖果碎片" },
    { colorName: "海盐蓝", colorHex: "#9BD8FF", itemName: "窗边散步", tip: "抬头看一眼云，灵感就会飘过来。", rewardLabel: "+1 扭蛋券" },
    { colorName: "柔紫", colorHex: "#C8B8FF", itemName: "老歌单", tip: "温柔地收尾今天，明天更有力量。", rewardLabel: "+1 糖果碎片" },
  ];
  let h = 0;
  for (let i = 0; i < dateStr.length; i += 1) h = (h * 31 + dateStr.charCodeAt(i)) >>> 0;
  return pool[h % pool.length];
}

/** Weekend featured series boost (Sat/Sun in Beijing time). */
export function getWeekendFeaturedSeries(dateStr: string): {
  active: boolean;
  seriesId: string;
  seriesName: string;
  tip: string;
} {
  const d = new Date(`${dateStr}T12:00:00+08:00`);
  const day = d.getUTCDay();
  const active = day === 0 || day === 6;
  const featuredList = [
    { id: "nightmarket", name: "夜市小吃街" },
    { id: "potion", name: "魔法药水铺" },
    { id: "auspicious", name: "祥云瑞兽馆" },
    { id: "camping", name: "露营小森林" },
    { id: "musicbox", name: "音乐八音盒" },
    { id: "konbini", name: "甜品便利店" },
  ];
  const weekIdx = Math.floor(d.getTime() / (7 * 86400 * 1000)) % featuredList.length;
  const pick = featuredList[Math.abs(weekIdx)];
  return {
    active,
    seriesId: pick.id,
    seriesName: pick.name,
    tip: active ? `周末概率UP：「${pick.name}」出现几率翻倍` : `本周末预告：「${pick.name}」将开启概率UP`,
  };
}

export type TriviaQuestion = {
  id: string;
  q: string;
  options: [string, string, string];
  answer: number;
  fact: string;
};

export const DAILY_TRIVIA_BANK: TriviaQuestion[] = [
  { id: "t1", q: "在黑卡乐园里，多少张主站翻卡可以换 1 张扭蛋券？", options: ["每 2 张", "每 3 张", "每 5 张"], answer: 1, fact: "每天最多可领 5 张翻卡扭蛋券哦。" },
  { id: "t2", q: "收集重复盲盒得到的碎片，攒够几枚能直接换未拥有款式？", options: ["2 枚", "3 枚", "6 枚"], answer: 1, fact: "3 枚糖果碎片就能稳稳抱走心仪款！" },
  { id: "t3", q: "黑卡盲盒扭蛋机的隐藏款保底机制是最多多少抽？", options: ["10 抽", "20 抽", "50 抽"], answer: 1, fact: "第 20 抽必出稀有/隐藏好礼，进度随时可看。" },
  { id: "t4", q: "以下哪一项最适合放进「桌面手账墙」自由拖拽？", options: ["只有纯文字", "盲盒、贴纸与印章", "只有背景色"], answer: 1, fact: "手账墙支持全部贴纸、印章、已拆盲盒和手写字。" },
  { id: "t5", q: "宠物在乐园里共有几个进化形态？", options: ["2 个", "3 个", "4 个"], answer: 2, fact: "从宠物蛋、幼崽、成长一路养成到王冠形态。" },
  { id: "t6", q: "想要把自己的展台分享给朋友点「贴抱抱」，需要发给对方什么？", options: ["6 位参观口令", "账号密码", "邮箱地址"], answer: 0, fact: "用 6 位参观口令就能安全串门贴抱抱！" },
  { id: "t7", q: "以下哪个成语和「夜航甜点铺」最搭？", options: ["苦尽甘来", "甜而不腻", "画饼充饥"], answer: 1, fact: "适度的甜感最能点亮日常好心情。" },
  { id: "t8", q: "「三合一升阶工坊」需要几款重复普通盲盒才能合成？", options: ["2 款", "3 款", "4 款"], answer: 1, fact: "凑齐 3 份重复款就能向更高稀有度冲刺！" },
];

export function getTodayTrivia(dateStr: string): TriviaQuestion {
  let h = 0;
  for (let i = 0; i < dateStr.length; i += 1) h = (h * 131 + dateStr.charCodeAt(i)) >>> 0;
  return DAILY_TRIVIA_BANK[h % DAILY_TRIVIA_BANK.length];
}

export const CHECKIN_MILESTONES = [
  { day: 3, reward: "ticket", amount: 1, label: "1 张扭蛋券" },
  { day: 7, reward: "shard", amount: 2, label: "2 枚碎片" },
  { day: 14, reward: "ticket", amount: 2, label: "2 张扭蛋券" },
  { day: 21, reward: "shard", amount: 4, label: "4 枚碎片 + 满签纪念" },
] as const;

export function getThreeStarMilestones(stats: {
  ownedCount: number;
  checkinCount: number;
  petXp: number;
  roomCount: number;
}) {
  return [
    {
      id: "collect",
      label: "盲盒收藏家",
      value: stats.ownedCount,
      targets: [5, 25, 60] as const,
      unit: "款",
    },
    {
      id: "checkin",
      label: "手账打卡星",
      value: stats.checkinCount,
      targets: [3, 7, 21] as const,
      unit: "天",
    },
    {
      id: "pet",
      label: "软萌饲养员",
      value: stats.petXp,
      targets: [20, 80, 180] as const,
      unit: "成长",
    },
    {
      id: "room",
      label: "小屋布景师",
      value: stats.roomCount,
      targets: [3, 6, 12] as const,
      unit: "件",
    },
  ].map((m) => {
    const stars = m.targets.filter((t) => m.value >= t).length;
    return { ...m, stars };
  });
}


export const BLIND_BOX_SERIES: BlindBoxSeries[] = [
  { id: "classic", name: "星夜首发", tagline: "黑卡第一弹经典小物", hue: "#FFE08A", unlockThemeId: "ink", rewardLabel: "水墨底纸镶边" },
  { id: "dessert", name: "夜航甜点铺", tagline: "蓬松奶油与微甜梦境", hue: "#FFB3C6", unlockThemeId: "risograph", rewardLabel: "草莓粉纸边框" },
  { id: "camera", name: "口袋相机局", tagline: "咔嚓定格柔软瞬间", hue: "#9BD8FF", unlockThemeId: "ticket", rewardLabel: "复古胶片框" },
  { id: "animal", name: "云端小动物", tagline: "毛茸茸的治愈小同伴", hue: "#FFD39B", unlockThemeId: "cream", rewardLabel: "奶油暖绒框" },
  { id: "forest", name: "森林治愈屋", tagline: "青苔与风铃的轻呼吸", hue: "#8BE6CE", unlockThemeId: "emerald", rewardLabel: "翡翠森林框" },
  { id: "stationery", name: "复古文具盒", tagline: "钢笔火漆与手账纸香", hue: "#F3C47E", unlockThemeId: "collage", rewardLabel: "手账拼贴框" },
  { id: "cosmos", name: "星河奇遇记", tagline: "装着星沙的小宇宙", hue: "#CBAEFF", unlockThemeId: "prism", rewardLabel: "暗夜棱镜框" },
  { id: "teatime", name: "午后茶歇馆", tagline: "温热茶烟与玻璃汽水", hue: "#FFA8B8", unlockThemeId: "amber", rewardLabel: "暖琥珀茶框" },
  { id: "seaside", name: "海边汽水摊", tagline: "咸海风与冰爽贝壳", hue: "#7AD8FF", unlockThemeId: "emerald", rewardLabel: "海风玻璃框" },
  { id: "hidden_vault", name: "珠光隐藏柜", tagline: "流光溢彩的限量奇迹", hue: "#FFE69C", unlockThemeId: "prism", rewardLabel: "珠光典藏框" },
  ...V6_BLIND_BOX_SERIES,
];

export type BlindBoxItem = {
  id: string;
  name: string;
  seriesId: string;
  rarity: RarityCode;
  image: string;
  line: string;
  hue: string;
  buff?: BlindBoxBuff;
};

type RawItem = [string, string, RarityCode, string, string, string, BlindBoxBuff?];

function buildSeries(seriesId: string, dir: string, rows: RawItem[]): BlindBoxItem[] {
  return rows.map(([id, name, rarity, file, line, hue, buff]) => ({
    id,
    name,
    seriesId,
    rarity,
    image: `/images/explore/${dir}/${file}.webp`,
    line,
    hue,
    buff,
  }));
}

export const BLIND_BOX_CATALOG: BlindBoxItem[] = [
  // 1. Classic First Wave (10 existing assets -> first 8 in classic, 2 SSR moved into hidden_vault so every series has 8!)
  ...buildSeries("classic", "gacha", [
    ["rainbow-cloud", "彩虹棉花云", "rare", "gacha-rainbow-cloud", "把今天的烦恼，轻轻晾在软云上。", "#9EDBFF"],
    ["lucky-cat", "奶油招财猫", "epic", "gacha-lucky-cat", "好灵感和好运气，今天都朝你招手。", "#FFE08A", { type: "lucky_flip", label: "今日翻卡幸运加倍" }],
    ["star-camera", "星光拍立得", "rare", "gacha-star-camera", "咔嚓一下，留住今天最温柔的一瞬。", "#FFB3C6"],
    ["night-lantern", "琉璃小灯笼", "epic", "gacha-night-lantern", "夜色再深，心里也为你留一盏小暖灯。", "#FFC38B"],
    ["tea-cup", "薄荷小茶杯", "common", "gacha-tea-cup", "先喝口温热的茶，灵感从来不急。", "#8BE6CE"],
    ["origami-plane", "果冻纸飞机", "common", "gacha-origami-plane", "寄出一个小念头，看看风会吹去哪。", "#9BD8FF"],
    ["mini-book", "樱花小诗集", "rare", "gacha-mini-book", "日子不必惊天动地，读懂一页就够。", "#FFB8D0"],
    ["music-box", "琥珀八音盒", "epic", "gacha-music-box", "轻轻旋两圈，把情绪调回温柔频率。", "#F3C47E"],
  ]),
  // 2. Dessert (8 new)
  ...buildSeries("dessert", "gacha-v2", [
    ["ds-macaron", "草莓马卡龙", "common", "ds-macaron", "今天也需要一点粉粉的甜。", "#FFB8CF"],
    ["ds-pudding", "焦糖小布丁", "common", "ds-pudding", "晃一晃，把不开心都弹走。", "#FFD28B"],
    ["ds-dorayaki", "抹茶铜锣烧", "rare", "ds-dorayaki", "软软糯糯的午后最适合发呆。", "#A5DFB2"],
    ["ds-donut", "星空甜甜圈", "rare", "ds-donut", "给平凡周三咬开一道亮光。", "#9CC8FF"],
    ["ds-croissant", "月亮牛角包", "common", "ds-croissant", "早起一口酥脆，好运自动开机。", "#F7CF9A"],
    ["ds-souffle", "云朵舒芙蕾", "epic", "ds-souffle", "像踩在刚晒好的被子上一样软。", "#FFE7D4"],
    ["ds-parfait", "桃子芭菲杯", "rare", "ds-parfait", "一层甜，一层冰，一层好心情。", "#FFC1D0"],
    ["ds-rollcake", "奶油草莓卷", "epic", "ds-rollcake", "把温柔卷进每一圈日常里。", "#FFBBC2"],
  ]),
  // 3. Camera (8 new)
  ...buildSeries("camera", "gacha-v2", [
    ["cm-film", "复古胶片机", "rare", "cm-film", "留白也是好故事的一部分。", "#B9C9DA"],
    ["cm-snowglobe", "迷你雪花球", "epic", "cm-snowglobe", "轻轻摇晃，雪花替你慢下来。", "#BFE8FF"],
    ["cm-projector", "口袋放映机", "epic", "cm-projector", "今晚在心里放一场老电影。", "#E3C899"],
    ["cm-telescope", "星芒望远镜", "rare", "cm-telescope", "把目光放远，小石头就变小了。", "#9EC4F6"],
    ["cm-cassette", "蜜桃磁带机", "common", "cm-cassette", "倒回副歌，心情也跟着亮起来。", "#FFB9C4"],
    ["cm-lens", "琉璃小镜头", "common", "cm-lens", "换个角度，世界立刻变得鲜活。", "#A8D5E5"],
    ["cm-tv", "奶白小电视", "rare", "cm-tv", "只播映今天最让你微笑的片段。", "#F4E2BE"],
    ["cm-vinyl", "薄荷唱片机", "epic", "cm-vinyl", "针尖落下的那一秒，世界安静了。", "#9EE5D5"],
  ]),
  // 4. Animal (8 new)
  ...buildSeries("animal", "gacha-v2", [
    ["an-bunny", "奶油垂耳兔", "rare", "an-bunny", "竖起耳朵，听听好消息靠近。", "#FFD6E2"],
    ["an-shiba", "柴犬软抱枕", "common", "an-shiba", "揉揉脸颊，烦恼自动减半。", "#F7CA8C"],
    ["an-whale", "海盐小蓝鲸", "epic", "an-whale", "慢悠悠游过一整片星海。", "#9CD3FA"],
    ["an-owl", "睡帽猫头鹰", "rare", "an-owl", "熬夜读完这页就去睡觉哦。", "#C6B8F5"],
    ["an-frog", "雨衣小青蛙", "common", "an-frog", "下雨天也可以踩出彩虹水花。", "#A6E4B4"],
    ["an-duck", "泡泡小黄鸭", "common", "an-duck", "泡个热水澡，明天从零出发。", "#FFE284"],
    ["an-cat-box", "纸箱小橘猫", "rare", "an-cat-box", "小小一个角落就能长出安全感。", "#FFC288"],
    ["an-penguin", "围巾小企鹅", "epic", "an-penguin", "再冷的日子也有暖绒绒陪着。", "#B6D8F8"],
  ]),
  // 5. Forest (8 new)
  ...buildSeries("forest", "gacha-v2", [
    ["fr-mushroom", "露珠蘑菇屋", "rare", "fr-mushroom", "雨后总会长出意外的小惊喜。", "#FFAFA2"],
    ["fr-clover", "四叶草玻璃罐", "epic", "fr-clover", "好运气正在罐子里偷偷发芽。", "#9AE4BC"],
    ["fr-windchime", "青瓷小风铃", "common", "fr-windchime", "微风一吹，烦恼就散去啦。", "#A7E5E8"],
    ["fr-acorn", "橡果小暖灯", "common", "fr-acorn", "收集一点点光，就足够照亮前路。", "#E7B98A"],
    ["fr-sprout", "微笑小嫩芽", "common", "fr-sprout", "不必着急开花，长大本来就需要时间。", "#A9EA9F"],
    ["fr-pinecone", "糖霜小松果", "rare", "fr-pinecone", "把秋天的香气留到整个冬天。", "#D9B08C"],
    ["fr-leafboat", "叶脉小纸船", "rare", "fr-leafboat", "顺着溪流，飘向未知的好风景。", "#8FDCC4"],
    ["fr-birdhouse", "草莓小鸟屋", "epic", "fr-birdhouse", "随时欢迎一只唱歌的好心情住进来。", "#FFB4C6"],
  ]),
  // 6. Stationery (8 new)
  ...buildSeries("stationery", "gacha-v2", [
    ["st-ink", "宝石墨水瓶", "rare", "st-ink", "每一句认真的话都值得落纸。", "#A0B8F6"],
    ["st-wax", "玫瑰火漆章", "epic", "st-wax", "把此刻郑重封存成一份纪念。", "#F4A3B8"],
    ["st-typewriter", "奶油打字机", "epic", "st-typewriter", "哒哒哒，敲出你的下一段故事。", "#E8DFCE"],
    ["st-tape", "格纹和纸带", "common", "st-tape", "歪歪扭扭贴一贴，也是独一无二。", "#FAD59C"],
    ["st-notebook", "小熊硬壳本", "common", "st-notebook", "灵光一闪的想法要赶快抓起来。", "#DEC4A4"],
    ["st-pencil", "彩虹糖果笔", "common", "st-pencil", "画一条弯路，也能通往好风景。", "#FFB8C9"],
    ["st-stamp", "邮戳印章盒", "rare", "st-stamp", "去过哪里不重要，记住感觉最重要。", "#9ECBF5"],
    ["st-clip", "星星铁夹子", "rare", "st-clip", "把今天的好事紧紧夹在一起。", "#FFE090"],
  ]),
  // 7. Cosmos (8 new)
  ...buildSeries("cosmos", "gacha-v2", [
    ["cs-planet", "土星小夜灯", "rare", "cs-planet", "绕着自己闪闪发光的轨道旋转。", "#C8B8FF"],
    ["cs-meteor", "许愿流星瓶", "epic", "cs-meteor", "不用等流星，现在就能许个小愿。", "#A8D4FF"],
    ["cs-rocket", "软糖小飞船", "common", "cs-rocket", "下一站：充满新鲜感的新星球。", "#FFBCA8"],
    ["cs-orb", "星云水晶球", "epic", "cs-orb", "里面藏着一整片温柔的晚霞。", "#D3B2FF"],
    ["cs-moonchair", "弯月小吊椅", "rare", "cs-moonchair", "晃进梦乡，把白天的忙碌交给风。", "#FFE5A5"],
    ["cs-compass", "星轨指南针", "common", "cs-compass", "迷路的时候，抬头看看心里那颗星。", "#B5C8EE"],
    ["cs-comet", "蜜柑小彗星", "common", "cs-comet", "拖着甜甜的尾巴路过你的窗口。", "#FFD08E"],
    ["cs-ufo", "糖果小飞碟", "rare", "cs-ufo", "嘀嘀，专程来接走你的坏情绪。", "#9CEBD9"],
  ]),
  // 8. Teatime (8 new)
  ...buildSeries("teatime", "gacha-v2", [
    ["tt-daifuku", "草莓小大福", "common", "tt-daifuku", "白白胖胖，一口咬进春天的甜。", "#FFC2CF"],
    ["tt-latte", "小熊拿铁杯", "rare", "tt-latte", "拉花散开前，先拍一张今天吧。", "#E5C19B"],
    ["tt-soda", "蜜桃气泡水", "common", "tt-soda", "噗嗤一声，灵感像气泡一样冒上来。", "#FFB5C5"],
    ["tt-jar", "彩虹糖果罐", "rare", "tt-jar", "难过的时候就悄悄剥一颗。", "#FFE0A3"],
    ["tt-teapot", "波点陶瓷壶", "epic", "tt-teapot", "慢煮一壶好时光，谁来都能坐坐。", "#A8E0D4"],
    ["tt-scone", "莓果司康饼", "common", "tt-scone", "午后三点，理直气壮休息五分钟。", "#F0C5A2"],
    ["tt-honey", "琥珀蜂蜜罐", "rare", "tt-honey", "给平淡的句子调一点温柔甜味。", "#FFD67A"],
    ["tt-tart", "柠檬小蛋挞", "epic", "tt-tart", "微酸微甜，刚刚好清醒又治愈。", "#FFE88E"],
  ]),
  // 9. Seaside (6 new + 2 extra for full 8? Let's put 8 seaside so 70 new = 8+8+8+8+8+8+8+8+6 -> exact math!)
  // Wait: let's keep EXACT 70 new blind boxes! Check: 7 full series of 8 (56) + Seaside 8 + Hidden 6 new (+ 2 existing SSR = 8) = 56 + 8 + 6 = 70 NEW + 10 OLD = 80 TOTAL!
  ...buildSeries("seaside", "gacha-v2", [
    ["ss-shell", "珍珠粉贝壳", "rare", "ss-shell", "贴近耳朵，听见远远的海浪声。", "#FFC7DC"],
    ["ss-starfish", "奶油小海星", "common", "ss-starfish", "躺在暖沙上，把时间拉得长长的。", "#FFC49A"],
    ["ss-drink", "海盐蓝汽水", "common", "ss-drink", "一口清凉，夏天一下子回来了。", "#8CD8FF"],
    ["ss-float", "草莓游泳圈", "common", "ss-float", "不会游泳也没关系，漂着就好。", "#FFAEB8"],
    ["ss-bottle", "海风漂流瓶", "rare", "ss-bottle", "把未说出口的小心愿交给海风。", "#A4E6E2"],
    ["ss-lighthouse", "薄荷小灯塔", "epic", "ss-lighthouse", "再远的海面，也总有一束光在等。", "#9AE4D4"],
    ["ss-sandcastle", "贝壳小城堡", "rare", "ss-sandcastle", "就算浪会来，堆起来的快乐也是真的。", "#F6D9AC"],
    ["ss-gull", "邮差小海鸥", "epic", "ss-gull", "替你把今天的好天气捎给朋友。", "#C6E2FF"],
  ]),
  // 10. Hidden Pearl Vault (2 existing SSR + 6 new hidden!) -> EXACT 8 items!
  ...buildSeries("hidden_vault", "gacha", [
    ["golden-ticket", "星芒入场券", "hidden", "gacha-golden-ticket", "稀有签！愿你下一个转角撞见惊喜。", "#FFE69C", { type: "lucky_flip", label: "今日翻卡幸运加倍" }],
    ["crystal-bottle", "极光许愿瓶", "hidden", "gacha-crystal-bottle", "装进一点星沙，明天会按时发光。", "#CBAEFF", { type: "oracle_reroll", label: "每日可重抽 1 次灵感签" }],
  ]),
  ...buildSeries("hidden_vault", "gacha-v2", [
    ["hv-crown", "星钻糖果冠", "hidden", "hv-crown", "你闪闪发光的样子，本来就值得加冕。", "#FFE69E", { type: "poster_gold_ink", label: "解锁海报烫金题字" }],
    ["hv-carousel", "极光旋转马", "hidden", "hv-carousel", "把烦恼甩在音乐背后，只留转圈圈的快乐。", "#DEC4FF", { type: "wishlist_aura", label: "心愿池概率再加码" }],
    ["hv-whale", "琉璃星海鲸", "hidden", "hv-whale", "跨越银河的温柔，今晚准时降落。", "#9CE6FF", { type: "lucky_flip", label: "今日翻卡幸运加倍" }],
    ["hv-key", "梦境金钥匙", "hidden", "hv-key", "拧开这扇门，后面全是没见过的新风景。", "#FFD882", { type: "oracle_reroll", label: "每日可重抽 1 次灵感签" }],
    ["hv-music", "彩虹水晶琴", "hidden", "hv-music", "轻拨一下，整晚都是好梦。", "#FFBFE0", { type: "poster_gold_ink", label: "解锁海报烫金题字" }],
    ["hv-hourglass", "星沙时间漏", "hidden", "hv-hourglass", "慢一点没关系，好东西正在落下。", "#BFE8FF", { type: "wishlist_aura", label: "心愿池概率再加码" }],
  ]),
  ...V6_BLIND_BOX_ITEMS,
];

export const BLIND_BOX_BY_ID = new Map(BLIND_BOX_CATALOG.map((i) => [i.id, i]));

export type StickerPackItem = {
  id: string;
  label: string;
  image: string;
  group: "mood" | "deco";
};

/** 20 new 3D mood & reaction stickers + 10 new 3D scrapbook deco cutouts = 30 stickers! */
export const MOOD_STICKERS: StickerPackItem[] = [
  ["mood-smile", "开心"],
  ["mood-hug", "抱抱"],
  ["mood-pat", "摸头"],
  ["mood-shy", "害羞"],
  ["mood-sleepy", "犯困"],
  ["mood-rain", "下雨"],
  ["mood-rainbow", "彩虹"],
  ["mood-heart", "比心"],
  ["mood-highfive", "击掌"],
  ["mood-cheer", "加油"],
  ["mood-goodnight", "晚安"],
  ["mood-idea", "灵感"],
  ["mood-sun", "小太阳"],
  ["mood-daze", "发呆"],
  ["mood-giggle", "偷笑"],
  ["mood-sad", "委屈"],
  ["mood-firework", "烟花"],
  ["mood-milktea", "奶茶"],
  ["mood-flower", "送花"],
  ["mood-energy", "元气"],
].map(([id, label]) => ({
  id,
  label,
  image: `/images/explore/moods/${id}.webp`,
  group: "mood",
}));

export const DECO_STICKERS: StickerPackItem[] = [
  ["deco-wax", "火漆章"],
  ["deco-clip", "回形针"],
  ["deco-frame", "拍立得框"],
  ["deco-tape", "和纸胶带"],
  ["deco-bow", "蝴蝶结"],
  ["deco-stamp", "迷你邮票"],
  ["deco-flower", "干花束"],
  ["deco-ticket", "复古车票"],
  ["deco-starclip", "星光夹"],
  ["deco-bell", "铃铛挂坠"],
].map(([id, label]) => ({
  id,
  label,
  image: `/images/explore/deco/${id}.webp`,
  group: "deco",
}));

export const WEATHER_STICKERS: StickerPackItem[] = [
  ["wx-sunny", "晴朗"],
  ["wx-partly", "多云"],
  ["wx-cloudy", "阴天"],
  ["wx-rain", "小雨"],
  ["wx-snow", "初雪"],
  ["wx-rainbow", "彩虹"],
  ["wx-sunset", "晚霞"],
  ["wx-breeze", "微风"],
  ["wx-thunder", "雷雨"],
  ["wx-fog", "薄雾"],
  ["wx-meteor", "流星"],
  ["wx-warm", "暖阳"],
].map(([id, label]) => ({ id, label, image: `/images/explore/diary/${id}.webp`, group: "mood" as const }));

export const MOOD_STICKERS_V2: StickerPackItem[] = [
  ["m2-proud", "得意"],
  ["m2-cozy", "暖融"],
  ["m2-tipsy", "微醺"],
  ["m2-morning", "早安"],
  ["m2-miss", "想念"],
  ["m2-calm", "平静"],
  ["m2-excited", "雀跃"],
  ["m2-busy", "忙碌"],
  ["m2-lazy", "慵懒"],
  ["m2-lucky", "幸运"],
  ["m2-brave", "勇敢"],
  ["m2-moved", "感动"],
  ["m2-hungry", "嘴馋"],
  ["m2-music", "听歌"],
  ["m2-focus", "专注"],
  ["m2-dream", "白日梦"],
  ["m2-thanks", "感谢"],
  ["m2-hope", "期待"],
  ["m2-nostalgia", "怀旧"],
  ["m2-reset", "重启"],
].map(([id, label]) => ({ id, label, image: `/images/explore/diary/${id}.webp`, group: "mood" as const }));

export const DIARY_DECO_STICKERS: StickerPackItem[] = [
  ["jr-coffee", "拿铁"],
  ["jr-pen", "钢笔"],
  ["jr-maple", "枫叶"],
  ["jr-sakura", "樱花"],
  ["jr-bookmark", "书签"],
  ["jr-clip", "票夹"],
  ["jr-glasses", "圆镜"],
  ["jr-headset", "耳机"],
  ["jr-camera", "拍立得"],
  ["jr-cake", "小蛋糕"],
  ["jr-letter", "干花信"],
  ["jr-key", "小钥匙"],
  ["jr-feather", "羽毛"],
  ["jr-shell", "贝壳"],
  ["jr-candle", "香薰"],
  ["jr-lantern", "提灯"],
].map(([id, label]) => ({ id, label, image: `/images/explore/diary/${id}.webp`, group: "deco" as const }));

export const DIARY_TAG_PRESETS = ["小确幸", "灵感", "发呆", "美食", "通勤", "晚安", "读书", "治愈"] as const;

export const BOTTLE_VESSELS = [
  ["bt-glass", "海蓝瓶"],
  ["bt-star", "星砂瓶"],
  ["bt-sakura", "樱花瓶"],
  ["bt-boat", "小纸船"],
  ["bt-shell", "贝壳信"],
  ["bt-cork", "软木瓶"],
  ["bt-moon", "弯月瓶"],
  ["bt-mint", "薄荷瓶"],
  ["bt-amber", "琥珀瓶"],
  ["bt-ribbon", "丝带瓶"],
  ["bt-cloud", "云朵瓶"],
  ["bt-scroll", "羊皮卷"],
].map(([id, label]) => ({ id, label, image: `/images/explore/bottles/${id}.webp` }));

export const BOTTLE_TOPICS = ["小确幸", "倾诉树洞", "求鼓励", "晚安"] as const;

export const MAIL_ENVELOPES = [
  ["ml-cream", "奶白信封"],
  ["ml-pink", "草莓信封"],
  ["ml-mint", "薄荷信封"],
  ["ml-sky", "晴空信封"],
  ["ml-gold", "烫金感谢"],
  ["ml-wax-heart", "爱心火漆"],
  ["ml-wax-star", "星星火漆"],
  ["ml-wax-rose", "玫瑰火漆"],
  ["ml-stamp-bird", "信鸽邮票"],
  ["ml-stamp-wave", "海浪邮票"],
  ["ml-stamp-flower", "野花邮票"],
  ["ml-bouquet", "洋甘菊束"],
  ["ml-ribbon-gift", "丝带礼盒"],
  ["ml-balloon", "彩虹气球"],
  ["ml-bell-mail", "报喜铃铛"],
  ["ml-feather-mail", "羽翼信封"],
].map(([id, label]) => ({ id, label, image: `/images/explore/bottles/${id}.webp` }));

export const SOCIAL_REACTIONS_V2: StickerPackItem[] = [
  ["sc-hug-bear", "抱抱熊"],
  ["sc-tea-share", "敬温茶"],
  ["sc-pat", "摸摸头"],
  ["sc-clover", "四叶草"],
  ["sc-lantern", "放天灯"],
  ["sc-umbrella", "撑把伞"],
  ["sc-note", "便利贴"],
  ["sc-star-jar", "星星罐"],
  ["sc-rainbow-pin", "彩虹章"],
  ["sc-warm-hand", "暖手心"],
  ["sc-cheer-flag", "加油旗"],
  ["sc-heart-wing", "翅爱心"],
].map(([id, label]) => ({ id, label, image: `/images/explore/bottles/${id}.webp`, group: "mood" as const }));

export const DECO_STICKERS_V2: StickerPackItem[] = [
  ["dc-tape-pink", "粉点胶带"],
  ["dc-tape-grid", "薄荷格带"],
  ["dc-tape-star", "星夜胶带"],
  ["dc-tape-floral", "碎花胶带"],
  ["dc-tape-gold", "香槟胶带"],
  ["dc-tape-sky", "云朵胶带"],
  ["dc-frame-wood", "原木相框"],
  ["dc-frame-gold", "复古金框"],
  ["dc-frame-scallop", "花边相框"],
  ["dc-frame-film", "胶片画框"],
  ["dc-ticket-train", "火车票根"],
  ["dc-ticket-cinema", "电影票根"],
  ["dc-ticket-museum", "展馆票根"],
  ["dc-ticket-garden", "花展票根"],
  ["dc-note-torn", "撕边便签"],
  ["dc-note-grid", "粉格便签"],
  ["dc-note-kraft", "牛皮吊牌"],
  ["dc-note-cloud", "云朵便签"],
  ["dc-sticker-date", "日历印章"],
  ["dc-sticker-heart", "叠叠爱心"],
  ["dc-strawberry", "红草莓"],
  ["dc-cherry", "双樱桃"],
  ["dc-lemon", "柠檬片"],
  ["dc-croissant", "牛角包"],
  ["dc-macaron-blue", "蓝马卡龙"],
  ["dc-matcha-cake", "抹茶千层"],
  ["dc-pudding-cup", "布丁杯"],
  ["dc-latte", "冰拿铁"],
  ["dc-cookie-bear", "小熊饼干"],
  ["dc-jam-jar", "草莓酱罐"],
  ["dc-daisy", "小雏菊"],
  ["dc-lavender", "薰衣草"],
  ["dc-rose", "小玫瑰"],
  ["dc-leaf-ginkgo", "银杏叶"],
  ["dc-leaf-clover", "三叶草"],
  ["dc-mushroom", "森林蘑菇"],
  ["dc-butterfly", "琉璃蝴蝶"],
  ["dc-ladybug", "小瓢虫"],
  ["dc-cloud-puff", "奶油云"],
  ["dc-rainbow-mini", "迷你彩虹"],
  ["dc-moon-pin", "新月胸针"],
  ["dc-sun-pin", "太阳徽章"],
  ["dc-star-gem", "星芒宝石"],
  ["dc-pearl-bow", "珍珠蝴蝶"],
  ["dc-button-mint", "薄荷纽扣"],
  ["dc-button-cream", "奶白纽扣"],
  ["dc-scissor", "小金剪刀"],
  ["dc-glue", "固体胶"],
  ["dc-paperclip-star", "星星曲针"],
  ["dc-pushpin-red", "红圆图钉"],
  ["dc-wax-spoon", "火漆小勺"],
  ["dc-envelope-mini", "迷你信封"],
  ["dc-tag-gift", "礼物吊牌"],
  ["dc-key-charm", "心形钥匙"],
  ["dc-dice", "圆角骰子"],
  ["dc-compass-mini", "小罗盘"],
].map(([id, label]) => ({ id, label, image: `/images/explore/deco-v2/${id}.webp`, group: "deco" as const }));

export const ALL_ARCADE_STICKERS = [
  ...MOOD_STICKERS,
  ...DECO_STICKERS,
  ...WEATHER_STICKERS,
  ...MOOD_STICKERS_V2,
  ...DIARY_DECO_STICKERS,
  ...SOCIAL_REACTIONS_V2,
  ...DECO_STICKERS_V2,
];
export const STICKER_BY_ID = new Map(ALL_ARCADE_STICKERS.map((s) => [s.id, s]));

export type ScrapbookTheme = {
  id: string;
  label: string;
  bg: string;
  pattern: string;
  ink: string;
};

export const SCRAPBOOK_THEMES: ScrapbookTheme[] = [
  { id: "cork", label: "软木板", bg: "#C7A27A", pattern: "radial-gradient(rgba(82,48,18,0.16) 1px, transparent 1px)", ink: "#3A2310" },
  { id: "linen", label: "米白亚麻", bg: "#F3EEE3", pattern: "linear-gradient(rgba(120,104,78,0.08) 1px, transparent 1px), linear-gradient(90deg, rgba(120,104,78,0.08) 1px, transparent 1px)", ink: "#2F2A22" },
  { id: "grid", label: "薄荷方格", bg: "#E6F4EF", pattern: "linear-gradient(rgba(38,116,96,0.11) 1px, transparent 1px), linear-gradient(90deg, rgba(38,116,96,0.11) 1px, transparent 1px)", ink: "#1B3F36" },
  { id: "night", label: "星夜丝绒", bg: "#171A2B", pattern: "radial-gradient(rgba(255,228,150,0.22) 1px, transparent 1px)", ink: "#F5F1E6" },
  { id: "peach", label: "蜜桃手账", bg: "#FBE9EE", pattern: "radial-gradient(rgba(218,120,148,0.18) 1.5px, transparent 1.5px)", ink: "#472330" },
];

export const SHOWCASE_SKINS = [
  { id: "velvet", label: "丝绒展台", bg: "linear-gradient(145deg,#251d2e,#12101a)", border: "rgba(255,224,130,0.34)" },
  { id: "wood", label: "胡桃木架", bg: "linear-gradient(145deg,#432b1c,#26170f)", border: "rgba(232,190,136,0.38)" },
  { id: "candy", label: "奶油糖柜", bg: "linear-gradient(145deg,#35233c,#1e2438)", border: "rgba(255,180,214,0.42)" },
] as const;

export type DuoQuizQuestion = {
  id: string;
  prompt: string;
  a: string;
  b: string;
};

export const DUO_QUIZ_BANK: DuoQuizQuestion[] = [
  { id: "q1", prompt: "周末下午突然空出来了，更想？", a: "窝在家里看老电影", b: "出门逛街喝新店汽水" },
  { id: "q2", prompt: "下雨天听什么更对胃口？", a: "安静的纯音乐和雨声", b: "老歌单循环到天黑" },
  { id: "q3", prompt: "买盲盒最想开到？", a: "软萌小动物系列", b: "发光星星宇宙系列" },
  { id: "q4", prompt: "深夜睡不着通常会？", a: "刷有趣的图文小知识", b: "听故事发呆放空" },
  { id: "q5", prompt: "去海边更想做什么？", a: "光脚踩浪捡贝壳", b: "坐沙滩椅喝冰汽水看云" },
  { id: "q6", prompt: "收到朋友礼物更心动？", a: "手写的小卡片和字条", b: "可爱又实用的小摆件" },
  { id: "q7", prompt: "选一张桌面底纸？", a: "温润水墨宣纸感", b: "明快手账拼贴风" },
  { id: "q8", prompt: "灵感突然来了第一步？", a: "立刻记进备忘录", b: "先冲杯茶慢慢想清楚" },
  { id: "q9", prompt: "如果有时光机先去？", a: "回头看看童年的夏天", b: "偷偷瞄一眼五年后的自己" },
];

export function pickThreeQuizQuestions(seed = Date.now()): DuoQuizQuestion[] {
  const pool = [...DUO_QUIZ_BANK];
  let s = Math.abs(Math.floor(seed)) || 137;
  const out: DuoQuizQuestion[] = [];
  while (out.length < 3 && pool.length) {
    s = (s * 16807) % 2147483647;
    const idx = s % pool.length;
    out.push(pool.splice(idx, 1)[0]);
  }
  return out;
}

/** Time-of-day easter egg (#14). */
export function getTimeOfDayEgg(hour: number): {
  slot: "dawn" | "day" | "evening" | "night" | "weekend";
  title: string;
  tip: string;
  stickerId: string;
  hue: string;
} {
  if (hour >= 5 && hour < 9) {
    return { slot: "dawn", title: "早鸟小彩蛋", tip: "早起第一张卡片，更容易撞见好心情。", stickerId: "mood-sun", hue: "#FFD67A" };
  }
  if (hour >= 22 || hour < 5) {
    return { slot: "night", title: "深夜小彩蛋", tip: "夜深了，留一盏温柔小灯慢慢逛。", stickerId: "mood-goodnight", hue: "#C2B8FF" };
  }
  if (hour >= 17 && hour < 22) {
    return { slot: "evening", title: "晚霞小彩蛋", tip: "忙完这一天，先扭一颗盲盒犒劳自己。", stickerId: "mood-milktea", hue: "#FFB3C6" };
  }
  return { slot: "day", title: "白日灵感彩蛋", tip: "趁思路清亮，给今天的自己留张手账。", stickerId: "mood-idea", hue: "#8BE6CE" };
}

export function drawWeightedBlindBox(opts: {
  ownedIds: string[];
  wishlistId?: string | null;
  luckyBoost?: boolean;
  pityHit?: boolean;
  dateStr?: string;
}): BlindBoxItem {
  const owned = new Set(opts.ownedIds);
  const featured = opts.dateStr ? getWeekendFeaturedSeries(opts.dateStr) : null;
  const pool = opts.pityHit
    ? BLIND_BOX_CATALOG.filter((i) => i.rarity === "epic" || i.rarity === "hidden")
    : BLIND_BOX_CATALOG;
  const safePool = pool.length ? pool : BLIND_BOX_CATALOG;

  const weights = safePool.map((item) => {
    let w = RARITY_META[item.rarity].weight;
    if (!owned.has(item.id)) w *= opts.pityHit ? 2.4 : 1.45;
    if (opts.luckyBoost && (item.rarity === "epic" || item.rarity === "hidden")) w *= 2.0;
    if (opts.wishlistId && item.id === opts.wishlistId) w *= 2.6;
    if (featured?.active && item.seriesId === featured.seriesId) w *= 2.0;
    return w;
  });
  const total = weights.reduce((a, b) => a + b, 0);
  let r = Math.random() * total;
  for (let i = 0; i < safePool.length; i += 1) {
    r -= weights[i];
    if (r <= 0) return safePool[i];
  }
  return safePool[0];
}
