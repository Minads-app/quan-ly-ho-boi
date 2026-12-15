import { supabase } from '../lib/supabase';
import { fetchAllSupabaseRows } from './financialService';
import { getLastDayOfMonthLocal, getTodayLocalVN } from './helpers';

export type InventoryReportPreset =
    | 'TODAY'
    | 'THIS_MONTH'
    | 'LAST_MONTH'
    | 'THIS_QUARTER'
    | 'THIS_YEAR'
    | 'CUSTOM';

export type InventoryLogType = 'IMPORT' | 'EXPORT_ADJUST' | 'SALE';

export interface InventoryMovementRow {
    productId: string;
    parentId: string | null;
    parentName: string | null;
    name: string;
    sku: string | null;
    unit: string;
    isActive: boolean;
    unitPrice: number;
    unitCost: number;
    openingQty: number;
    importPurchaseQty: number;
    importAuditQty: number;
    totalInQty: number;
    exportSaleQty: number;
    exportAdjustQty: number;
    totalOutQty: number;
    closingQty: number;
    currentStock: number;
    openingCostValue: number;
    totalInCostValue: number;
    totalOutCostValue: number;
    closingCostValue: number;
    closingRetailValue: number;
    saleRetailEstimate: number;
}

export interface InventoryMovementLogItem {
    id: string;
    productId: string;
    productName: string;
    sku: string | null;
    unit: string;
    type: InventoryLogType;
    quantity: number;
    note: string | null;
    createdByName: string;
    createdAt: string;
}

export interface InventoryReportSummary {
    skuCount: number;
    activeSkuCount: number;
    lowStockSkuCount: number;
    outOfStockSkuCount: number;
    movedSkuCount: number;
    totalOpeningQty: number;
    totalImportPurchaseQty: number;
    totalImportAuditQty: number;
    totalInQty: number;
    totalExportSaleQty: number;
    totalExportAdjustQty: number;
    totalOutQty: number;
    totalClosingQty: number;
    totalOpeningCostValue: number;
    totalInCostValue: number;
    totalOutCostValue: number;
    totalClosingCostValue: number;
    totalClosingRetailValue: number;
}

export interface InventoryMovementReportData {
    fromDate: string;
    toDate: string;
    periodLabel: string;
    generatedAt: string;
    rows: InventoryMovementRow[];
    inPeriodLogs: InventoryMovementLogItem[];
    summary: InventoryReportSummary;
    warnings: string[];
}

interface RawProductRow {
    id: string;
    name: string;
    price: number | null;
    cost_price: number | null;
    stock_quantity: number | null;
    is_active: boolean | null;
    sku: string | null;
    unit: string | null;
    parent_id: string | null;
}

interface RawInventoryLogRow {
    id: string;
    product_id: string;
    type: InventoryLogType;
    quantity: number;
    note: string | null;
    created_by: string | null;
    created_at: string;
}

interface RawProfileRow {
    id: string;
    full_name: string | null;
}

interface ProductAggregate {
    netInPeriod: number;
    netAfterPeriod: number;
    importPurchaseQty: number;
    importAuditQty: number;
    exportSaleQty: number;
    exportAdjustQty: number;
}

function createEmptyAggregate(): ProductAggregate {
    return {
        netInPeriod: 0,
        netAfterPeriod: 0,
        importPurchaseQty: 0,
        importAuditQty: 0,
        exportSaleQty: 0,
        exportAdjustQty: 0,
    };
}

/**
 * Quy đổi preset hoặc khoảng ngày tùy chỉnh sang mốc ngày chuẩn YYYY-MM-DD (giờ Việt Nam).
 */
export function resolveInventoryPeriod(
    preset: InventoryReportPreset,
    customFrom: string,
    customTo: string
): { fromDate: string; toDate: string; periodLabel: string } {
    const today = getTodayLocalVN();
    const [yearStr, monthStr] = today.split('-');
    const year = Number(yearStr);
    const month = Number(monthStr);

    switch (preset) {
        case 'TODAY':
            return { fromDate: today, toDate: today, periodLabel: 'Hôm nay' };
        case 'THIS_MONTH':
            return {
                fromDate: `${yearStr}-${monthStr}-01`,
                toDate: getLastDayOfMonthLocal(year, month),
                periodLabel: `Tháng ${month}/${year}`,
            };
        case 'LAST_MONTH': {
            const prevMonth = month === 1 ? 12 : month - 1;
            const prevYear = month === 1 ? year - 1 : year;
            const prevMonthPadded = String(prevMonth).padStart(2, '0');
            return {
                fromDate: `${prevYear}-${prevMonthPadded}-01`,
                toDate: getLastDayOfMonthLocal(prevYear, prevMonth),
                periodLabel: `Tháng ${prevMonth}/${prevYear}`,
            };
        }
        case 'THIS_QUARTER': {
            const quarter = Math.floor((month - 1) / 3) + 1;
            const qStartMonth = (quarter - 1) * 3 + 1;
            const qEndMonth = qStartMonth + 2;
            return {
                fromDate: `${year}-${String(qStartMonth).padStart(2, '0')}-01`,
                toDate: getLastDayOfMonthLocal(year, qEndMonth),
                periodLabel: `Quý ${quarter}/${year}`,
            };
        }
        case 'THIS_YEAR':
            return {
                fromDate: `${year}-01-01`,
                toDate: `${year}-12-31`,
                periodLabel: `Năm ${year}`,
            };
        case 'CUSTOM':
        default: {
            const validFrom = customFrom || today;
            const validTo = customTo || validFrom;
            return {
                fromDate: validFrom <= validTo ? validFrom : validTo,
                toDate: validFrom <= validTo ? validTo : validFrom,
                periodLabel: 'Tùy chọn',
            };
        }
    }
}

/**
 * Truy vấn và tính toán Báo cáo Xuất - Nhập - Tồn kho chính xác theo thời gian thực.
 * Bảo đảm cân đối kế toán kho: Tồn đầu kỳ + Tổng nhập - Tổng xuất = Tồn cuối kỳ.
 */
export async function fetchInventoryMovementReport(
    fromDate: string,
    toDate: string,
    periodLabel: string
): Promise<InventoryMovementReportData> {
    const fromIso = `${fromDate}T00:00:00+07:00`;
    const toIso = `${toDate}T23:59:59.999+07:00`;
    const toMs = new Date(toIso).getTime();

    const [productsRes, logsRes, profilesRes] = await Promise.all([
        fetchAllSupabaseRows<RawProductRow>((fromIdx, toIdx) =>
            supabase
                .from('products')
                .select('id, name, price, cost_price, stock_quantity, is_active, sku, unit, parent_id')
                .order('name', { ascending: true })
                .range(fromIdx, toIdx)
        ),
        fetchAllSupabaseRows<RawInventoryLogRow>((fromIdx, toIdx) =>
            supabase
                .from('inventory_logs')
                .select('id, product_id, type, quantity, note, created_by, created_at')
                .gte('created_at', fromIso)
                .order('created_at', { ascending: true })
                .range(fromIdx, toIdx)
        ),
        fetchAllSupabaseRows<RawProfileRow>((fromIdx, toIdx) =>
            supabase
                .from('profiles')
                .select('id, full_name')
                .range(fromIdx, toIdx)
        ),
    ]);

    const warnings: string[] = [];
    if (productsRes.error) {
        warnings.push(`Không thể tải đầy đủ danh mục sản phẩm: ${productsRes.error.message || 'Lỗi truy vấn'}`);
    }
    if (logsRes.error) {
        warnings.push(`Không thể tải đầy đủ lịch sử kho (thử giới hạn khoảng ngày ngắn hơn hoặc chạy migration 061): ${logsRes.error.message || 'Lỗi truy vấn'}`);
    }
    if (profilesRes.error) {
        warnings.push(`Không thể tải tên nhân viên lập phiếu: ${profilesRes.error.message || 'Lỗi truy vấn'}`);
    }

    const products = productsRes.data;
    const logs = logsRes.data;
    const profiles = profilesRes.data;

    const productMap = new Map<string, RawProductRow>();
    const parentIdsWithChildren = new Set<string>();
    for (const p of products) {
        productMap.set(p.id, p);
        if (p.parent_id) {
            parentIdsWithChildren.add(p.parent_id);
        }
    }

    const profileMap = new Map<string, string>();
    for (const prof of profiles) {
        if (prof.full_name) {
            profileMap.set(prof.id, prof.full_name);
        }
    }

    const aggMap = new Map<string, ProductAggregate>();
    const inPeriodLogs: InventoryMovementLogItem[] = [];

    for (const log of logs) {
        const qty = Number(log.quantity || 0);
        let agg = aggMap.get(log.product_id);
        if (!agg) {
            agg = createEmptyAggregate();
            aggMap.set(log.product_id, agg);
        }

        const logMs = new Date(log.created_at).getTime();
        if (logMs <= toMs) {
            agg.netInPeriod += qty;

            if (qty > 0) {
                const isAuditSurplus = (log.note || '').startsWith('Nhập kiểm kê');
                if (log.type === 'IMPORT' && !isAuditSurplus) {
                    agg.importPurchaseQty += qty;
                } else {
                    agg.importAuditQty += qty;
                }
            } else if (qty < 0) {
                const absQty = Math.abs(qty);
                if (log.type === 'SALE') {
                    agg.exportSaleQty += absQty;
                } else {
                    agg.exportAdjustQty += absQty;
                }
            }

            const prod = productMap.get(log.product_id);
            inPeriodLogs.push({
                id: log.id,
                productId: log.product_id,
                productName: prod?.name || 'Sản phẩm đã xóa',
                sku: prod?.sku || null,
                unit: prod?.unit || 'cái',
                type: log.type,
                quantity: qty,
                note: log.note,
                createdByName: (log.created_by && profileMap.get(log.created_by)) || 'Hệ thống',
                createdAt: log.created_at,
            });
        } else {
            agg.netAfterPeriod += qty;
        }
    }

    const rows: InventoryMovementRow[] = [];
    for (const p of products) {
        const isParentContainer = parentIdsWithChildren.has(p.id);
        const agg = aggMap.get(p.id);
        const currentStock = Number(p.stock_quantity || 0);

        // Bỏ qua dòng cha chỉ dùng làm nhóm chứa biến thể nếu chính nó không có tồn và không có log phát sinh
        if (isParentContainer && currentStock === 0 && !agg) {
            continue;
        }

        const netAfterPeriod = agg ? agg.netAfterPeriod : 0;
        const netInPeriod = agg ? agg.netInPeriod : 0;
        const importPurchaseQty = agg ? agg.importPurchaseQty : 0;
        const importAuditQty = agg ? agg.importAuditQty : 0;
        const exportSaleQty = agg ? agg.exportSaleQty : 0;
        const exportAdjustQty = agg ? agg.exportAdjustQty : 0;

        const totalInQty = importPurchaseQty + importAuditQty;
        const totalOutQty = exportSaleQty + exportAdjustQty;
        const closingQty = currentStock - netAfterPeriod;
        const openingQty = closingQty - netInPeriod;

        const unitPrice = Number(p.price || 0);
        const unitCost = Number(p.cost_price || 0);
        const parentObj = p.parent_id ? productMap.get(p.parent_id) : undefined;

        rows.push({
            productId: p.id,
            parentId: p.parent_id,
            parentName: parentObj ? parentObj.name : null,
            name: p.name,
            sku: p.sku,
            unit: p.unit || 'cái',
            isActive: p.is_active !== false,
            unitPrice,
            unitCost,
            openingQty,
            importPurchaseQty,
            importAuditQty,
            totalInQty,
            exportSaleQty,
            exportAdjustQty,
            totalOutQty,
            closingQty,
            currentStock,
            openingCostValue: openingQty * unitCost,
            totalInCostValue: totalInQty * unitCost,
            totalOutCostValue: totalOutQty * unitCost,
            closingCostValue: closingQty * unitCost,
            closingRetailValue: closingQty * unitPrice,
            saleRetailEstimate: exportSaleQty * unitPrice,
        });
    }

    rows.sort((a, b) => a.name.localeCompare(b.name, 'vi'));
    inPeriodLogs.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    const summary: InventoryReportSummary = {
        skuCount: rows.length,
        activeSkuCount: 0,
        lowStockSkuCount: 0,
        outOfStockSkuCount: 0,
        movedSkuCount: 0,
        totalOpeningQty: 0,
        totalImportPurchaseQty: 0,
        totalImportAuditQty: 0,
        totalInQty: 0,
        totalExportSaleQty: 0,
        totalExportAdjustQty: 0,
        totalOutQty: 0,
        totalClosingQty: 0,
        totalOpeningCostValue: 0,
        totalInCostValue: 0,
        totalOutCostValue: 0,
        totalClosingCostValue: 0,
        totalClosingRetailValue: 0,
    };

    for (const r of rows) {
        if (r.isActive) summary.activeSkuCount += 1;
        if (r.closingQty <= 0) summary.outOfStockSkuCount += 1;
        if (r.closingQty <= 5) summary.lowStockSkuCount += 1;
        if (r.totalInQty > 0 || r.totalOutQty > 0) summary.movedSkuCount += 1;

        summary.totalOpeningQty += r.openingQty;
        summary.totalImportPurchaseQty += r.importPurchaseQty;
        summary.totalImportAuditQty += r.importAuditQty;
        summary.totalInQty += r.totalInQty;
        summary.totalExportSaleQty += r.exportSaleQty;
        summary.totalExportAdjustQty += r.exportAdjustQty;
        summary.totalOutQty += r.totalOutQty;
        summary.totalClosingQty += r.closingQty;
        summary.totalOpeningCostValue += r.openingCostValue;
        summary.totalInCostValue += r.totalInCostValue;
        summary.totalOutCostValue += r.totalOutCostValue;
        summary.totalClosingCostValue += r.closingCostValue;
        summary.totalClosingRetailValue += r.closingRetailValue;
    }

    return {
        fromDate,
        toDate,
        periodLabel,
        generatedAt: new Date().toLocaleString('vi-VN'),
        rows,
        inPeriodLogs,
        summary,
        warnings,
    };
}
