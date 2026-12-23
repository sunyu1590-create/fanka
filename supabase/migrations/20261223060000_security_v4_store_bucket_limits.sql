-- ============================================================================
-- Security v4: 商城私有存储桶 (store-products / store-proofs) 桶级体积与类型兜底限制
-- 对应服务端校验入口: app/api/v1/store/upload/route.ts
--   - store-products:
--       product <= 30 MiB (ATTACHMENT_MIME)
--       cover   <= 6 MiB  (JPG/PNG/WebP)
--       media   <= 6 MiB (image) / 100 MiB (video/mp4, video/webm)
--       => 桶级上限 100 MiB (104857600 bytes)，allowed_mime_types 维持 NULL 由服务端白名单 + 魔数校验
--   - store-proofs:
--       proof   <= 8 MiB  (JPG/PNG/WebP/PDF)
--       report  <= 4 MiB  (JPG/PNG/WebP)
--       => 桶级上限 8 MiB (8388608 bytes)，allowed_mime_types 严格限定 JPG/PNG/WebP/PDF
-- ============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'store-products',
  'store-products',
  false,
  104857600,
  null
)
on conflict (id) do update
set
  public = false,
  file_size_limit = excluded.file_size_limit;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'store-proofs',
  'store-proofs',
  false,
  8388608,
  array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
on conflict (id) do update
set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
