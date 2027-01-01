export type DmUploadedFile = {
  path: string;
  name: string;
  size: number;
  mime: string;
  kind: string;
  label: string;
  ext: string;
  expiresAt: string;
  retentionDays: number;
  tier: string;
};

export type DmUploadProgress = {
  loaded: number;
  total: number;
  percent: number;
};

type DmUploadInitResponse = {
  uploadUrl: string;
  token?: string;
  method?: string;
  storagePath: string;
  name: string;
  ext: string;
  mime: string;
  kind: string;
  label: string;
  expiresAt: string;
  retentionDays: number;
  tier: string;
  maxBytes: number;
};

/**
 * 私聊文件三段式预签直传：
 * 1) POST /api/v1/messages/upload/init 校验权限、会员上限并签发直传地址；
 * 2) XHR PUT 直接流式写入 Supabase Storage（heika-chat 桶，最高 300MB，绕开 Node 内存）；
 * 3) POST /api/v1/messages/upload/commit 校验对象存在、大小及头部签名并返回附件元数据。
 */
export async function uploadDmFileDirect(params: {
  conversationId: string;
  file: File;
  name?: string;
  token?: string | null;
  onProgress?: (progress: DmUploadProgress) => void;
  onXhr?: (xhr: XMLHttpRequest | null) => void;
}): Promise<DmUploadedFile> {
  const { conversationId, file, name, token, onProgress, onXhr } = params;
  const displayName = (name || file.name || "文件").trim() || "文件";
  const authHeaders: Record<string, string> = { "Content-Type": "application/json" };
  if (token) authHeaders.Authorization = `Bearer ${token}`;

  onProgress?.({ loaded: 0, total: file.size, percent: 0 });

  const initRes = await fetch("/api/v1/messages/upload/init", {
    method: "POST",
    headers: authHeaders,
    body: JSON.stringify({
      conversation: conversationId,
      fileName: displayName,
      fileSize: file.size,
      mimeType: file.type || "application/octet-stream",
    }),
  });
  const initJson = (await initRes.json().catch(() => ({}))) as {
    data?: DmUploadInitResponse;
    error?: string;
  };
  if (!initRes.ok || !initJson.data?.uploadUrl || !initJson.data?.storagePath) {
    throw new Error(initJson.error || "获取文件直传地址失败");
  }

  const init = initJson.data;
  const directMime = init.mime || "application/octet-stream";

  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    onXhr?.(xhr);
    xhr.open("PUT", init.uploadUrl);
    xhr.timeout = 15 * 60 * 1000;
    xhr.setRequestHeader("Content-Type", directMime);
    xhr.setRequestHeader("x-upsert", "false");
    xhr.upload.onprogress = (ev) => {
      if (!ev.lengthComputable || !ev.total) return;
      onProgress?.({
        loaded: ev.loaded,
        total: ev.total,
        percent: Math.min(95, Math.round((ev.loaded / ev.total) * 95)),
      });
    };
    xhr.upload.onload = () => onProgress?.({ loaded: file.size, total: file.size, percent: 96 });
    xhr.onload = () => {
      onXhr?.(null);
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve();
        return;
      }
      if (xhr.status === 413) {
        reject(new Error("文件大小超出存储限制"));
        return;
      }
      reject(new Error(`文件直传失败（HTTP ${xhr.status}）`));
    };
    xhr.ontimeout = () => {
      onXhr?.(null);
      reject(new Error("文件上传超时，请检查网络后重试"));
    };
    xhr.onerror = () => {
      onXhr?.(null);
      reject(new Error("网络异常，文件上传失败"));
    };
    xhr.onabort = () => {
      onXhr?.(null);
      reject(new Error("上传已取消"));
    };
    xhr.send(file);
  });

  onProgress?.({ loaded: file.size, total: file.size, percent: 98 });

  const commitRes = await fetch("/api/v1/messages/upload/commit", {
    method: "POST",
    headers: authHeaders,
    body: JSON.stringify({
      conversation: conversationId,
      storagePath: init.storagePath,
      fileName: init.name,
      mimeType: directMime,
    }),
  });
  const commitJson = (await commitRes.json().catch(() => ({}))) as {
    data?: DmUploadedFile;
    error?: string;
  };
  if (!commitRes.ok || !commitJson.data?.path) {
    throw new Error(commitJson.error || "文件校验确认失败");
  }

  onProgress?.({ loaded: file.size, total: file.size, percent: 100 });
  return commitJson.data;
}
