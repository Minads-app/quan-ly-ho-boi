-- ============================================================================
-- 060_performance_indexes_orders.sql
-- Bổ sung chỉ mục (Index) cho orders & order_items để tối ưu tốc độ
-- truy vấn doanh thu bán lẻ POS và danh sách hóa đơn khi xem kỳ dài (năm).
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_orders_created_at
    ON public.orders(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_order_items_order_id
    ON public.order_items(order_id);

CREATE INDEX IF NOT EXISTS idx_order_items_product_id
    ON public.order_items(product_id)
    WHERE product_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_order_items_created_at
    ON public.order_items(created_at DESC);

NOTIFY pgrst, 'reload schema';
