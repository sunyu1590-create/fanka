/**
 * Unified catalog of 100+ local visual assets for HEIKA Explore Arcade:
 * - 53 custom Doubao artworks (15 editorial + 10 3D badges + 5 3D stickers + 10 gacha charms + 13 sub-page/poster scenes)
 * - 64 curated Microsoft FluentUI 3D Emoji local WebPs (MIT license, zero CDN dependency)
 */

export const CATEGORY_3D_ICON: Record<string, string> = {
  生活: "/images/explore/icons/cat-life.webp",
  摄影: "/images/explore/icons/cat-photo.webp",
  设计: "/images/explore/icons/cat-design.webp",
  科技: "/images/explore/icons/cat-tech.webp",
  情感: "/images/explore/icons/cat-emotion.webp",
  知识: "/images/explore/icons/cat-knowledge.webp",
  实战教程: "/images/explore/icons/cat-tutorial.webp",
  Agent: "/images/explore/icons/cat-agent.webp",
  "AI 知识": "/images/explore/icons/cat-ai.webp",
  AI知识: "/images/explore/icons/cat-ai.webp",
  Skills: "/images/explore/icons/cat-skills.webp",
  Prompt: "/images/explore/icons/cat-prompt.webp",
  "AI 工具": "/images/explore/icons/cat-aitool.webp",
  AI工具: "/images/explore/icons/cat-aitool.webp",
  宠物: "/images/explore/icons/cat-pet.webp",
  美食: "/images/explore/icons/cat-food.webp",
  旅行: "/images/explore/icons/cat-travel.webp",
  音乐: "/images/explore/icons/cat-music.webp",
  电影: "/images/explore/icons/cat-movie.webp",
  游戏: "/images/explore/icons/cat-game.webp",
};

export function getCategory3dIcon(tag: string): string {
  return CATEGORY_3D_ICON[tag] || "/images/explore/icons/ui-sparkles.webp";
}

export const FOOTPRINT_LEVEL_ICONS = [
  "/images/explore/icons/ui-cloud.webp",
  "/images/explore/icons/ui-clover.webp",
  "/images/explore/icons/ui-sparkles.webp",
  "/images/explore/icons/ui-star.webp",
  "/images/explore/icons/ui-fire.webp",
  "/images/explore/icons/ui-crown.webp",
] as const;

export const UI_3D_ICON = {
  sparkles: "/images/explore/icons/ui-sparkles.webp",
  fire: "/images/explore/icons/ui-fire.webp",
  trophy: "/images/explore/icons/ui-trophy.webp",
  gem: "/images/explore/icons/ui-gem.webp",
  bookmark: "/images/explore/icons/ui-bookmark.webp",
  compass: "/images/explore/icons/ui-compass.webp",
  star: "/images/explore/icons/ui-star.webp",
  shootingStar: "/images/explore/icons/ui-shooting-star.webp",
  crown: "/images/explore/icons/ui-crown.webp",
  medal: "/images/explore/icons/ui-medal.webp",
  ribbon: "/images/explore/icons/ui-ribbon.webp",
  gift: "/images/explore/icons/ui-gift.webp",
  balloon: "/images/explore/icons/ui-balloon.webp",
  party: "/images/explore/icons/ui-party.webp",
  confetti: "/images/explore/icons/ui-confetti.webp",
  heart: "/images/explore/icons/ui-heart.webp",
  thumbsup: "/images/explore/icons/ui-thumbsup.webp",
  eyes: "/images/explore/icons/ui-eyes.webp",
  clock: "/images/explore/icons/ui-clock.webp",
  hourglass: "/images/explore/icons/ui-hourglass.webp",
  calendar: "/images/explore/icons/ui-calendar.webp",
  chart: "/images/explore/icons/ui-chart.webp",
  target: "/images/explore/icons/ui-target.webp",
  rocket: "/images/explore/icons/ui-rocket.webp",
  bulb: "/images/explore/icons/ui-bulb.webp",
  key: "/images/explore/icons/ui-key.webp",
  lock: "/images/explore/icons/ui-lock.webp",
  unlock: "/images/explore/icons/ui-unlock.webp",
  envelope: "/images/explore/icons/ui-envelope.webp",
  crystal: "/images/explore/icons/ui-crystal.webp",
  dice: "/images/explore/icons/ui-dice.webp",
  ticket: "/images/explore/icons/ui-ticket.webp",
  clover: "/images/explore/icons/ui-clover.webp",
  rainbow: "/images/explore/icons/ui-rainbow.webp",
  sun: "/images/explore/icons/ui-sun.webp",
  moon: "/images/explore/icons/ui-moon.webp",
  sunrise: "/images/explore/icons/ui-sunrise.webp",
  night: "/images/explore/icons/ui-night.webp",
  cloud: "/images/explore/icons/ui-cloud.webp",
  coffee: "/images/explore/icons/ui-coffee.webp",
  cake: "/images/explore/icons/ui-cake.webp",
  candy: "/images/explore/icons/ui-candy.webp",
  lollipop: "/images/explore/icons/ui-lollipop.webp",
  bear: "/images/explore/icons/ui-bear.webp",
  megaphone: "/images/explore/icons/ui-megaphone.webp",
  quill: "/images/explore/icons/ui-quill.webp",
} as const;

export type GachaCollectible = {
  id: string;
  name: string;
  rarity: "N" | "R" | "SR" | "SSR";
  image: string;
  line: string;
  hue: string;
};

/** 10 exclusive Doubao Q-弹 3D blind-box gacha collectibles! */
export const GACHA_POOL: GachaCollectible[] = [
  {
    id: "rainbow-cloud",
    name: "彩虹棉花云",
    rarity: "R",
    image: "/images/explore/gacha/gacha-rainbow-cloud.webp",
    line: "把今天的烦恼，轻轻晾在软云上。",
    hue: "#9EDBFF",
  },
  {
    id: "lucky-cat",
    name: "奶油招财猫",
    rarity: "SR",
    image: "/images/explore/gacha/gacha-lucky-cat.webp",
    line: "好灵感和好运气，今天都朝你招手。",
    hue: "#FFE08A",
  },
  {
    id: "star-camera",
    name: "星光拍立得",
    rarity: "R",
    image: "/images/explore/gacha/gacha-star-camera.webp",
    line: "咔嚓一下，留住今天最温柔的一瞬。",
    hue: "#FFB3C6",
  },
  {
    id: "night-lantern",
    name: "琉璃小灯笼",
    rarity: "SR",
    image: "/images/explore/gacha/gacha-night-lantern.webp",
    line: "夜色再深，心里也为你留一盏小暖灯。",
    hue: "#FFC38B",
  },
  {
    id: "golden-ticket",
    name: "星芒入场券",
    rarity: "SSR",
    image: "/images/explore/gacha/gacha-golden-ticket.webp",
    line: "稀有签！愿你下一个转角撞见惊喜。",
    hue: "#FFE69C",
  },
  {
    id: "crystal-bottle",
    name: "极光许愿瓶",
    rarity: "SSR",
    image: "/images/explore/gacha/gacha-crystal-bottle.webp",
    line: "装进一点星沙，明天会按时发光。",
    hue: "#CBAEFF",
  },
  {
    id: "tea-cup",
    name: "薄荷小茶杯",
    rarity: "N",
    image: "/images/explore/gacha/gacha-tea-cup.webp",
    line: "先喝口温热的茶，灵感从来不急。",
    hue: "#8BE6CE",
  },
  {
    id: "origami-plane",
    name: "果冻纸飞机",
    rarity: "N",
    image: "/images/explore/gacha/gacha-origami-plane.webp",
    line: "寄出一个小念头，看看风会吹去哪。",
    hue: "#9BD8FF",
  },
  {
    id: "mini-book",
    name: "樱花小诗集",
    rarity: "R",
    image: "/images/explore/gacha/gacha-mini-book.webp",
    line: "日子不必惊天动地，读懂一页就够。",
    hue: "#FFB8D0",
  },
  {
    id: "music-box",
    name: "琥珀八音盒",
    rarity: "SR",
    image: "/images/explore/gacha/gacha-music-box.webp",
    line: "轻轻旋两圈，把情绪调回温柔频率。",
    hue: "#F3C47E",
  },
];

export const V4_SCENE_ARTWORK = {
  prismClean: "/images/explore/poster-prism-clean.webp",
  inkPaper: "/images/explore/poster-ink.webp",
  vintageTicket: "/images/explore/poster-ticket.webp",
  gachaHero: "/images/explore/sub/gacha-machine-hero.webp",
  gachaStage: "/images/explore/sub/gacha-ball-stage.webp",
  showcaseStage: "/images/explore/sub/atlas-showcase-stage.webp",
} as const;
