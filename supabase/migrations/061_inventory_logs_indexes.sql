-- 061_inventory_logs_indexes.sql
-- Tối ưu hiệu năng truy vấn Báo cáo Xuất - Nhập - Tồn kho theo khoảng thời gian dài
CREATE INDEX IF NOT EXISTS idx_inventory_logs_created_at
    ON public.inventory_logs (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_inventory_logs_product_created_at
    ON public.inventory_logs (product_id, created_at DESC);
