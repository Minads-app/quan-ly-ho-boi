/* eslint-disable @typescript-eslint/no-explicit-any */
import { supabase } from '../lib/supabase';
import type {
    FinancialTransaction,
    PaymentMethodType,
    PnLTaxConfig,
} from '../types';
import {
    fetchAllSupabaseRows,
    fetchFinancialTransactions,
    getMonthsInRange,
} from './financialService';
import { getLastDayOfMonthLocal, getTodayLocalVN } from './helpers';

export type ReportPeriodMode =
    | 'TODAY'
    | 'THIS_MONTH'
    | 'LAST_MONTH'
    | 'THIS_QUARTER'
    | 'THIS_YEAR'
    | 'MONTH_RANGE'
    | 'DATE_RANGE';

export interface PeriodBounds {
    from: string; // YYYY-MM-DD
    to: string;   // YYYY-MM-DD
    label: string;
}

export interface ServiceBreakdownRow {
    key: string;
    name: string;
    group: string;
    quantity: number;
    grossAmount: number;
    discountAmount: number;
    netAmount: number;
}

export interface ProductBreakdownRow {
    productId: string;
    productName: string;
    unit: string;
    quantity: number;
    revenue: number;
    unitCostPrice: number;
    cogsTotal: number;
    grossProfit: number;
    grossMarginPct: number;
}

export interface StaffSalesRow {
    staffId: string;
    staffName: string;
    ticketCount: number;
    ticketRevenue: number;
    retailOrdersCount: number;
    retailRevenue: number;
    totalRevenue: number;
}

export interface PaymentChannelRow {
    method: PaymentMethodType;
    label: string;
    ticketRevenue: number;
    retailRevenue: number;
    otherIncome: number;
    totalInflow: number;
    accountingExpenseOutflow: number;
    shiftExpenseOutflow: number;
    totalOutflow: number;
    netCashflow: number;
}

export interface CoachPayrollRow {
    coachId: string;
    coachName: string;
    groupSessions: number;
    groupAmount: number;
    privateSessions: number;
    privateAmount: number;
    totalAmount: number;
}

export interface CoachSessionDetailRow {
    id: string;
    date: string;
    coachId: string;
    coachName: string;
    sessionType: 'GROUP' | 'PRIVATE';
    className: string;
    customerName: string;
    amount: number;
    note: string;
}

export interface DeferredPackageSummary {
    totalActivePackages: number;
    totalRemainingSessions: number;
    estimatedDeferredValue: number;
    byCategory: {
        category: string;
        label: string;
        packageCount: number;
        remainingSessions: number;
        estimatedValue: number;
    }[];
}

export interface PeriodMatrixPoint {
    key: string;      // YYYY-MM or YYYY-MM-DD
    label: string;    // T01/2026 or 15/01
    grossSales: number;
    promoDiscount: number;
    netSales: number;
    otherIncome: number;
    totalIncome: number;
    autoCogs: number;
    coachPayroll: number;
    shiftExpenses: number;
    manualVariableCost: number;
    totalVariableCost: number;
    grossProfit: number;
    fixedCost: number;
    totalExpenses: number;
    ebt: number;
    estimatedTax: number;
    eat: number;
}

export interface TicketSaleDetailRow {
    id: string;
    soldAt: string;
    dateStr: string;
    typeName: string;
    category: string;
    sportType: string;
    customerName: string;
    customerPhone: string;
    cardCode: string;
    paymentMethod: string;
    grossAmount: number;
    discountAmount: number;
    pricePaid: number;
    soldByName: string;
    status: string;
}

export interface RetailSaleDetailRow {
    id: string;
    orderId: string;
    soldAt: string;
    dateStr: string;
    productId: string;
    productName: string;
    unit: string;
    quantity: number;
    unitPrice: number;
    subtotal: number;
    cogsTotal: number;
    paymentMethod: string;
    soldByName: string;
}

export interface ShiftExpenseRow {
    id: string;
    amount: number;
    reason: string;
    createdAt: string;
    dateStr: string;
    createdByName: string;
}

export interface BusinessReportOptions {
    includeCoachPayroll: boolean;
    includeShiftExpenses: boolean;
    includeAutoRetailCogs: boolean;
    taxConfig: PnLTaxConfig;
    canViewExpenses: boolean;
}

export interface BusinessReportRawData {
    bounds: PeriodBounds;
    tickets: any[];
    cancelledTickets: any[];
    retailItems: RetailSaleDetailRow[];
    finTransactions: FinancialTransaction[];
    shiftExpenses: ShiftExpenseRow[];
    coachAttendances: any[];
    coachPrivateCheckins: any[];
    coachesMap: Record<string, string>;
    scanLogsCount: number;
    basketballScansCount: number;
    deferredPackages: DeferredPackageSummary;
    warnings: string[];
}

export interface ComputedBusinessReport {
    bounds: PeriodBounds;
    canViewExpenses: boolean;
    useMonthlyGranularity: boolean;

    // Revenue I - IV
    revDailyPool: number;
    countDailyPool: number;
    revMultiMonthlyPool: number;
    countMultiMonthlyPool: number;
    revLessonPool: number;
    countLessonPool: number;
    revBasketball: number;
    countBasketball: number;
    revRetail: number;
    countRetailQty: number;

    grossTicketSales: number;
    promoDiscountTotal: number;
    netTicketSales: number;
    grossSalesTotal: number;
    netSalesTotal: number;

    cancelledTicketsCount: number;
    cancelledTicketsValue: number;

    totalOtherIncome: number;
    otherIncomeByCat: Record<string, number>;
    totalIncome: number; // Tổng doanh thu & thu nhập thuần

    // Variable Costs V
    autoRetailCogs: number;
    autoCoachTotal: number;
    shiftExpensesTotal: number;
    manualVariableTotal: number;
    variableByCat: Record<string, number>;
    totalVariableCost: number;

    // Gross Profit VI
    grossProfit: number;
    grossMarginPct: number;

    // Fixed Costs VII
    fixedByCat: Record<string, number>;
    totalFixedCost: number;
    totalExpenses: number;

    // Profit & Tax VIII - X
    ebt: number;
    ebtMarginPct: number;
    estimatedTax: number;
    taxConfig: PnLTaxConfig;
    eat: number;
    eatMarginPct: number;

    // Break-even & Operational KPIs
    breakEvenRevenue: number | null;
    breakEvenProgressPct: number | null;
    totalCheckins: number;
    basketballCheckins: number;
    avgRevenuePerCheckin: number;
    avgVariableCostPerCheckin: number;

    // Breakdowns
    serviceBreakdown: ServiceBreakdownRow[];
    productBreakdown: ProductBreakdownRow[];
    staffSales: StaffSalesRow[];
    paymentChannels: PaymentChannelRow[];
    coachPayrolls: CoachPayrollRow[];
    coachSessionDetails: CoachSessionDetailRow[];
    ticketDetails: TicketSaleDetailRow[];
    retailDetails: RetailSaleDetailRow[];
    otherIncomeDetails: FinancialTransaction[];
    expenseTransactions: FinancialTransaction[];
    shiftExpenseDetails: ShiftExpenseRow[];
    deferredPackages: DeferredPackageSummary;
    matrixPoints: PeriodMatrixPoint[];
    warnings: string[];
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Chuyển chuỗi ISO / timestamp về ngày YYYY-MM-DD theo múi giờ Việt Nam (UTC+7). */
export function toVNDateStr(isoOrDate: string | null | undefined): string {
    if (!isoOrDate) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(isoOrDate)) return isoOrDate;
    const d = new Date(isoOrDate);
    if (Number.isNaN(d.getTime())) return isoOrDate.slice(0, 10);
    const vn = new Date(d.getTime() + 7 * 3600 * 1000);
    return `${vn.getUTCFullYear()}-${pad(vn.getUTCMonth() + 1)}-${pad(vn.getUTCDate())}`;
}

export function toVNMonthStr(isoOrDate: string | null | undefined): string {
    const ds = toVNDateStr(isoOrDate);
    return ds ? ds.slice(0, 7) : '';
}

export function getPeriodBounds(
    mode: ReportPeriodMode,
    fromMonth: string,
    toMonth: string,
    customFromDate: string,
    customToDate: string
): PeriodBounds {
    const todayStr = getTodayLocalVN();
    const [y, m] = todayStr.split('-').map(Number);

    if (mode === 'TODAY') {
        return { from: todayStr, to: todayStr, label: `Hôm nay (${todayStr.split('-').reverse().join('/')})` };
    }
    if (mode === 'THIS_MONTH') {
        return {
            from: `${y}-${pad(m)}-01`,
            to: getLastDayOfMonthLocal(y, m),
            label: `Tháng ${pad(m)}/${y}`,
        };
    }
    if (mode === 'LAST_MONTH') {
        const lm = new Date(y, m - 2, 1);
        const ly = lm.getFullYear();
        const lMonth = lm.getMonth() + 1;
        return {
            from: `${ly}-${pad(lMonth)}-01`,
            to: getLastDayOfMonthLocal(ly, lMonth),
            label: `Tháng ${pad(lMonth)}/${ly}`,
        };
    }
    if (mode === 'THIS_QUARTER') {
        const qNum = Math.floor((m - 1) / 3) + 1;
        const qStart = (qNum - 1) * 3 + 1;
        const qEnd = qStart + 2;
        return {
            from: `${y}-${pad(qStart)}-01`,
            to: getLastDayOfMonthLocal(y, qEnd),
            label: `Quý ${qNum}/${y}`,
        };
    }
    if (mode === 'THIS_YEAR') {
        return {
            from: `${y}-01-01`,
            to: `${y}-12-31`,
            label: `Năm ${y}`,
        };
    }
    if (mode === 'MONTH_RANGE') {
        const fm = fromMonth || `${y}-${pad(m)}`;
        const tm = toMonth || `${y}-${pad(m)}`;
        const safeFrom = fm <= tm ? fm : tm;
        const safeTo = fm <= tm ? tm : fm;
        const [ty, tMonth] = safeTo.split('-').map(Number);
        return {
            from: `${safeFrom}-01`,
            to: getLastDayOfMonthLocal(ty, tMonth),
            label: `Từ T${safeFrom.split('-')[1]}/${safeFrom.split('-')[0]} đến T${safeTo.split('-')[1]}/${safeTo.split('-')[0]}`,
        };
    }
    const f = customFromDate || todayStr;
    const t = customToDate || todayStr;
    const safeFrom = f <= t ? f : t;
    const safeTo = f <= t ? t : f;
    return {
        from: safeFrom,
        to: safeTo,
        label: `${safeFrom.split('-').reverse().join('/')} → ${safeTo.split('-').reverse().join('/')}`,
    };
}

/** Tính khoảng ngày của kỳ liền trước tương ứng để so sánh tăng trưởng. */
export function getPreviousPeriodBounds(bounds: PeriodBounds): PeriodBounds {
    const [fy, fm, fd] = bounds.from.split('-').map(Number);
    const [ty, tm, td] = bounds.to.split('-').map(Number);

    const startDate = new Date(Date.UTC(fy, fm - 1, fd));
    const endDate = new Date(Date.UTC(ty, tm - 1, td));

    // Nếu chọn trọn vẹn các tháng (từ ngày 01 đến ngày cuối tháng) -> lùi đúng số tháng
    const lastDayOfToMonth = new Date(Date.UTC(ty, tm, 0)).getUTCDate();
    if (fd === 1 && td === lastDayOfToMonth) {
        const totalMonths = (ty - fy) * 12 + (tm - fm) + 1;
        const prevEnd = new Date(Date.UTC(fy, fm - 1, 0)); // ngày cuối tháng liền trước from
        const prevStart = new Date(Date.UTC(prevEnd.getUTCFullYear(), prevEnd.getUTCMonth() - (totalMonths - 1), 1));
        const pFrom = `${prevStart.getUTCFullYear()}-${pad(prevStart.getUTCMonth() + 1)}-01`;
        const pTo = `${prevEnd.getUTCFullYear()}-${pad(prevEnd.getUTCMonth() + 1)}-${pad(prevEnd.getUTCDate())}`;
        return {
            from: pFrom,
            to: pTo,
            label: totalMonths === 1
                ? `Tháng ${pad(prevStart.getUTCMonth() + 1)}/${prevStart.getUTCFullYear()}`
                : `${pFrom.split('-').reverse().join('/')} → ${pTo.split('-').reverse().join('/')}`,
        };
    }

    const diffDays = Math.round((endDate.getTime() - startDate.getTime()) / 86400000) + 1;
    const prevEnd = new Date(startDate.getTime() - 86400000);
    const prevStart = new Date(prevEnd.getTime() - (diffDays - 1) * 86400000);
    const pFrom = `${prevStart.getUTCFullYear()}-${pad(prevStart.getUTCMonth() + 1)}-${pad(prevStart.getUTCDate())}`;
    const pTo = `${prevEnd.getUTCFullYear()}-${pad(prevEnd.getUTCMonth() + 1)}-${pad(prevEnd.getUTCDate())}`;
    return {
        from: pFrom,
        to: pTo,
        label: `${pFrom.split('-').reverse().join('/')} → ${pTo.split('-').reverse().join('/')}`,
    };
}

function estimateTicketDiscount(pricePaid: number, promo: any): number {
    if (!promo || pricePaid <= 0) return 0;
    const val = Number(promo.value) || 0;
    if (val <= 0) return 0;
    if (promo.type === 'AMOUNT') {
        return val;
    }
    if (promo.type === 'PERCENT' && val < 100) {
        const original = Math.round(pricePaid / (1 - val / 100));
        return Math.max(0, original - pricePaid);
    }
    return 0;
}

/** Tải toàn bộ dữ liệu thô cho 1 kỳ báo cáo (an toàn theo quyền xem chi phí). */
export async function fetchBusinessReportRawData(
    bounds: PeriodBounds,
    canViewExpenses: boolean,
    fetchOpts?: { skipDeferred?: boolean }
): Promise<BusinessReportRawData> {
    const { from, to } = bounds;
    const fromIso = `${from}T00:00:00+07:00`;
    const toIso = `${to}T23:59:59.999+07:00`;
    const warnings: string[] = [];

    const emptyDeferredRes = { data: [] as any[], error: null };

    // 1. Vé bán & vé hủy trong kỳ, dòng bán lẻ POS (truy vấn trực tiếp order_items), danh mục sản phẩm, thu/chi, đếm lượt check-in, gói tồn
    const [
        ticketsRes,
        retailRes,
        productsRes,
        finTxsAll,
        totalScanCountRes,
        basketballScanCountRes,
        deferredRes,
    ] = await Promise.all([
        fetchAllSupabaseRows<any>((fromIdx, toIdx) =>
            supabase
                .from('tickets')
                .select(`
                    id, ticket_type_id, price_paid, sold_at, status, payment_method, card_code,
                    customer_name, customer_phone, sold_by, promotion_id,
                    ticket_types!inner(id, name, category, price, sport_type),
                    promotions(name, type, value),
                    profiles:sold_by(full_name),
                    customers:customer_id(full_name)
                `)
                .gt('price_paid', 0)
                .gte('sold_at', fromIso)
                .lte('sold_at', toIso)
                .order('sold_at', { ascending: false })
                .order('id', { ascending: true })
                .range(fromIdx, toIdx)
        ),
        fetchAllSupabaseRows<any>((fromIdx, toIdx) =>
            supabase
                .from('order_items')
                .select(`
                    id, order_id, product_id, quantity, unit_price, subtotal, created_at,
                    orders!inner(id, created_at, payment_method, created_by, profiles:created_by(full_name))
                `)
                .not('product_id', 'is', null)
                .gte('orders.created_at', fromIso)
                .lte('orders.created_at', toIso)
                .order('created_at', { ascending: false })
                .order('id', { ascending: true })
                .range(fromIdx, toIdx)
        ),
        supabase.from('products').select('*'),
        fetchFinancialTransactions(from, to),
        supabase
            .from('scan_logs')
            .select('id', { count: 'exact', head: true })
            .eq('direction', 'IN')
            .eq('success', true)
            .gte('scanned_at', fromIso)
            .lte('scanned_at', toIso),
        supabase
            .from('scan_logs')
            .select('id, tickets!inner(ticket_types!inner(sport_type))', { count: 'exact', head: true })
            .eq('direction', 'IN')
            .eq('success', true)
            .eq('tickets.ticket_types.sport_type', 'BASKETBALL')
            .gte('scanned_at', fromIso)
            .lte('scanned_at', toIso),
        fetchOpts?.skipDeferred
            ? Promise.resolve(emptyDeferredRes)
            : fetchAllSupabaseRows<any>((fromIdx, toIdx) =>
                supabase
                    .from('tickets')
                    .select(`
                        id, price_paid, remaining_sessions, total_sessions, status, valid_until,
                        ticket_types!inner(category)
                    `)
                    .in('ticket_types.category', ['MONTHLY', 'MULTI', 'LESSON'])
                    .not('status', 'in', '("EXPIRED","CANCELLED")')
                    .gt('price_paid', 0)
                    .order('id', { ascending: true })
                    .range(fromIdx, toIdx)
            ),
    ]);

    if (ticketsRes.error) {
        console.error('Lỗi tải dữ liệu vé:', ticketsRes.error);
        warnings.push(`Lỗi tải dữ liệu vé: ${ticketsRes.error.message || 'Không xác định'}`);
    }
    if (retailRes.error) {
        console.error('Lỗi tải dữ liệu bán lẻ POS:', retailRes.error);
        warnings.push(`Lỗi tải dữ liệu bán lẻ POS: ${retailRes.error.message || 'Không xác định'}`);
    }
    if (productsRes.error) {
        console.error('Lỗi tải danh mục sản phẩm:', productsRes.error);
        warnings.push(`Lỗi tải danh mục sản phẩm: ${productsRes.error.message || 'Không xác định'}`);
    }

    // Map sản phẩm & giá vốn trong bộ nhớ (kể cả khi DB chưa có cột cost_price)
    const productMap: Record<string, any> = {};
    for (const p of (productsRes.data || []) as any[]) {
        productMap[p.id] = p;
    }

    const retailItems: RetailSaleDetailRow[] = [];
    for (const item of (retailRes.data || []) as any[]) {
        if (!item.product_id) continue;
        const ord = Array.isArray(item.orders) ? item.orders[0] : item.orders;
        if (!ord) continue;
        const prod = productMap[item.product_id];
        const qty = Number(item.quantity) || 0;
        const unitCost = canViewExpenses ? (Number(prod?.cost_price) || 0) : 0;
        const soldAt = ord.created_at || item.created_at;
        const ordProfile = Array.isArray(ord.profiles) ? ord.profiles[0] : ord.profiles;

        retailItems.push({
            id: item.id,
            orderId: ord.id || item.order_id,
            soldAt,
            dateStr: toVNDateStr(soldAt),
            productId: item.product_id,
            productName: prod?.name || 'Sản phẩm POS',
            unit: prod?.unit || 'món',
            quantity: qty,
            unitPrice: Number(item.unit_price) || 0,
            subtotal: Number(item.subtotal) || 0,
            cogsTotal: canViewExpenses ? unitCost * qty : 0,
            paymentMethod: ord.payment_method || 'CASH',
            soldByName: ordProfile?.full_name || '—',
        });
    }

    const allTickets = (ticketsRes.data || []) as any[];
    const activeTickets = allTickets.filter(t => t.status !== 'CANCELLED');
    const cancelledTickets = allTickets.filter(t => t.status === 'CANCELLED');

    const finTransactions = canViewExpenses
        ? finTxsAll
        : finTxsAll.filter(tx => tx.type === 'INCOME');

    const scanLogsCount = totalScanCountRes.count || 0;
    const basketballScansCount = basketballScanCountRes.count || 0;

    // Deferred packages summary
    const todayVN = getTodayLocalVN();
    const defCatMap: Record<string, { category: string; label: string; packageCount: number; remainingSessions: number; estimatedValue: number }> = {
        MONTHLY: { category: 'MONTHLY', label: 'Vé bơi tháng', packageCount: 0, remainingSessions: 0, estimatedValue: 0 },
        MULTI: { category: 'MULTI', label: 'Vé nhiều buổi', packageCount: 0, remainingSessions: 0, estimatedValue: 0 },
        LESSON: { category: 'LESSON', label: 'Khóa học bơi / Bóng rổ', packageCount: 0, remainingSessions: 0, estimatedValue: 0 },
    };
    let totalActivePackages = 0;
    let totalRemainingSessions = 0;
    let estimatedDeferredValue = 0;

    for (const pkg of (deferredRes.data || []) as any[]) {
        if (pkg.valid_until && pkg.valid_until < todayVN) continue;
        if (pkg.remaining_sessions !== null && pkg.remaining_sessions <= 0) continue;

        const cat = pkg.ticket_types?.category || 'MULTI';
        const rem = Number(pkg.remaining_sessions) || 0;
        const tot = Number(pkg.total_sessions) || 0;
        const paid = Number(pkg.price_paid) || 0;
        let estVal = 0;
        if (tot > 0 && rem > 0) {
            estVal = Math.round((paid * rem) / tot);
        } else if (pkg.remaining_sessions === null) {
            // Vé tháng không giới hạn buổi: tạm tính 50% nếu chưa hết hạn
            estVal = Math.round(paid * 0.5);
        }

        totalActivePackages += 1;
        totalRemainingSessions += rem;
        estimatedDeferredValue += estVal;

        if (defCatMap[cat]) {
            defCatMap[cat].packageCount += 1;
            defCatMap[cat].remainingSessions += rem;
            defCatMap[cat].estimatedValue += estVal;
        }
    }

    // 2. Dữ liệu chi phí (chỉ truy vấn khi canViewExpenses === true)
    let shiftExpenses: ShiftExpenseRow[] = [];
    let coachAttendances: any[] = [];
    let coachPrivateCheckins: any[] = [];
    const coachesMap: Record<string, string> = {};

    if (canViewExpenses) {
        const [expRes, gAttRes, pCheckRes, coachesRes] = await Promise.all([
            fetchAllSupabaseRows<any>((fromIdx, toIdx) =>
                supabase
                    .from('expenses')
                    .select(`id, amount, reason, created_at, profiles:created_by(full_name)`)
                    .gte('created_at', fromIso)
                    .lte('created_at', toIso)
                    .order('created_at', { ascending: false })
                    .order('id', { ascending: true })
                    .range(fromIdx, toIdx)
            ),
            fetchAllSupabaseRows<any>((fromIdx, toIdx) =>
                supabase
                    .from('coach_attendances')
                    .select(`id, coach_id, class_name, teaching_date, amount, note, coaches(full_name)`)
                    .gte('teaching_date', from)
                    .lte('teaching_date', to)
                    .order('teaching_date', { ascending: false })
                    .order('id', { ascending: true })
                    .range(fromIdx, toIdx)
            ),
            fetchAllSupabaseRows<any>((fromIdx, toIdx) =>
                supabase
                    .from('coach_checkin_summary')
                    .select(`checkin_log_id, coach_id, coach_name, checked_in_at, customer_name, ticket_type_name, per_session_amount`)
                    .gte('checked_in_at', fromIso)
                    .lte('checked_in_at', toIso)
                    .order('checked_in_at', { ascending: false })
                    .order('checkin_log_id', { ascending: true })
                    .range(fromIdx, toIdx)
            ),
            supabase.from('coaches').select('id, full_name'),
        ]);

        shiftExpenses = (expRes.data || []).map((e: any) => ({
            id: e.id,
            amount: Number(e.amount) || 0,
            reason: e.reason || '',
            createdAt: e.created_at,
            dateStr: toVNDateStr(e.created_at),
            createdByName: e.profiles?.full_name || 'Lễ tân',
        }));

        coachAttendances = gAttRes.data || [];
        coachPrivateCheckins = pCheckRes.data || [];
        for (const c of (coachesRes.data || []) as any[]) {
            coachesMap[c.id] = c.full_name;
        }
    }

    return {
        bounds,
        tickets: activeTickets,
        cancelledTickets,
        retailItems,
        finTransactions,
        shiftExpenses,
        coachAttendances,
        coachPrivateCheckins,
        coachesMap,
        scanLogsCount,
        basketballScansCount,
        deferredPackages: {
            totalActivePackages,
            totalRemainingSessions,
            estimatedDeferredValue,
            byCategory: Object.values(defCatMap),
        },
        warnings,
    };
}

/** Tính toán toàn bộ các chỉ tiêu KQKD, Ma trận, Bóc tách và Thuế từ dữ liệu thô. */
export function computeBusinessReport(
    raw: BusinessReportRawData,
    options: BusinessReportOptions
): ComputedBusinessReport {
    const canViewExpenses = options.canViewExpenses;
    const monthsInPeriod = getMonthsInRange(raw.bounds.from.slice(0, 7), raw.bounds.to.slice(0, 7));
    const useMonthlyGranularity = monthsInPeriod.length > 1;

    // 1. Doanh thu vé & dịch vụ + Giảm trừ khuyến mãi
    let revDailyPool = 0;
    let countDailyPool = 0;
    let revMultiMonthlyPool = 0;
    let countMultiMonthlyPool = 0;
    let revLessonPool = 0;
    let countLessonPool = 0;
    let revBasketball = 0;
    let countBasketball = 0;

    let grossTicketSales = 0;
    let promoDiscountTotal = 0;
    let netTicketSales = 0;

    const serviceMap: Record<string, ServiceBreakdownRow> = {};
    const staffMap: Record<string, StaffSalesRow> = {};
    const channelMap: Record<PaymentMethodType, PaymentChannelRow> = {
        CASH: {
            method: 'CASH',
            label: 'Tiền mặt',
            ticketRevenue: 0,
            retailRevenue: 0,
            otherIncome: 0,
            totalInflow: 0,
            accountingExpenseOutflow: 0,
            shiftExpenseOutflow: 0,
            totalOutflow: 0,
            netCashflow: 0,
        },
        TRANSFER: {
            method: 'TRANSFER',
            label: 'CK Cá nhân',
            ticketRevenue: 0,
            retailRevenue: 0,
            otherIncome: 0,
            totalInflow: 0,
            accountingExpenseOutflow: 0,
            shiftExpenseOutflow: 0,
            totalOutflow: 0,
            netCashflow: 0,
        },
        TRANSFER_COMPANY: {
            method: 'TRANSFER_COMPANY',
            label: 'CK Công ty',
            ticketRevenue: 0,
            retailRevenue: 0,
            otherIncome: 0,
            totalInflow: 0,
            accountingExpenseOutflow: 0,
            shiftExpenseOutflow: 0,
            totalOutflow: 0,
            netCashflow: 0,
        },
        CARD: {
            method: 'CARD',
            label: 'Thẻ POS',
            ticketRevenue: 0,
            retailRevenue: 0,
            otherIncome: 0,
            totalInflow: 0,
            accountingExpenseOutflow: 0,
            shiftExpenseOutflow: 0,
            totalOutflow: 0,
            netCashflow: 0,
        },
    };

    const ticketDetails: TicketSaleDetailRow[] = [];

    for (const t of raw.tickets) {
        const pricePaid = Number(t.price_paid) || 0;
        const discount = estimateTicketDiscount(pricePaid, t.promotions);
        const gross = pricePaid + discount;

        grossTicketSales += gross;
        promoDiscountTotal += discount;
        netTicketSales += pricePaid;

        const cat = t.ticket_types?.category || 'DAILY';
        const sport = t.ticket_types?.sport_type || 'SWIMMING';
        const typeName = t.ticket_types?.name || 'Vé dịch vụ';

        if (sport === 'BASKETBALL') {
            revBasketball += pricePaid;
            countBasketball += 1;
        } else if (cat === 'DAILY') {
            revDailyPool += pricePaid;
            countDailyPool += 1;
        } else if (cat === 'MULTI' || cat === 'MONTHLY') {
            revMultiMonthlyPool += pricePaid;
            countMultiMonthlyPool += 1;
        } else if (cat === 'LESSON') {
            revLessonPool += pricePaid;
            countLessonPool += 1;
        }

        const svcKey = `${sport}_${cat}_${t.ticket_type_id}`;
        const groupLabel =
            sport === 'BASKETBALL'
                ? 'Bóng rổ'
                : cat === 'DAILY'
                    ? 'Vé bơi lượt'
                    : cat === 'MONTHLY'
                        ? 'Vé bơi tháng'
                        : cat === 'MULTI'
                            ? 'Vé nhiều buổi'
                            : 'Khóa học bơi';

        if (!serviceMap[svcKey]) {
            serviceMap[svcKey] = {
                key: svcKey,
                name: typeName,
                group: groupLabel,
                quantity: 0,
                grossAmount: 0,
                discountAmount: 0,
                netAmount: 0,
            };
        }
        serviceMap[svcKey].quantity += 1;
        serviceMap[svcKey].grossAmount += gross;
        serviceMap[svcKey].discountAmount += discount;
        serviceMap[svcKey].netAmount += pricePaid;

        const sId = t.sold_by || 'SYSTEM';
        const sName = t.profiles?.full_name || 'Hệ thống / Import';
        if (!staffMap[sId]) {
            staffMap[sId] = {
                staffId: sId,
                staffName: sName,
                ticketCount: 0,
                ticketRevenue: 0,
                retailOrdersCount: 0,
                retailRevenue: 0,
                totalRevenue: 0,
            };
        }
        staffMap[sId].ticketCount += 1;
        staffMap[sId].ticketRevenue += pricePaid;
        staffMap[sId].totalRevenue += pricePaid;

        const pm = (t.payment_method as PaymentMethodType) || 'CASH';
        if (channelMap[pm]) {
            channelMap[pm].ticketRevenue += pricePaid;
        }

        ticketDetails.push({
            id: t.id,
            soldAt: t.sold_at,
            dateStr: toVNDateStr(t.sold_at),
            typeName,
            category: cat,
            sportType: sport,
            customerName: t.customers?.full_name || t.customer_name || 'Khách lẻ',
            customerPhone: t.customer_phone || '',
            cardCode: t.card_code || '',
            paymentMethod: pm,
            grossAmount: gross,
            discountAmount: discount,
            pricePaid,
            soldByName: sName,
            status: t.status,
        });
    }

    const cancelledTicketsCount = raw.cancelledTickets.length;
    const cancelledTicketsValue = raw.cancelledTickets.reduce(
        (s, t) => s + (Number(t.price_paid) || 0),
        0
    );

    // 2. Bán lẻ POS
    let revRetail = 0;
    let countRetailQty = 0;
    let autoRetailCogsRaw = 0;
    const prodMap: Record<string, ProductBreakdownRow> = {};
    const retailOrderSeenByStaff = new Set<string>();

    for (const r of raw.retailItems) {
        revRetail += r.subtotal;
        countRetailQty += r.quantity;
        autoRetailCogsRaw += r.cogsTotal;

        if (!prodMap[r.productId]) {
            prodMap[r.productId] = {
                productId: r.productId,
                productName: r.productName,
                unit: r.unit,
                quantity: 0,
                revenue: 0,
                unitCostPrice: r.quantity > 0 ? Math.round(r.cogsTotal / r.quantity) : 0,
                cogsTotal: 0,
                grossProfit: 0,
                grossMarginPct: 0,
            };
        }
        prodMap[r.productId].quantity += r.quantity;
        prodMap[r.productId].revenue += r.subtotal;
        prodMap[r.productId].cogsTotal += r.cogsTotal;

        const pm = (r.paymentMethod as PaymentMethodType) || 'CASH';
        if (channelMap[pm]) {
            channelMap[pm].retailRevenue += r.subtotal;
        }

        const staffKey = r.soldByName || '—';
        if (!staffMap[staffKey]) {
            staffMap[staffKey] = {
                staffId: staffKey,
                staffName: staffKey,
                ticketCount: 0,
                ticketRevenue: 0,
                retailOrdersCount: 0,
                retailRevenue: 0,
                totalRevenue: 0,
            };
        }
        const orderSeenKey = `${staffKey}_${r.orderId}`;
        if (!retailOrderSeenByStaff.has(orderSeenKey)) {
            retailOrderSeenByStaff.add(orderSeenKey);
            staffMap[staffKey].retailOrdersCount += 1;
        }
        staffMap[staffKey].retailRevenue += r.subtotal;
        staffMap[staffKey].totalRevenue += r.subtotal;
    }

    for (const p of Object.values(prodMap)) {
        p.grossProfit = p.revenue - p.cogsTotal;
        p.grossMarginPct = p.revenue > 0 ? (p.grossProfit / p.revenue) * 100 : 0;
    }

    // Tổng hợp nhân viên (gộp theo tên nếu staffId khác giữa profiles id và tên)
    const staffMerged: Record<string, StaffSalesRow> = {};
    for (const row of Object.values(staffMap)) {
        const key = row.staffName;
        if (!staffMerged[key]) {
            staffMerged[key] = { ...row };
        } else {
            staffMerged[key].ticketCount += row.ticketCount;
            staffMerged[key].ticketRevenue += row.ticketRevenue;
            staffMerged[key].retailOrdersCount += row.retailOrdersCount;
            staffMerged[key].retailRevenue += row.retailRevenue;
            staffMerged[key].totalRevenue += row.totalRevenue;
        }
    }

    const grossSalesTotal = grossTicketSales + revRetail;
    const netSalesTotal = netTicketSales + revRetail;

    // 3. Thu nhập khác
    const otherIncomeDetails = raw.finTransactions.filter(tx => tx.type === 'INCOME');
    const totalOtherIncome = otherIncomeDetails.reduce((s, tx) => s + tx.amount, 0);
    const otherIncomeByCat: Record<string, number> = {};
    for (const tx of otherIncomeDetails) {
        const key = tx.category_name || 'Thu nhập khác';
        otherIncomeByCat[key] = (otherIncomeByCat[key] || 0) + tx.amount;
        const pm = (tx.payment_method as PaymentMethodType) || 'TRANSFER';
        if (channelMap[pm]) {
            channelMap[pm].otherIncome += tx.amount;
        }
    }

    const totalIncome = netSalesTotal + totalOtherIncome;

    // 4. Chi phí (chỉ tính khi canViewExpenses === true)
    const variableByCat: Record<string, number> = {};
    const fixedByCat: Record<string, number> = {};
    let manualVariableTotal = 0;
    let totalFixedCost = 0;
    const expenseTransactions: FinancialTransaction[] = [];

    if (canViewExpenses) {
        for (const tx of raw.finTransactions) {
            if (tx.type !== 'EXPENSE') continue;
            expenseTransactions.push(tx);
            if (tx.cost_type === 'FIXED') {
                const key = tx.category_name || 'Định phí khác';
                fixedByCat[key] = (fixedByCat[key] || 0) + tx.amount;
                totalFixedCost += tx.amount;
            } else {
                const key = tx.category_name || 'Biến phí khác';
                variableByCat[key] = (variableByCat[key] || 0) + tx.amount;
                manualVariableTotal += tx.amount;
            }
            const pm = (tx.payment_method as PaymentMethodType) || 'TRANSFER';
            if (channelMap[pm]) {
                channelMap[pm].accountingExpenseOutflow += tx.amount;
            }
        }
    }

    // Lương HLV (theo ngày + theo tháng)
    const coachMap: Record<string, CoachPayrollRow> = {};
    const coachSessionDetails: CoachSessionDetailRow[] = [];
    const coachByDate: Record<string, number> = {};
    const coachByMonth: Record<string, number> = {};
    let rawCoachTotal = 0;

    if (canViewExpenses) {
        for (const g of raw.coachAttendances) {
            const amt = Number(g.amount) || 0;
            const cId = g.coach_id;
            const cName = g.coaches?.full_name || raw.coachesMap[cId] || 'HLV';
            const dStr = toVNDateStr(g.teaching_date);
            const mStr = dStr.slice(0, 7);

            rawCoachTotal += amt;
            coachByDate[dStr] = (coachByDate[dStr] || 0) + amt;
            coachByMonth[mStr] = (coachByMonth[mStr] || 0) + amt;

            if (!coachMap[cId]) {
                coachMap[cId] = {
                    coachId: cId,
                    coachName: cName,
                    groupSessions: 0,
                    groupAmount: 0,
                    privateSessions: 0,
                    privateAmount: 0,
                    totalAmount: 0,
                };
            }
            coachMap[cId].groupSessions += 1;
            coachMap[cId].groupAmount += amt;
            coachMap[cId].totalAmount += amt;

            coachSessionDetails.push({
                id: g.id,
                date: dStr,
                coachId: cId,
                coachName: cName,
                sessionType: 'GROUP',
                className: g.class_name || 'Lớp nhóm',
                customerName: '—',
                amount: amt,
                note: g.note || '',
            });
        }

        for (const p of raw.coachPrivateCheckins) {
            const amt = Number(p.per_session_amount) || 0;
            const cId = p.coach_id;
            const cName = p.coach_name || raw.coachesMap[cId] || 'HLV';
            const dStr = toVNDateStr(p.checked_in_at);
            const mStr = dStr.slice(0, 7);

            rawCoachTotal += amt;
            coachByDate[dStr] = (coachByDate[dStr] || 0) + amt;
            coachByMonth[mStr] = (coachByMonth[mStr] || 0) + amt;

            if (!coachMap[cId]) {
                coachMap[cId] = {
                    coachId: cId,
                    coachName: cName,
                    groupSessions: 0,
                    groupAmount: 0,
                    privateSessions: 0,
                    privateAmount: 0,
                    totalAmount: 0,
                };
            }
            coachMap[cId].privateSessions += 1;
            coachMap[cId].privateAmount += amt;
            coachMap[cId].totalAmount += amt;

            coachSessionDetails.push({
                id: p.checkin_log_id,
                date: dStr,
                coachId: cId,
                coachName: cName,
                sessionType: 'PRIVATE',
                className: p.ticket_type_name || 'Lớp kèm',
                customerName: p.customer_name || 'Học viên',
                amount: amt,
                note: 'Check-in tự động',
            });
        }
    }

    const rawShiftExpTotal = canViewExpenses
        ? raw.shiftExpenses.reduce((s, e) => s + e.amount, 0)
        : 0;

    if (canViewExpenses && options.includeShiftExpenses) {
        channelMap.CASH.shiftExpenseOutflow += rawShiftExpTotal;
    }

    const autoRetailCogs = canViewExpenses && options.includeAutoRetailCogs ? autoRetailCogsRaw : 0;
    const autoCoachTotal = canViewExpenses && options.includeCoachPayroll ? rawCoachTotal : 0;
    const shiftExpensesTotal = canViewExpenses && options.includeShiftExpenses ? rawShiftExpTotal : 0;

    const totalVariableCost = canViewExpenses
        ? autoRetailCogs + autoCoachTotal + shiftExpensesTotal + manualVariableTotal
        : 0;

    const grossProfit = canViewExpenses ? totalIncome - totalVariableCost : 0;
    const grossMarginPct = canViewExpenses && totalIncome > 0 ? (grossProfit / totalIncome) * 100 : 0;
    const totalExpenses = canViewExpenses ? totalVariableCost + totalFixedCost : 0;

    const ebt = canViewExpenses ? totalIncome - totalExpenses : 0;
    const ebtMarginPct = canViewExpenses && totalIncome > 0 ? (ebt / totalIncome) * 100 : 0;

    // Thuế ước tính
    const taxRate = canViewExpenses ? Math.min(100, Math.max(0, Number(options.taxConfig.ratePct) || 0)) : 0;
    let estimatedTax = 0;
    if (canViewExpenses && taxRate > 0) {
        if (options.taxConfig.basis === 'REVENUE') {
            estimatedTax = Math.round((Math.max(0, totalIncome) * taxRate) / 100);
        } else {
            estimatedTax = Math.round((Math.max(0, ebt) * taxRate) / 100);
        }
    }

    const eat = canViewExpenses ? ebt - estimatedTax : 0;
    const eatMarginPct = canViewExpenses && totalIncome > 0 ? (eat / totalIncome) * 100 : 0;

    // Điểm hòa vốn
    const breakEvenRevenue =
        canViewExpenses && grossMarginPct > 0
            ? Math.round(totalFixedCost / (grossMarginPct / 100))
            : null;
    const breakEvenProgressPct =
        breakEvenRevenue !== null && breakEvenRevenue > 0
            ? (totalIncome / breakEvenRevenue) * 100
            : null;

    // Hoàn thiện dòng tiền từng kênh
    for (const ch of Object.values(channelMap)) {
        ch.totalInflow = ch.ticketRevenue + ch.retailRevenue + ch.otherIncome;
        ch.totalOutflow = ch.accountingExpenseOutflow + ch.shiftExpenseOutflow;
        ch.netCashflow = ch.totalInflow - ch.totalOutflow;
    }

    // 5. Xây dựng Ma trận theo kỳ (Tháng hoặc Ngày)
    const bucketKeys: { key: string; label: string }[] = [];
    if (useMonthlyGranularity) {
        for (const mStr of monthsInPeriod) {
            const [yy, mm] = mStr.split('-');
            bucketKeys.push({ key: mStr, label: `T${mm}/${yy}` });
        }
    } else {
        const [fy, fm, fd] = raw.bounds.from.split('-').map(Number);
        const [ty, tm, td] = raw.bounds.to.split('-').map(Number);
        const start = new Date(Date.UTC(fy, fm - 1, fd));
        const end = new Date(Date.UTC(ty, tm - 1, td));
        for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
            const ds = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
            bucketKeys.push({
                key: ds,
                label: `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}`,
            });
        }
    }

    const bucketMap: Record<string, PeriodMatrixPoint> = {};
    for (const b of bucketKeys) {
        bucketMap[b.key] = {
            key: b.key,
            label: b.label,
            grossSales: 0,
            promoDiscount: 0,
            netSales: 0,
            otherIncome: 0,
            totalIncome: 0,
            autoCogs: 0,
            coachPayroll: 0,
            shiftExpenses: 0,
            manualVariableCost: 0,
            totalVariableCost: 0,
            grossProfit: 0,
            fixedCost: 0,
            totalExpenses: 0,
            ebt: 0,
            estimatedTax: 0,
            eat: 0,
        };
    }

    for (const t of ticketDetails) {
        const k = useMonthlyGranularity ? t.dateStr.slice(0, 7) : t.dateStr;
        const pt = bucketMap[k];
        if (!pt) continue;
        pt.grossSales += t.grossAmount;
        pt.promoDiscount += t.discountAmount;
        pt.netSales += t.pricePaid;
    }

    for (const r of raw.retailItems) {
        const k = useMonthlyGranularity ? r.dateStr.slice(0, 7) : r.dateStr;
        const pt = bucketMap[k];
        if (!pt) continue;
        pt.grossSales += r.subtotal;
        pt.netSales += r.subtotal;
        if (canViewExpenses && options.includeAutoRetailCogs) {
            pt.autoCogs += r.cogsTotal;
        }
    }

    for (const tx of raw.finTransactions) {
        const k = useMonthlyGranularity ? tx.accounting_month : tx.transaction_date;
        const pt = bucketMap[k];
        if (!pt) continue;
        if (tx.type === 'INCOME') {
            pt.otherIncome += tx.amount;
        } else if (canViewExpenses) {
            if (tx.cost_type === 'FIXED') {
                pt.fixedCost += tx.amount;
            } else {
                pt.manualVariableCost += tx.amount;
            }
        }
    }

    if (canViewExpenses && options.includeShiftExpenses) {
        for (const se of raw.shiftExpenses) {
            const k = useMonthlyGranularity ? se.dateStr.slice(0, 7) : se.dateStr;
            const pt = bucketMap[k];
            if (!pt) continue;
            pt.shiftExpenses += se.amount;
        }
    }

    if (canViewExpenses && options.includeCoachPayroll) {
        const sourceMap = useMonthlyGranularity ? coachByMonth : coachByDate;
        for (const [k, amt] of Object.entries(sourceMap)) {
            const pt = bucketMap[k];
            if (!pt) continue;
            pt.coachPayroll += amt;
        }
    }

    const matrixPoints = bucketKeys.map(b => {
        const pt = bucketMap[b.key];
        pt.totalIncome = pt.netSales + pt.otherIncome;
        if (canViewExpenses) {
            pt.totalVariableCost = pt.autoCogs + pt.coachPayroll + pt.shiftExpenses + pt.manualVariableCost;
            pt.grossProfit = pt.totalIncome - pt.totalVariableCost;
            pt.totalExpenses = pt.totalVariableCost + pt.fixedCost;
            pt.ebt = pt.totalIncome - pt.totalExpenses;
            if (taxRate > 0) {
                pt.estimatedTax =
                    options.taxConfig.basis === 'REVENUE'
                        ? Math.round((Math.max(0, pt.totalIncome) * taxRate) / 100)
                        : Math.round((Math.max(0, pt.ebt) * taxRate) / 100);
            }
            pt.eat = pt.ebt - pt.estimatedTax;
        }
        return pt;
    });

    const totalCheckins = raw.scanLogsCount;
    const avgRevenuePerCheckin = totalCheckins > 0 ? Math.round(totalIncome / totalCheckins) : 0;
    const avgVariableCostPerCheckin =
        canViewExpenses && totalCheckins > 0 ? Math.round(totalVariableCost / totalCheckins) : 0;

    return {
        bounds: raw.bounds,
        canViewExpenses,
        useMonthlyGranularity,

        revDailyPool,
        countDailyPool,
        revMultiMonthlyPool,
        countMultiMonthlyPool,
        revLessonPool,
        countLessonPool,
        revBasketball,
        countBasketball,
        revRetail,
        countRetailQty,

        grossTicketSales,
        promoDiscountTotal,
        netTicketSales,
        grossSalesTotal,
        netSalesTotal,

        cancelledTicketsCount,
        cancelledTicketsValue,

        totalOtherIncome,
        otherIncomeByCat,
        totalIncome,

        autoRetailCogs,
        autoCoachTotal,
        shiftExpensesTotal,
        manualVariableTotal,
        variableByCat,
        totalVariableCost,

        grossProfit,
        grossMarginPct,

        fixedByCat,
        totalFixedCost,
        totalExpenses,

        ebt,
        ebtMarginPct,
        estimatedTax,
        taxConfig: options.taxConfig,
        eat,
        eatMarginPct,

        breakEvenRevenue,
        breakEvenProgressPct,
        totalCheckins,
        basketballCheckins: raw.basketballScansCount,
        avgRevenuePerCheckin,
        avgVariableCostPerCheckin,

        serviceBreakdown: Object.values(serviceMap).sort((a, b) => b.netAmount - a.netAmount),
        productBreakdown: Object.values(prodMap).sort((a, b) => b.revenue - a.revenue),
        staffSales: Object.values(staffMerged).sort((a, b) => b.totalRevenue - a.totalRevenue),
        paymentChannels: Object.values(channelMap),
        coachPayrolls: Object.values(coachMap).sort((a, b) => b.totalAmount - a.totalAmount),
        coachSessionDetails: coachSessionDetails.sort((a, b) => b.date.localeCompare(a.date)),
        ticketDetails,
        retailDetails: raw.retailItems,
        otherIncomeDetails,
        expenseTransactions,
        shiftExpenseDetails: raw.shiftExpenses,
        deferredPackages: raw.deferredPackages,
        matrixPoints,
        warnings: raw.warnings,
    };
}
