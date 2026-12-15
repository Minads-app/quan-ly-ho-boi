-- ============================================================================
-- 059_business_report_permissions_and_tax.sql
-- 1. Thêm cột giá vốn (cost_price) cho bảng products (tính lãi gộp POS tự động)
-- 2. Seed cấu hình % Thuế khoán / Thuế TNDN ước tính trong system_settings
-- 3. Bổ sung hàm kiểm tra quyền xem Báo cáo KQKD & quyền xem Chi phí
-- 4. Mở quyền SELECT RLS có kiểm soát cho nhân viên được cấp quyền xem P&L
-- 5. Siết chặt RLS bảng profiles để user thường không tự nâng quyền permissions
-- ============================================================================

-- 1. Thêm cột cost_price vào bảng products
ALTER TABLE public.products
    ADD COLUMN IF NOT EXISTS cost_price INTEGER NOT NULL DEFAULT 0 CHECK (cost_price >= 0);

COMMENT ON COLUMN public.products.cost_price IS 'Giá vốn nhập của sản phẩm bán lẻ (VNĐ) dùng để tính lãi gộp POS.';

-- 2. Seed cấu hình thuế mặc định vào system_settings
INSERT INTO public.system_settings (key, value, updated_at)
VALUES ('pnl_tax_config_v1', '{"ratePct": 0, "basis": "PROFIT"}'::jsonb, now())
ON CONFLICT (key) DO NOTHING;

-- 3. Hàm kiểm tra quyền xem Báo cáo KQKD & Chi phí
CREATE OR REPLACE FUNCTION public.can_user_view_pnl()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE id = auth.uid()
          AND (
              role = 'ADMIN'
              OR COALESCE(
                  (permissions->'reports'->>'view_pnl')::boolean,
                  COALESCE(
                      (permissions->'reports'->>'view')::boolean,
                      role = 'CASHIER'
                  )
              ) = true
          )
    );
$$;

CREATE OR REPLACE FUNCTION public.can_user_view_expenses()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE id = auth.uid()
          AND (
              role = 'ADMIN'
              OR COALESCE((permissions->'reports'->>'view_expenses')::boolean, false) = true
          )
    );
$$;

-- 4. Cập nhật RLS cho financial_categories, fixed_cost_templates, financial_transactions
-- Tách riêng SELECT (cho phép nhân viên có quyền xem P&L đọc theo phạm vi) và Ghi (chỉ ADMIN)

-- 4a. financial_categories
DROP POLICY IF EXISTS "fin_categories_admin_all" ON public.financial_categories;
DROP POLICY IF EXISTS "fin_categories_select_authorized" ON public.financial_categories;
DROP POLICY IF EXISTS "fin_categories_insert_admin" ON public.financial_categories;
DROP POLICY IF EXISTS "fin_categories_update_admin" ON public.financial_categories;
DROP POLICY IF EXISTS "fin_categories_delete_admin" ON public.financial_categories;

CREATE POLICY "fin_categories_select_authorized"
    ON public.financial_categories FOR SELECT
    TO authenticated
    USING (
        public.is_admin_user()
        OR (
            public.can_user_view_pnl()
            AND (type = 'INCOME' OR public.can_user_view_expenses())
        )
    );

CREATE POLICY "fin_categories_insert_admin"
    ON public.financial_categories FOR INSERT
    TO authenticated
    WITH CHECK (public.is_admin_user());

CREATE POLICY "fin_categories_update_admin"
    ON public.financial_categories FOR UPDATE
    TO authenticated
    USING (public.is_admin_user())
    WITH CHECK (public.is_admin_user());

CREATE POLICY "fin_categories_delete_admin"
    ON public.financial_categories FOR DELETE
    TO authenticated
    USING (public.is_admin_user());

-- 4b. financial_transactions
DROP POLICY IF EXISTS "fin_transactions_admin_all" ON public.financial_transactions;
DROP POLICY IF EXISTS "fin_transactions_select_authorized" ON public.financial_transactions;
DROP POLICY IF EXISTS "fin_transactions_insert_admin" ON public.financial_transactions;
DROP POLICY IF EXISTS "fin_transactions_update_admin" ON public.financial_transactions;
DROP POLICY IF EXISTS "fin_transactions_delete_admin" ON public.financial_transactions;

CREATE POLICY "fin_transactions_select_authorized"
    ON public.financial_transactions FOR SELECT
    TO authenticated
    USING (
        public.is_admin_user()
        OR (
            public.can_user_view_pnl()
            AND (type = 'INCOME' OR public.can_user_view_expenses())
        )
    );

CREATE POLICY "fin_transactions_insert_admin"
    ON public.financial_transactions FOR INSERT
    TO authenticated
    WITH CHECK (public.is_admin_user());

CREATE POLICY "fin_transactions_update_admin"
    ON public.financial_transactions FOR UPDATE
    TO authenticated
    USING (public.is_admin_user())
    WITH CHECK (public.is_admin_user());

CREATE POLICY "fin_transactions_delete_admin"
    ON public.financial_transactions FOR DELETE
    TO authenticated
    USING (public.is_admin_user());

-- 4c. fixed_cost_templates
DROP POLICY IF EXISTS "fixed_templates_admin_all" ON public.fixed_cost_templates;
DROP POLICY IF EXISTS "fixed_templates_select_authorized" ON public.fixed_cost_templates;
DROP POLICY IF EXISTS "fixed_templates_insert_admin" ON public.fixed_cost_templates;
DROP POLICY IF EXISTS "fixed_templates_update_admin" ON public.fixed_cost_templates;
DROP POLICY IF EXISTS "fixed_templates_delete_admin" ON public.fixed_cost_templates;

CREATE POLICY "fixed_templates_select_authorized"
    ON public.fixed_cost_templates FOR SELECT
    TO authenticated
    USING (
        public.is_admin_user()
        OR (public.can_user_view_pnl() AND public.can_user_view_expenses())
    );

CREATE POLICY "fixed_templates_insert_admin"
    ON public.fixed_cost_templates FOR INSERT
    TO authenticated
    WITH CHECK (public.is_admin_user());

CREATE POLICY "fixed_templates_update_admin"
    ON public.fixed_cost_templates FOR UPDATE
    TO authenticated
    USING (public.is_admin_user())
    WITH CHECK (public.is_admin_user());

CREATE POLICY "fixed_templates_delete_admin"
    ON public.fixed_cost_templates FOR DELETE
    TO authenticated
    USING (public.is_admin_user());

-- 5. Cập nhật RLS SELECT cho coach_attendances (cho phép nhân viên có quyền P&L + Chi phí đọc thù lao HLV)
DROP POLICY IF EXISTS "coach_attendances_select_auth" ON public.coach_attendances;
CREATE POLICY "coach_attendances_select_auth"
    ON public.coach_attendances FOR SELECT TO authenticated
    USING (
        public.is_admin_user()
        OR EXISTS (SELECT 1 FROM public.coaches c WHERE c.id = coach_id AND c.profile_id = auth.uid())
        OR (public.can_user_view_pnl() AND public.can_user_view_expenses())
    );

-- 6. Siết chặt RLS bảng profiles: user thường không được tự sửa role, permissions, can_create_expense, can_manage_inventory
DROP POLICY IF EXISTS "profiles_update_own_details_only" ON public.profiles;
CREATE POLICY "profiles_update_own_details_only"
    ON public.profiles FOR UPDATE
    TO authenticated
    USING (auth.uid() = id)
    WITH CHECK (
        auth.uid() = id
        AND role = (SELECT p.role FROM public.profiles p WHERE p.id = auth.uid())
        AND permissions IS NOT DISTINCT FROM (SELECT p.permissions FROM public.profiles p WHERE p.id = auth.uid())
        AND can_create_expense IS NOT DISTINCT FROM (SELECT p.can_create_expense FROM public.profiles p WHERE p.id = auth.uid())
        AND can_manage_inventory IS NOT DISTINCT FROM (SELECT p.can_manage_inventory FROM public.profiles p WHERE p.id = auth.uid())
    );

NOTIFY pgrst, 'reload schema';
