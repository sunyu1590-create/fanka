-- 应用中心托管安装包补齐常用格式（apks/xapk/apkm/aab/msix/msixbundle/appx/pkg/rpm/flatpak/snap/xz/bz2/ipa/hap）
-- 私聊存储桶 heika-chat 单文件上限提升至 300 MiB（会员梯度：free 100MB · plus 200MB · pro 300MB）

update storage.buckets
set allowed_mime_types = null,
    file_size_limit = 314572800
where id = 'heika-chat';

insert into public.app_platform_settings (key, value, updated_at)
values (
  'allowed_extensions',
  '["apk","apks","xapk","apkm","aab","exe","msi","msix","msixbundle","appx","dmg","pkg","appimage","deb","rpm","flatpak","snap","zip","gz","xz","bz2","crx","xpi","ipa","hap","pdf","json"]'::jsonb,
  now()
)
on conflict (key) do update
set value = excluded.value,
    updated_at = excluded.updated_at;
