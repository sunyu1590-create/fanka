import { expect, test, type Page } from "@playwright/test";

const userId="11111111-1111-4111-8111-111111111111";
async function enter(page:Page, loggedIn=false) {
  await page.addInitScript(({loggedIn,userId})=>{
    localStorage.setItem("heika-demo-v1",JSON.stringify({onboardingDone:true}));
    if(loggedIn) localStorage.setItem(`heika-user-${userId}`,JSON.stringify({onboardingDone:true}));
    if(loggedIn) localStorage.setItem("sb-composer-auth-token",JSON.stringify({access_token:"e30.eyJzdWIiOiJjb21wb3NlciJ9.sig",token_type:"bearer",expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,refresh_token:"test",user:{id:userId,aud:"authenticated",role:"authenticated",email:"composer@example.test",app_metadata:{provider:"email",providers:["email"]},user_metadata:{},created_at:"2026-11-08T00:00:00Z"}}));
  },{loggedIn,userId});
  await page.route("**/api/client-config",route=>route.fulfill({json:{url:"https://composer.supabase.co",key:"eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiJ9.signature"}}));
  await page.route("https://composer.supabase.co/**",route=>route.fulfill({json:{id:userId,aud:"authenticated",role:"authenticated",email:"composer@example.test",app_metadata:{provider:"email",providers:["email"]},user_metadata:{}}}));
  await page.route("**/api/v1/**",route=> {
    const path=new URL(route.request().url()).pathname;
    if(path.includes("categories")) return route.fulfill({json:{data:{items:[{id:1,name:path.includes("ai")?"AI 知识":"生活",kind:"category"}]}}});
    if(path.includes("topics")) return route.fulfill({json:{data:[{id:1,name:"生活"},{id:2,name:"科技"}]}});
    if(path.endsWith("library-state")) return route.fulfill({json:{data:{profile:{nickname:"测试创作者",role:"user"},own:[],prefs:null,bookmarks:[],interactions:[],interests:[]}}});
    return route.fulfill({json:{data:{items:[]}}});
  });
  await page.route("**/api/demo/cards**",route=>route.fulfill({json:{data:[]}}));
  await page.goto("/");
  if(loggedIn) await expect(page.locator(".demo-pill")).toHaveCount(0);
  const skip=page.getByRole("button",{name:/先随便看看/});
  if(await skip.isVisible()) await skip.click();
  // Desktop uses the compact label "发布"; the compact/mobile entry exposes
  // the explicit accessible name "发布内容".
  await page.getByRole("button",{name:/^发布(内容)?$/}).click();
  await expect(page.locator(".composer-modal")).toBeVisible();
}

test("editor preserves immediate exits, Markdown preview, channel drafts and responsive themes",async({page})=>{
  await enter(page);
  const errors:string[]=[];page.on("pageerror",error=>errors.push(error.message));
  await page.getByRole("textbox",{name:"标题",exact:true}).fill("长标题创作测试".repeat(8));
  await page.getByRole("textbox",{name:"正文",exact:true}).fill("## 真实预览\n\n一段**加粗文字**与正文。\n".repeat(12));
  await expect(page.getByRole("toolbar",{name:"Markdown 工具栏"})).toBeVisible();
  await page.getByRole("button",{name:"粗体",exact:true}).click();
  await expect(page.getByRole("textbox",{name:"正文",exact:true})).toBeFocused();
  await page.getByRole("textbox",{name:"正文",exact:true}).evaluate((el:HTMLTextAreaElement)=>{el.setSelectionRange(0,0);el.blur();});
  await page.locator(".composer-workspace").evaluate(el=>{el.scrollTop=0;});
  for(const width of [320,1280]) for(const theme of ["light","dark"]) {
    await page.setViewportSize({width,height:820});
    await page.evaluate(theme=>{document.documentElement.dataset.theme=theme;},theme);
    await expect.poll(()=>page.locator(".composer-modal").evaluate(el=>{const sample=document.createElement("span");sample.style.cssText="background:var(--bg);transition:none";document.body.appendChild(sample);const color=getComputedStyle(sample).backgroundColor;sample.remove();return getComputedStyle(el).backgroundColor===color;})).toBeTruthy();
    await expect.poll(()=>page.getByRole("textbox",{name:"标题",exact:true}).evaluate(el=>el.scrollHeight<=el.clientHeight+1)).toBeTruthy();
    expect(await page.locator(".composer-modal").evaluate(el=>el.scrollWidth<=el.clientWidth)).toBeTruthy();
    const button=page.locator(".composer-footer>.primary-button");await expect(button).toBeInViewport();
    await expect(page.locator(".bottom-nav")).toBeHidden();
    await page.screenshot({path:`test-results/composer-${width}-${theme}.png`});
  }
  await page.getByRole("button",{name:"预览",exact:true}).click();
  await expect(page.getByRole("dialog",{name:"内容预览"}).locator("h2",{hasText:"真实预览"}).first()).toBeVisible();
  await page.getByRole("button",{name:"返回编辑，当前：内容预览"}).click();
  await page.getByRole("textbox",{name:"标题",exact:true}).fill("退出前最后输入");
  await page.locator(".composer-back").click();
  await expect(page.locator(".composer-modal")).toHaveCount(0);
  await page.getByRole("button",{name:/^发布(内容)?$/}).click();
  await page.getByRole("button",{name:/草稿箱/}).click();
  await expect(page.getByRole("dialog",{name:"草稿箱"})).toBeVisible();
  await page.getByRole("button",{name:/退出前最后输入/}).click();
  await expect(page.getByRole("textbox",{name:"标题",exact:true})).toHaveValue("退出前最后输入");
  // 发布去向改由 AI 判断，不再有手选频道与手选内容类型；从本机草稿箱恢复后标题必须原样保留。
  await expect(page.locator(".composer-route")).toBeVisible();
  await expect(page.getByRole("textbox",{name:"标题",exact:true})).toHaveValue("退出前最后输入");
  await expect(page.getByRole("combobox",{name:"AI 内容类型"})).toHaveCount(0);
  await page.getByRole("button",{name:/更多发布设置/}).click();
  await expect(page.getByRole("dialog",{name:"更多发布设置"})).toBeVisible();
  await page.getByRole("button",{name:"返回编辑，当前：更多发布设置"}).click();
  expect(errors).toEqual([]);
});

test("nine images retain cover and order through preview, replace, removal and recovery",async({page})=>{
  await enter(page);
  const png=await page.evaluate(()=>{const canvas=document.createElement("canvas");canvas.width=32;canvas.height=32;const ctx=canvas.getContext("2d")!;ctx.fillStyle="#b99a59";ctx.fillRect(0,0,32,32);return canvas.toDataURL("image/png").split(",")[1];});
  const files=Array.from({length:9},(_,i)=>({name:`image-${i}.png`,mimeType:"image/png",buffer:Buffer.from(png,"base64")}));
  await page.locator(".composer-media-choice input[type=file]").first().setInputFiles(files);
  await expect(page.locator(".composer-media-strip figure")).toHaveCount(9);
  await page.getByRole("button",{name:"预览第 3 张图片",exact:true}).click();
  const imageUrl=await page.locator(".composer-media-preview>img").getAttribute("src");
  await page.getByRole("button",{name:"设为封面",exact:true}).click();
  await page.getByRole("button",{name:"前移",exact:true}).click();
  await page.getByRole("button",{name:"返回编辑，当前：图片管理"}).click();
  await expect(page.locator(".composer-media-strip figure").nth(1).locator(".composer-cover-badge")).toBeVisible();
  const last=page.locator(".composer-media-strip figure").nth(3); const lastId=await last.getAttribute("data-composer-image");
  await last.dragTo(page.locator(".composer-media-strip figure").nth(2));
  await expect(page.locator(".composer-media-strip figure").nth(2)).toHaveAttribute("data-composer-image",lastId!);
  await page.getByRole("button",{name:"预览",exact:true}).click();
  await expect(page.locator(".composer-preview-media img").first()).toHaveAttribute("src",imageUrl!);
  await page.getByRole("button",{name:"返回编辑，当前：内容预览"}).click();
  await page.getByRole("button",{name:"预览第 1 张图片",exact:true}).click();
  const beforeReplace=await page.locator(".composer-media-preview>img").getAttribute("src");
  await page.locator(".composer-media-actions input").setInputFiles(files[0]);
  await expect(page.locator(".composer-media-preview>img")).not.toHaveAttribute("src",beforeReplace!);
  await page.getByRole("button",{name:"删除",exact:true}).click();
  await expect(page.locator(".composer-media-strip figure")).toHaveCount(8);
  await page.locator(".composer-back").click();
  await expect(page.locator(".composer-modal")).toHaveCount(0);
  await page.getByRole("button",{name:/^发布(内容)?$/}).click();
  await page.getByRole("button",{name:/草稿箱/}).click();
  await expect(page.getByRole("dialog",{name:"草稿箱"})).toBeVisible();
  await page.getByRole("button",{name:/未命名草稿/}).click();
  await expect(page.locator(".composer-media-strip figure")).toHaveCount(8);
});

test("new drafts stay local and can be resumed explicitly from the DraftBox",async({page})=>{
  await enter(page,true);
  let cloudDraftWrites=0;
  await page.route("**/api/v1/library-state",async route=>{
    if(route.request().method()==="POST" && route.request().postDataJSON()?.action==="draft") cloudDraftWrites++;
    return route.fallback();
  });
  await page.getByRole("textbox",{name:"标题",exact:true}).fill("离线保留");
  await page.getByRole("textbox",{name:"正文",exact:true}).fill("本机文字需要在同步失败后继续保留。");
  await expect(page.locator(".composer-footer")).toContainText("已保存到本机");
  await page.getByRole("button",{name:/草稿箱/}).click();
  const drafts=page.getByRole("dialog",{name:"草稿箱"});
  await expect(drafts).toBeVisible();
  await drafts.getByRole("button",{name:/离线保留/}).click();
  await expect(page.getByRole("textbox",{name:"标题",exact:true})).toHaveValue("离线保留");
  await expect(page.getByRole("textbox",{name:"正文",exact:true})).toHaveValue("本机文字需要在同步失败后继续保留。");
  expect(cloudDraftWrites).toBe(0);
});

test("submit sends the existing review action once and stays in the foreground result view",async({page})=>{
  await enter(page,true);
  let submits=0;
  await page.route("**/api/v1/library-state",async route=>{
    if(route.request().method()!=="POST")return route.fallback();
    const payload=route.request().postDataJSON();
    if(payload.action==="publish") {submits++;await new Promise(resolve=>setTimeout(resolve,200));}
    return route.fulfill({json:{data:{id:301,cloudId:"33333333-3333-4333-8333-333333333333",status:payload.action==="publish"?"pending_review":"draft",title:payload.title,body:payload.body,tag:"生活",topics:[],author:"测试创作者",date:"2026-11-08",cover:"",channel:"community"}}});
  });
  await page.getByRole("textbox",{name:"标题",exact:true}).fill("正确提交审核");
  await page.getByRole("textbox",{name:"正文",exact:true}).fill("内容提交后仍需审核，不应被标记为公开发布成功。");
  const submit=page.locator(".composer-footer>.primary-button");
  // AI 在发布会话内自动判断去向，不额外插入二次确认弹窗。
  await submit.click();
  await expect(page.locator(".fp-overlay")).toBeVisible();
  await expect(page.locator(".fp-overlay")).toContainText("已提交审核");
  await expect(page.locator(".fp-overlay")).toContainText("作品已进入人工审核队列，审核结果将通过通知告知。");
  const fullscreenOwnsViewport = await page.locator(".fp-overlay").evaluate((element) => {
    const rect = element.getBoundingClientRect();
    const bottomPoint = document.elementFromPoint(window.innerWidth / 2, window.innerHeight - 4);
    return rect.top <= 0 && rect.left <= 0 && rect.right >= window.innerWidth && rect.bottom >= window.innerHeight && Boolean(bottomPoint && element.contains(bottomPoint));
  });
  expect(fullscreenOwnsViewport).toBe(true);
  await expect(page.locator(".fp-overlay")).not.toContainText("发布成功");
  expect(submits).toBe(1);
});

test("topics and poll remain functional behind progressive controls",async({page})=>{
  await enter(page);
  await page.getByRole("textbox",{name:"标题",exact:true}).fill("组合创作测试");
  await page.getByRole("textbox",{name:"正文",exact:true}).fill("Markdown 与投票将在真实内容预览中展示。");
  await page.getByRole("button",{name:/# 话题/}).click();
  const topics=page.getByRole("dialog",{name:"选择话题"});
  await topics.getByRole("button",{name:"#科技",exact:true}).click();
  await topics.getByRole("button",{name:"完成",exact:true}).click();
  await expect(page.getByRole("button",{name:/# 话题/})).toContainText("#科技");
  await page.getByRole("button",{name:/更多发布设置/}).click();
  await page.getByRole("textbox",{name:"投票问题",exact:true}).fill("你更喜欢哪种内容？");
  await page.getByRole("textbox",{name:"投票选项 1",exact:true}).fill("图文");
  await page.getByRole("textbox",{name:"投票选项 2",exact:true}).fill("教程");
  // AI 工作台现在直接展示在发布页，不再收进「更多发布设置」；Markdown 优化改为底部独立按钮。
  await expect(page.locator(".composer-sheet .ai-workbench-demo")).toHaveCount(0);
  await page.getByRole("button",{name:"返回编辑，当前：更多发布设置"}).click();
  await expect(page.locator(".ai-workbench-demo")).toBeVisible();
  await page.locator(".ai-workbench-trigger").click();
  await expect(page.getByRole("button",{name:"润色正文",exact:true})).toBeVisible();
  await expect(page.locator(".ai-workbench-modes").getByRole("button",{name:"Markdown 优化",exact:true})).toHaveCount(0);
  await expect(page.locator(".composer-markdown-optimize")).toBeVisible();
  await page.locator(".ai-workbench-trigger").click();
  await page.getByRole("button",{name:"预览",exact:true}).click();
  await expect(page.locator(".composer-preview-poll")).toContainText("图文");
  await page.getByRole("button",{name:"返回编辑，当前：内容预览"}).click();
});

test("AI 检测只在点击发布后触发，给出去向结果且不再要求资源信息",async({page})=>{
  await enter(page,true);
  let classificationRequests = 0;
  let submitPayload: Record<string, unknown> | null = null;
  await page.route("**/api/v1/composer", async (route) => {
    classificationRequests += 1;
    await route.fulfill({json:{data:{route:{channel:"ai",contentType:"prompt",category:"AI 知识",confidence:0.92,reason:"内容包含可复用提示词模板",source:"rule"},topics:["AI 写作"]}}});
  });
  await page.route("**/api/v1/ai-space", async (route) => {
    const payload = route.request().postDataJSON() as Record<string, unknown>;
    if (payload.action === "submit") submitPayload = payload;
    // Keep the foreground progress state visible long enough to verify its AI destination.
    if (payload.action === "submit") await new Promise((resolve) => setTimeout(resolve, 350));
    await route.fulfill({json:{data:{id:302,cloudId:"44444444-4444-4444-8444-444444444444",status:payload.action === "submit" ? "pending_review" : "draft",title:payload.title,body:payload.body,category:payload.category || "AI 知识",topics:payload.topics || [],author:"测试创作者",date:"2026-11-08",cover:"",channel:"ai",contentType:payload.contentType || "prompt"}}});
  });
  await page.getByRole("textbox",{name:"标题",exact:true}).fill("一套可直接复用的写作提示词");
  await page.getByRole("textbox",{name:"正文",exact:true}).fill("这是我最常用的系统提示词，复制到对话框就能用：你是一位中文编辑，请保留原意，只优化结构和标点。");
  // 输入过程中不触发 AI 检测；点击发布后获取真实分类结果并进入前台会话。
  expect(classificationRequests).toBe(0);
  await page.locator(".composer-footer>.primary-button").click();
  await expect(page.locator(".fp-overlay")).toBeVisible();
  await expect.poll(() => classificationRequests).toBe(1);
  await expect(page.locator(".fp-progress-eyebrow")).toContainText("AI 空间");
  await expect.poll(() => submitPayload?.contentType).toBe("prompt");
  // 资源信息表单已全平台取消，标题 + 正文即可发布。
  await expect(page.getByRole("textbox",{name:/适用模型/})).toHaveCount(0);
  await expect(page.getByRole("textbox",{name:/应用场景/})).toHaveCount(0);
  await expect(page.getByRole("textbox",{name:/完整提示词/})).toHaveCount(0);
  await expect(page.getByRole("textbox",{name:/资源名称|资源介绍|资源地址/})).toHaveCount(0);
  // 分类判定不会要求额外资源字段。
});

test("unavailable signed previews never remove persisted media associations",async({page})=>{
  await page.addInitScript(()=>localStorage.setItem("heika-compose-community-guest",JSON.stringify({title:"保留附件关联",body:"即使无法获取预览地址，也不能丢失已上传图片路径。",tag:"生活",topics:[],images:[{id:"restored-image",path:"owner/preserved.jpg"}],coverIndex:0})));
  await enter(page);
  await page.getByRole("button",{name:/草稿箱/}).click();
  const drafts=page.getByRole("dialog",{name:"草稿箱"});
  await expect(drafts).toBeVisible();
  const migratedStoragePath=await page.evaluate(async()=>new Promise<string>((resolve,reject)=>{
    const request=indexedDB.open("heika-local-drafts",1);
    request.onerror=()=>reject(request.error);
    request.onsuccess=()=>{const tx=request.result.transaction("drafts","readonly");const get=tx.objectStore("drafts").get("legacy-heika-compose-community-guest");get.onsuccess=()=>resolve(get.result?.images?.[0]?.storagePath||"");get.onerror=()=>reject(get.error);};
  }));
  expect(migratedStoragePath).toBe("owner/preserved.jpg");
  await drafts.getByRole("button",{name:/保留附件关联/}).click();
  await expect(page.locator(".composer-media-strip figure")).toHaveCount(1);
  const mediaPath=await page.evaluate(async()=>new Promise<string>((resolve,reject)=>{
    const request=indexedDB.open("heika-local-drafts",1);
    request.onerror=()=>reject(request.error);
    request.onsuccess=()=>{const tx=request.result.transaction("drafts","readonly");const get=tx.objectStore("drafts").get("legacy-heika-compose-community-guest");get.onsuccess=()=>resolve(get.result?.images?.[0]?.storagePath||"");get.onerror=()=>reject(get.error);};
  }));
  expect(mediaPath).toBe("owner/preserved.jpg");
});
