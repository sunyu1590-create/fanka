-- 提现拆分收益时，同一订单项会同时存在「可结算」与「冻结」两行；
-- 原部分唯一索引只排除 frozen，导致冻结行结算为 paid（或拒绝后回到 available）时
-- 与剩余可结算行撞唯一键，提现无法完成。
--
-- 收益是否重复发放由购买事务与幂等键保证，不依赖该唯一索引；
-- 这里改为普通索引，保留按订单项查询与对账能力。
drop index if exists public.store_earnings_item_unique;
create index if not exists store_earnings_item_idx on public.store_creator_earnings(order_item_id);
