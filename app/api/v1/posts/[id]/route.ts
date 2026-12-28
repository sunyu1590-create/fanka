import {NextRequest} from 'next/server';
import {createHash} from 'node:crypto';
import {context,jsonBody,textField,uuid,dbError,respond,ApiError} from '@/lib/server/api';
import {detachExplorationAd} from '@/lib/server/detach-ad';
import {adminClient} from '@/lib/server/admin-client';
import {ATTACHMENT_BUCKET,readAttachments} from '@/lib/attachments';
import {attachAuthorBadges,libraryFields,presentMany,type LibraryRow} from '@/lib/server/library';
import {canViewerAccessContent,isMutualFollow} from '@/lib/server/content-visibility';
type Params={params:Promise<{id:string}>};
export async function GET(req:NextRequest,{params}:Params){
  let cachePublic=false;
  const response=await respond(async()=>{
  const {db,user}=await context(req,false);
  const id=uuid((await params).id);
  const fields=libraryFields.replace('profiles!posts_author_id_fkey(nickname)','profiles!posts_author_id_fkey(nickname,avatar_url)');
  // maybeSingle：RLS 隐藏的未公开内容返回空行，统一按 404 处理，不把数据库错误暴露给前端。
  const {data,error}=await db.from('posts').select(`${fields},updated_at,visibility,visible_to_user_ids`).eq('id',id).maybeSingle();
  dbError(error);
  if(!data)throw new ApiError(404,'内容不存在');
  const postRow=data as unknown as {status:string;title:string;body:string;author_id:string|null;visibility?:string|null;visible_to_user_ids?:string[]|null};
  // 访问控制：非公开内容及自定义可见度严格校验。
  let viewerIsAdmin=false;
  if(user){
    const {data:profile}=await db.from('profiles').select('role').eq('id',user.id).maybeSingle();
    viewerIsAdmin=profile?.role==='admin'||profile?.role==='content_manager'||profile?.role==='reviewer';
  }
  if(postRow.status!=='published'){
    const allowed=Boolean(user&&(postRow.author_id===user.id||viewerIsAdmin));
    if(!allowed)throw new ApiError(404,'内容不存在');
  } else if (postRow.visibility && postRow.visibility !== 'public') {
    const isMutual = user && postRow.author_id ? await isMutualFollow(db, user.id, postRow.author_id) : false;
    const allowed = canViewerAccessContent({
      visibility: postRow.visibility,
      visibleToUserIds: postRow.visible_to_user_ids,
      authorId: postRow.author_id,
      viewerId: user?.id,
      isAdmin: viewerIsAdmin,
      isMutual,
    });
    if(!allowed)throw new ApiError(404,'内容不存在或暂不可见');
  }
  cachePublic=!user&&postRow.status==='published'&&(!postRow.visibility||postRow.visibility==='public');
  const isHelpPost=(data as unknown as {post_kind?:string}).post_kind==='help';
  const currentHash=postRow.status==='published'
    ? createHash('md5').update(`${postRow.title||''}\n${postRow.body||''}`).digest('hex')
    : null;
  const [[presented],summaryRes,rejectionRes,helpCountRes]=await Promise.all([
    presentMany(db,[data as unknown as LibraryRow]).then((rows)=>attachAuthorBadges(db,rows)),
    postRow.status==='published'
      ? db.from('ai_post_summaries').select('summary,content_hash').eq('post_id',id).maybeSingle()
      : Promise.resolve({data:null,error:null}),
    postRow.status==='hidden'
      ? import('@/lib/server/admin-client').then(({adminClient})=>adminClient()
          .from('post_rejections').select('id,reason,revision_sample,issues,quality_score,created_at,resubmitted_at')
          .eq('post_id',id).order('created_at',{ascending:false}).limit(1).maybeSingle())
      : Promise.resolve({data:null,error:null}),
    isHelpPost
      ? db.rpc('help_effective_comment_count',{p_post_id:id})
      : Promise.resolve({data:null,error:null}),
  ]);
  let aiSummary:string|null=null;
  if(currentHash&&!summaryRes.error&&summaryRes.data?.content_hash===currentHash){
    aiSummary=summaryRes.data.summary;
  }
  let rejection: Record<string, unknown> | null = null;
  const rejectionRow = rejectionRes.data as {
    id: unknown; reason: unknown; revision_sample: unknown; issues: unknown; quality_score: unknown; created_at: unknown; resubmitted_at: unknown;
  } | null;
  if (rejectionRow) {
    rejection = {
      id: rejectionRow.id,
      reason: rejectionRow.reason,
      revisionSample: rejectionRow.revision_sample,
      issues: Array.isArray(rejectionRow.issues) ? rejectionRow.issues : [],
      qualityScore: rejectionRow.quality_score ?? null,
      createdAt: rejectionRow.created_at,
      resubmittedAt: rejectionRow.resubmitted_at,
    };
  }
  let helpEffectiveComments: number | null = null;
  let helpStatus: 'none' | 'open' | 'resolved' | 'expired' = 'none';
  if (isHelpPost) {
    if (!helpCountRes.error) helpEffectiveComments = Number(helpCountRes.data) || 0;
    const effective = helpEffectiveComments ?? 0;
    const helpRow = data as unknown as {help_resolved_at?:string|null;help_delete_at?:string|null;help_expired_at?:string|null};
    const now = Date.now();
    const expired = Boolean(helpRow.help_expired_at) || (helpRow.help_delete_at ? Date.parse(helpRow.help_delete_at) <= now : false);
    if (helpRow.help_resolved_at && effective >= 2) helpStatus = 'resolved';
    else if (expired && !(helpRow.help_resolved_at && effective >= 2)) helpStatus = expired ? 'expired' : 'open';
    else helpStatus = 'open';
  }
  return {...(data as unknown as Record<string,unknown>),...presented,images:presented.images,aiSummary,rejection,helpEffectiveComments,helpStatus};
  });
  if(response.ok){
    response.headers.set('Cache-Control',cachePublic?'public, max-age=0, s-maxage=20, stale-while-revalidate=60':'private, no-store');
  }
  return response;
}

export async function PATCH(req:NextRequest,{params}:Params){return respond(async()=>{const {db,user}=await context(req);const id=uuid((await params).id),body=await jsonBody(req);const {data:existing,error:existingError}=await db.from('posts').select('status').eq('id',id).eq('author_id',user!.id).single();dbError(existingError);if(!existing)throw new ApiError(404,'内容不存在');const values:Record<string,unknown>={};if(body.title!==undefined)values.title=textField(body.title,'标题',1,80);if(body.body!==undefined)values.body=textField(body.body,'正文',1,5000);if(body.tag_id!==undefined){const tag=Number(body.tag_id);if(!Number.isInteger(tag)||tag<1)throw new ApiError(400,'分类无效');values.tag_id=tag}if(!Object.keys(values).length)throw new ApiError(400,'没有修改内容');if(existing.status!=='draft')values.status='pending_review';values.updated_at=new Date().toISOString();const {data,error}=await db.from('posts').update(values).eq('id',id).eq('author_id',user!.id).select().single();dbError(error);return data})}
export async function DELETE(req:NextRequest,{params}:Params){return respond(async()=>{
  const {db,user}=await context(req);
  const id=uuid((await params).id);
  const admin=adminClient();
  const {data:post,error:postError}=await admin.from('posts').select('id,author_id,resource_data').eq('id',id).maybeSingle();
  dbError(postError);
  if(!post)throw new ApiError(404,'内容不存在');
  // 作者本人可删自己的作品；管理员与内容管理员可删任意作品（先验权再执行删除及清理）。
  if(post.author_id!==user!.id){
    const {data:profile,error:profileError}=await admin.from('profiles').select('role').eq('id',user!.id).maybeSingle();
    dbError(profileError);
    if(profile?.role!=='admin'&&profile?.role!=='content_manager'){
      throw new ApiError(403,'无权删除该内容');
    }
  }
  const attachments=readAttachments(post.resource_data);
  let {data,error}=await db.rpc('delete_post',{p_post_id:id});
  // 广告位引用会让外键置空撞上检查约束；仅在验权通过且删除撞约束时解绑并重试。
  if(error&&(error.code==='23514'||error.code==='23503'||/exploration_ad_settings/i.test(error.message||''))){
    await detachExplorationAd(db, id);
    ({data,error}=await db.rpc('delete_post',{p_post_id:id}));
  }
  dbError(error);
  if(attachments.length){
    await admin.storage.from(ATTACHMENT_BUCKET).remove(attachments.map((item)=>item.path));
  }
  return data;
})}
