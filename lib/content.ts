export const tags=['生活','摄影','设计','科技','游戏','情感','知识','艺术'] as const;
import type { CardRarityTier } from "./progression";

export type PostMediaKind = "image" | "live_photo" | "video";
export type PostMediaItem = {
  kind: PostMediaKind;
  url: string;
  thumbnailUrl?: string;
  retinaUrl?: string;
  motionUrl?: string;
  motionDurationMs?: number | null;
  motionHasAudio?: boolean;
  storagePath: string;
  motionVideoPath?: string | null;
  sortOrder?: number;
  width?: number | null;
  height?: number | null;
};
export type PostMediaMetaInput = {
  path: string;
  kind?: PostMediaKind;
  motionVideoPath?: string | null;
  motionDurationMs?: number | null;
  motionHasAudio?: boolean;
};
export type Post={id:number;cloudId?:string;authorId?:string;authorAvatar?:string;authorBio?:string;authorBadges?:{id:string;label:string;description?:string|null;color?:string|null}[];seriesId?:string;seriesTitle?:string;isDemo?:boolean;status?:"draft"|"pending_review"|"published"|"hidden"|"expired";postKind?:"normal"|"help";helpResolvedAt?:string|null;helpDeleteAt?:string|null;helpExpiredAt?:string|null;helpEffectiveComments?:number|null;helpStatus?:"none"|"open"|"resolved"|"expired";rejection?:{id:string;reason:string;revisionSample:string;issues:{quote?:string;problem?:string;fix?:string}[];qualityScore?:number|null;createdAt?:string;resubmittedAt?:string|null}|null;channel?:"community"|"ai";contentType?:"community_post"|"knowledge_article"|"agent"|"skill"|"prompt"|"ai_tool"|"tutorial";resourceData?:Record<string,unknown>;usageScenarios?:string[];featuredAt?:string|null;viewCount?:number;saved?:boolean;pendingRevision?:{status:"pending"|"approved"|"rejected";reviewNote?:string|null;review?:{status:"queued"|"running"|"approved"|"rejected"|"error"|"superseded";reason?:string|null;suggestions?:unknown;attempts?:number;updatedAt?:string|null};payload:{title:string;body:string;tag:string;topics:string[];seriesId:string|null;poll:{question:string;options:string[]}|null;mediaPaths:string[];mediaMeta?:PostMediaMetaInput[];mediaItems?:PostMediaItem[];coverUrl:string|null;channel?:"community"|"ai";contentType?:"community_post"|"knowledge_article"|"agent"|"skill"|"prompt"|"ai_tool"|"tutorial";resourceData?:Record<string,unknown>;usageScenarios?:string[];images?:string[];videos?:string[]}};tag:string;topics?:string[];title:string;body:string;cover:string;author:string;date:string;image?:string;imageRetina?:string;images?:string[];thumbnailImages?:string[];retinaImages?:(string|undefined)[];imageSizes?:({width:number;height:number}|null)[];mediaItems?:PostMediaItem[];mediaMeta?:PostMediaMetaInput[];hasLivePhoto?:boolean;livePhotoCount?:number;isPartial?:boolean;mediaResolved?:boolean;video?:string;videos?:string[];videoPoster?:string;rarityTier?:CardRarityTier;ratingAverage?:number;ratingCount?:number;likeCount?:number;cardKind?:"post"|"app";appSlug?:string;appIcon?:string|null;appTagline?:string;appAcquisitionCount?:number;pricingType?:string;priceCoins?:number;appIsOpenSource?:boolean;visibility?:"public"|"mutual"|"custom"|"private";visibleToUserIds?:string[];pinned?:boolean;bgmUrl?:string|null;bgmTitle?:string|null;bgmDurationSec?:number|null;bgmDisabled?:boolean};
const hues=['#d8d8cc','#d3d9d8','#dcd6cf','#d2d6df','#d8d1dd','#ded3d3','#d7dbce','#d8d4df'];
export function coverColor(tag:string){return hues[Math.max(0,tags.indexOf(tag as typeof tags[number]))]}
export function dayKey(date=new Date(),zone='Asia/Shanghai'){return new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(date)}
