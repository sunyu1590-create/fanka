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

export const ALL_ARCADE_STICKERS = [...MOOD_STICKERS, ...DECO_STICKERS];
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
}): BlindBoxItem {
  const owned = new Set(opts.ownedIds);
  const weights = BLIND_BOX_CATALOG.map((item) => {
    let w = RARITY_META[item.rarity].weight;
    if (!owned.has(item.id)) w *= 1.45;
    if (opts.luckyBoost && (item.rarity === "epic" || item.rarity === "hidden")) w *= 2.0;
    if (opts.wishlistId && item.id === opts.wishlistId) w *= 2.6;
    return w;
  });
  const total = weights.reduce((a, b) => a + b, 0);
  let r = Math.random() * total;
  for (let i = 0; i < BLIND_BOX_CATALOG.length; i += 1) {
    r -= weights[i];
    if (r <= 0) return BLIND_BOX_CATALOG[i];
  }
  return BLIND_BOX_CATALOG[0];
}
