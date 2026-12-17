-- 私聊文件上传全类型开放：heika-chat 存储桶放开 MIME 白名单、单文件上限提升到 50MB（对齐 Pro 等级）。
-- 背景：桶原先只允许 image/jpeg,image/png,image/webp 且上限 5MB，导致 PDF / 压缩包 / 文本 / 视频
-- 以及大于 5MB 的图片在存储层被直接拒绝，服务端返回「文件上传失败」（网页端与 APP 端同时失败）。
-- 会员等级的单文件大小限制仍由服务端接口校验（free 20MB · Plus 30MB · Pro 50MB）。
update storage.buckets
set allowed_mime_types = null,
    file_size_limit = 52428800
where id = 'heika-chat';
