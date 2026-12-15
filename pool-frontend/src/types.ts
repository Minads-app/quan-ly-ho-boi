export type UserRole = 'ADMIN' | 'STAFF' | 'CASHIER' | 'GATE_KEEPER' | 'COACH';
export type TicketCategory = 'DAILY' | 'MONTHLY' | 'MULTI' | 'LESSON';
export type TicketStatus = 'UNUSED' | 'IN' | 'OUT' | 'IN_USE' | 'EXPIRED' | 'CANCELLED';
export type LessonClassType = 'GROUP' | 'ONE_ON_ONE' | 'ONE_ON_TWO' | 'PRIVATE';
export type CardStatus = 'UNUSED' | 'USED' | 'REVOKED';

export interface PermissionsMatrix {
    pos: { view: boolean };
    gate: { view: boolean };
    customers: { view: boolean; create: boolean; edit: boolean; delete: boolean; view_phone?: boolean };
    packages: { view: boolean; create: boolean; edit: boolean; delete: boolean };
    reports: {
        view: boolean;
        export: boolean;
        view_revenue?: boolean;
        view_pnl?: boolean;
        view_expenses?: boolean;
    };
    staff: { view: boolean; create: boolean; edit: boolean; delete: boolean };
    settings: { view: boolean; edit: boolean };
}

export interface Profile {
    id: string;
    full_name: string;
    role: UserRole;
    avatar_url: string | null;
    created_at: string;
    is_active?: boolean;
    can_use_camera?: boolean;
    can_create_expense?: boolean;
    can_manage_inventory?: boolean;
    permissions?: PermissionsMatrix;
}

export interface ExtraStudent {
    name: string;
    birthYear: number | null;
}

export interface TicketType {
    id: string;
    name: string;
    category: 'DAILY' | 'MULTI' | 'MONTHLY' | 'LESSON';
    price: number;
    description: string;
    validity_days: number | null;
    session_count: number | null;
    is_active: boolean;
    duration_months: number | null;
    duration_unit: 'days' | 'months' | null;
    lesson_class_type: LessonClassType | null;
    lesson_schedule_type: 'FIXED' | 'FLEXIBLE' | null;
    student_count: number | null;
    age_price_tiers: { minAge: number; maxAge: number; price: number }[] | null;
    sport_type?: 'SWIMMING' | 'BASKETBALL';
    requires_gate_ticket?: boolean;
}

export interface Promotion {
    id: string;
    name: string;
    type: 'AMOUNT' | 'PERCENT' | 'BONUS_SESSION';
    value: number;
    valid_from: string | null;
    valid_until: string | null;
    is_active: boolean;
    applicable_ticket_types: string[] | null;
    applicable_lesson_types: string[] | null;
    customer_condition: 'ALL' | 'NEW_CUSTOMER' | 'OLD_CUSTOMER';
    auto_apply: boolean;
    combinable: boolean;
}

export interface Voucher {
    id: string;
    promotion_id: string;
    code: string;
    max_uses: number | null;
    used_count: number;
    is_active: boolean;
    created_at: string;
    updated_at: string;
}

export interface ValidatedVoucher {
    voucher_id: string;
    promotion_id: string;
    promo_name: string;
    promo_type: 'AMOUNT' | 'PERCENT' | 'BONUS_SESSION';
    promo_value: number;
}

export interface BusinessInfo {
    business_name?: string;
    business_address?: string;
    business_phone?: string;
    business_email?: string;
    business_logo?: string;
    bank_name?: string;
    bank_account_number?: string;
    bank_account_name?: string;
    print_format?: 'K80' | 'A5';
    pool_open_time?: string;
    pool_close_time?: string;
    gate_control_mode?: string;
}

export interface LessonSchedule {
    id: string;
    ticket_type_id: string;
    day_of_week: number;
    start_time: string;
    end_time: string;
}

export interface Ticket {
    id: string;
    ticket_type_id: string;
    status: TicketStatus;
    customer_name: string | null;
    customer_phone: string | null;
    customer_birth_year: number | null;
    valid_from: string | null;
    valid_until: string | null;
    sold_by: string | null;
    sold_at: string;
    price_paid: number;
    last_scan_direction: 'IN' | 'OUT' | null;
    last_scan_at: string | null;
    source?: 'POS' | 'IMPORT';
    coach_id?: string | null;
    extra_students?: ExtraStudent[] | null;
    created_at: string;
    updated_at: string;
}

export interface SystemSetting {
    key: string;
    value: string;
    updated_at: string;
}

export interface CardBank {
    id: string;
    card_code: string;
    prefix: string | null;
    month_year: string | null;
    sequence_number: number | null;
    random_string: string | null;
    status: CardStatus;
    source: 'SYSTEM' | 'MANUAL';
    batch_number?: number | null;
    batch_note?: string | null;
    created_at: string;
    created_by: string;
}

export interface CardBatchView {
    batch_number: number;
    batch_note: string | null;
    created_at: string;
    total_cards: number;
    unused_cards: number;
    used_cards: number;
}

export interface CheckQrResult {
    success: boolean;
    error?: string;
    message: string;
    ticket_id?: string;
    ticket_status?: string;
    type_name?: string;
    category?: string;
    customer_name?: string;
    pool_close_time?: string;
    remaining_sessions?: number | null;
}

export interface RetailProduct {
    id: string;
    name: string;
    price: number;
    cost_price?: number;
    stock_quantity: number;
    is_active: boolean;
    sku: string | null;
    unit: string;
    parent_id: string | null;
    created_at: string;
    updated_at: string;
}

export interface Customer {
    id: string;
    card_code: string;
    full_name: string;
    phone: string;
    email: string | null;
    birth_date: string | null;
    gender: string | null;
    note: string | null;
    address: string | null;
    hotkey: string | null;
    created_at: string;
    updated_at: string;
}

export interface InventoryAudit {
    id: string;
    status: string;
    note: string | null;
    created_by: string;
    created_at: string;
    profiles?: { full_name: string };
}

export interface InventoryAuditItem {
    id: string;
    audit_id: string;
    product_id: string;
    system_quantity: number;
    actual_quantity: number;
    difference: number;
    created_at: string;
    products?: { name: string; unit: string; sku: string | null };
}

export interface Coach {
    id: string;
    profile_id: string | null;
    full_name: string;
    phone: string | null;
    specialty: string | null;
    is_active: boolean;
    note: string | null;
    created_at: string;
    updated_at: string;
}

export interface CoachAttendance {
    id: string;
    coach_id: string;
    class_name: string;
    teaching_date: string;
    amount: number;
    note: string | null;
    created_by: string | null;
    created_at: string;
    coaches?: { full_name: string };
    profiles?: { full_name: string };
}

export interface BulkExtension {
    id: string;
    closed_start: string;
    closed_end: string;
    days_extended: number;
    total_tickets: number;
    created_at: string;
    created_by: string;
    profiles?: { full_name: string };
}

export interface TicketExtensionLog {
    id: string;
    ticket_id: string;
    bulk_extension_id: string;
    old_valid_until: string;
    new_valid_until: string;
    created_at: string;
    bulk_extensions?: BulkExtension;
}

export type FinancialType = 'INCOME' | 'EXPENSE';
export type CostType = 'FIXED' | 'VARIABLE' | null;
export type PaymentMethodType = 'CASH' | 'TRANSFER' | 'TRANSFER_COMPANY' | 'CARD';
export type FundSourceType = 'SHIFT_CASH' | 'COMPANY_FUND';

export interface FinancialCategory {
    id: string;
    name: string;
    type: FinancialType;
    cost_type: CostType;
    description: string | null;
    sort_order: number;
    is_system: boolean;
    is_active: boolean;
    created_at?: string;
    updated_at?: string;
}

export interface FixedCostTemplate {
    id: string;
    name: string;
    category_id: string | null;
    default_amount: number;
    default_payment_method: PaymentMethodType;
    day_of_month: number;
    note: string | null;
    is_active: boolean;
    created_by?: string | null;
    created_at?: string;
    updated_at?: string;
}

export interface FinancialTransaction {
    id: string;
    transaction_date: string; // YYYY-MM-DD (cho phép chọn ngày quá khứ)
    accounting_month: string; // YYYY-MM
    type: FinancialType;
    cost_type: CostType;
    category_id: string | null;
    category_name: string;
    amount: number;
    payment_method: PaymentMethodType;
    fund_source: FundSourceType;
    description: string;
    template_id?: string | null;
    created_by?: string | null;
    created_by_name?: string | null;
    created_at: string;
    updated_at?: string;
}

export type PnLTaxBasis = 'PROFIT' | 'REVENUE';

export interface PnLTaxConfig {
    ratePct: number;
    basis: PnLTaxBasis;
}

export interface AccountingMonth {
    month: string; // YYYY-MM
    status: 'OPEN' | 'CLOSED';
    closed_at?: string | null;
    closed_by?: string | null;
    note?: string | null;
}
