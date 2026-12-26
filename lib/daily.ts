import type {Post} from './content';

/** A daily deck is fixed for that calendar day, while preserving any stored deck. */
export function dailyCandidates(all:Post[], _interests:string[], previousIds:number[]=[], limit=50):Post[]{
 const byId=new Map(all.map(post=>[post.id,post]));
 return [...new Set([...previousIds,...all.map(post=>post.id)])]
   .slice(0,limit)
   .map(id=>byId.get(id))
   .filter((post):post is Post=>Boolean(post));
}

export type DailyCandidateSignal={
 id:number;
 channel?:'community'|'ai';
 tag?:string;
 createdAt?:string;
 featuredAt?:string|null;
 viewCount?:number;
 ratingAverage?:number;
 ratingCount?:number;
};

function seededRank(id:number,seed:string){
 let value=2166136261;
 for(const char of `${seed}:${id}`) value=Math.imul(value^char.charCodeAt(0),16777619);
 return value>>>0;
}

/**
 * Rank fresh candidates by account interests, quality and age, then alternate
 * between community and AI so a larger channel cannot crowd the other out.
 * Recently read candidates are only used when the fresh pool is too small.
 */
export function rankBalancedDailyCandidates(
 all:DailyCandidateSignal[],
 interests:string[],
 recentlySeen:number[]=[],
 limit=50,
 seed='',
 now=Date.now(),
):number[]{
 const seen=new Set(recentlySeen);
 const unique=[...new Map(all.filter(item=>Number.isSafeInteger(item.id)&&item.id>0).map(item=>[item.id,item])).values()];
 const score=(item:DailyCandidateSignal)=>{
  const tagScore=item.tag&&interests.includes(item.tag)?0.42:0;
  const confidence=Math.min(1,Math.max(0,item.ratingCount||0)/20);
  const quality=(Math.max(-1,Math.min(1,((item.ratingAverage||0)-3)/2))*confidence)*0.22;
  const ageDays=Math.max(0,(now-(Date.parse(item.createdAt||'')||now))/86_400_000);
  const freshness=0.18*Math.exp(-ageDays/45);
  const featured=item.featuredAt?0.06:0;
  return tagScore+quality+freshness+featured;
 };
 const balance=(items:DailyCandidateSignal[])=>{
  const ranked={community:[] as DailyCandidateSignal[],ai:[] as DailyCandidateSignal[]};
  for(const item of items) ranked[item.channel==='ai'?'ai':'community'].push(item);
  for(const channel of ['community','ai'] as const) ranked[channel].sort((a,b)=>score(b)-score(a)||((seededRank(a.id,seed)>>>0)-(seededRank(b.id,seed)>>>0)));
  const order=(seededRank(0,seed)&1)===0?['community','ai'] as const:['ai','community'] as const;
  const result:number[]=[];
  while(ranked.community.length||ranked.ai.length){
   let added=false;
   for(const channel of order){const item=ranked[channel].shift();if(item){result.push(item.id);added=true;}}
   if(!added)break;
  }
  return result;
 };
 const fresh=unique.filter(item=>!seen.has(item.id));
 const repeated=unique.filter(item=>seen.has(item.id));
 return [...balance(fresh),...balance(repeated)].slice(0,Math.max(0,limit));
}

export function openDailyCard(opened:number[], id:number, limit=5):number[]{
 if(opened.includes(id)||opened.length>=limit)return opened;
 return [...opened,id];
}

export const APP_FLIP_CARD_ID_MIN = 900_000_000;

export function isAppFlipCardId(id:number):boolean{
 return Number.isSafeInteger(id) && id >= APP_FLIP_CARD_ID_MIN;
}

export type FlipAppHeatSignal = {
 id: string;
 flipCardId: number;
 acquisitionCount?: number;
 favoriteCount?: number;
 viewCount?: number;
 ratingSum?: number;
 ratingCount?: number;
 featured?: boolean;
 createdAt?: string;
 updatedAt?: string;
};

export type FlipAppHeatOptions = {
 gravity?: number;
 freshBoostDays?: number;
};

/**
 * Wilson score lower bound (z = 1.645, ~95% one-sided / 90% two-sided)
 * for normalized 1..5 star ratings mapped to [0, 1].
 */
export function wilsonRatingLowerBound(ratingSum = 0, ratingCount = 0, z = 1.645): number {
 const n = Math.max(0, ratingCount);
 if (n <= 0) return 0.35;
 const avg = Math.max(1, Math.min(5, ratingSum / n));
 const phat = (avg - 1) / 4;
 const z2 = z * z;
 const denom = 1 + z2 / n;
 const center = phat + z2 / (2 * n);
 const margin = z * Math.sqrt((phat * (1 - phat) + z2 / (4 * n)) / n);
 return Math.max(0, Math.min(1, (center - margin) / denom));
}

/**
 * 翻卡应用热度评分：
 * Wilson 评分置信下界 + 对数互动分（获取/收藏/浏览） + HN/Reddit 重力时间衰减 + 新应用冷启动加权。
 */
export function scoreFlipAppHeat(
 app: FlipAppHeatSignal,
 now = Date.now(),
 opts: FlipAppHeatOptions = {},
): number {
 const gravity = Math.max(0.05, Math.min(2.0, Number(opts.gravity) || 0.45));
 const freshBoostDays = Math.max(0, Math.min(60, Number(opts.freshBoostDays) || 14));
 const acq = Math.max(0, Number(app.acquisitionCount) || 0);
 const fav = Math.max(0, Number(app.favoriteCount) || 0);
 const views = Math.max(0, Number(app.viewCount) || 0);
 const engagement =
  Math.log1p(acq) * 1.45 +
  Math.log1p(fav) * 1.15 +
  Math.log1p(views) * 0.25;
 const quality = wilsonRatingLowerBound(app.ratingSum, app.ratingCount) * 2.8;
 const featuredBoost = app.featured ? 1.2 : 0;

 const refTime = Date.parse(app.updatedAt || app.createdAt || '') || now;
 const ageDays = Math.max(0, (now - refTime) / 86_400_000);
 const decay = Math.pow(ageDays + 2, gravity);

 const createdMs = Date.parse(app.createdAt || '') || now;
 const appAgeDays = Math.max(0, (now - createdMs) / 86_400_000);
 const freshBoost = freshBoostDays > 0 && appAgeDays <= freshBoostDays
  ? (1 - appAgeDays / freshBoostDays) * 1.1
  : 0;

 return Number((((engagement + quality + featuredBoost + freshBoost) / decay) * 10).toFixed(4));
}

/**
 * 按占比与上限将已排序应用交错插入翻卡候选池，避免连续扎堆。
 */
export function interleaveDailyApps(
 postIds: number[],
 appFlipIds: number[],
 options: { maxPerDeck?: number; ratioPercent?: number; limit?: number; seed?: string } = {},
): number[] {
 const limit = Math.max(1, options.limit ?? 50);
 const ratioPercent = Math.max(0, Math.min(50, options.ratioPercent ?? 30));
 const maxPerDeck = Math.max(0, Math.min(25, options.maxPerDeck ?? 15));
 if (maxPerDeck === 0 || ratioPercent === 0 || !appFlipIds.length) {
  return postIds.slice(0, limit);
 }
 const uniqueApps = [...new Set(appFlipIds.filter(isAppFlipCardId))];
 const desiredTotal = Math.min(limit, postIds.length + uniqueApps.length);
 const targetCount = Math.min(
  maxPerDeck,
  uniqueApps.length,
  Math.max(1, Math.round((desiredTotal * ratioPercent) / 100)),
 );
 if (targetCount <= 0) return postIds.slice(0, limit);
 const selectedApps = uniqueApps.slice(0, targetCount);
 const basePosts = postIds.slice(0, Math.max(0, limit - selectedApps.length));
 const result: number[] = [];
 // Ensure steady distribution across every 10-card window (e.g. ~3 app cards per 10 flips).
 const postsPerApp = Math.max(1, Math.floor(basePosts.length / selectedApps.length));
 const offset = options.seed ? (seededRank(7, options.seed) % Math.min(2, postsPerApp)) : 0;
 let appIdx = 0;
 let sinceLastApp = 0;
 for (let i = 0; i < basePosts.length; i++) {
  result.push(basePosts[i]);
  sinceLastApp += 1;
  const triggerFirst = appIdx === 0 && i >= offset && sinceLastApp >= Math.min(postsPerApp, 2);
  const triggerNext = appIdx > 0 && sinceLastApp >= postsPerApp;
  if (appIdx < selectedApps.length && (triggerFirst || triggerNext)) {
   result.push(selectedApps[appIdx++]);
   sinceLastApp = 0;
  }
 }
 while (appIdx < selectedApps.length && result.length < limit) {
  result.push(selectedApps[appIdx++]);
 }
 return result.slice(0, limit);
}
