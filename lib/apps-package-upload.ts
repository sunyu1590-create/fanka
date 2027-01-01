export type UploadedAppPackage = {
  id: string;
  fileName: string;
  sizeBytes: number;
  sha256: string;
  scanStatus: string;
  scanSummary: string;
};

type DirectUploadInit = {
  uploadUrl: string;
  storagePath: string;
  fileName: string;
  mimeType: string;
  maxFileBytes?: number;
};

/**
 * 应用安装包三段式预签直传：
 * 1) POST /api/v1/apps/upload/init 校验权限、后缀、大小与配额并签发直传地址；
 * 2) XHR PUT 直接流式写入 Supabase Storage（app-packages 桶，支持 600MB，绕开 Node 内存）；
 * 3) POST /api/v1/apps/upload/commit 由服务端流式校验文件头签名与 SHA-256 并登记渠道。
 */
export async function uploadAppPackageDirect(params: {
  appId: string;
  versionId?: string | null;
  file: File;
  token?: string | null;
  onProgress?: (percent: number) => void;
  onXhr?: (xhr: XMLHttpRequest | null) => void;
}): Promise<UploadedAppPackage> {
  const { appId, versionId = null, file, token, onProgress, onXhr } = params;
  const authHeaders: Record<string, string> = { "Content-Type": "application/json" };
  if (token) authHeaders.Authorization = `Bearer ${token}`;

  onProgress?.(0);

  const initRes = await fetch("/api/v1/apps/upload/init", {
    method: "POST",
    headers: authHeaders,
    body: JSON.stringify({
      appId,
      versionId,
      fileName: file.name,
      fileSize: file.size,
      mimeType: file.type || "application/octet-stream",
    }),
  });
  const initJson = (await initRes.json().catch(() => ({}))) as {
    data?: DirectUploadInit;
    error?: string;
  };
  if (!initRes.ok || !initJson.data?.uploadUrl || !initJson.data?.storagePath) {
    throw new Error(initJson.error || "获取安装包直传地址失败");
  }

  const init = initJson.data;
  const directMime = init.mimeType || file.type || "application/octet-stream";

  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    onXhr?.(xhr);
    xhr.open("PUT", init.uploadUrl);
    xhr.timeout = 15 * 60 * 1000;
    xhr.setRequestHeader("Content-Type", directMime);
    xhr.setRequestHeader("x-upsert", "false");
    xhr.upload.onprogress = (ev) => {
      if (!ev.lengthComputable) return;
      onProgress?.(Math.min(95, Math.round((ev.loaded / ev.total) * 95)));
    };
    xhr.upload.onload = () => onProgress?.(96);
    xhr.onload = () => {
      onXhr?.(null);
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve();
        return;
      }
      if (xhr.status === 413) {
        reject(new Error("安装包大小超出存储限制"));
        return;
      }
      reject(new Error(`安装包直传失败（HTTP ${xhr.status}）`));
    };
    xhr.ontimeout = () => {
      onXhr?.(null);
      reject(new Error("安装包上传超时，请检查网络后重试"));
    };
    xhr.onerror = () => {
      onXhr?.(null);
      reject(new Error("网络异常，安装包上传失败"));
    };
    xhr.onabort = () => {
      onXhr?.(null);
      reject(new Error("已取消上传"));
    };
    xhr.send(file);
  });

  onProgress?.(98);

  const commitRes = await fetch("/api/v1/apps/upload/commit", {
    method: "POST",
    headers: authHeaders,
    body: JSON.stringify({
      appId,
      versionId,
      storagePath: init.storagePath,
      fileName: init.fileName,
      mimeType: directMime,
    }),
  });
  const commitJson = (await commitRes.json().catch(() => ({}))) as {
    data?: { file?: UploadedAppPackage };
    error?: string;
  };
  if (!commitRes.ok || !commitJson.data?.file) {
    throw new Error(commitJson.error || "安装包校验登记失败");
  }
  onProgress?.(100);
  return commitJson.data.file;
}
