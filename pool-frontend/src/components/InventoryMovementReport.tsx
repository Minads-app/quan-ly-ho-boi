import React, { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import type { BusinessInfo } from '../types';
import {
    canExportReports,
    canViewExpensesReport,
    fetchBusinessSettings,
    getTodayLocalVN,
} from '../utils/helpers';
import {
    fetchInventoryMovementReport,
    resolveInventoryPeriod,
    type InventoryLogType,
    type InventoryMovementReportData,
    type InventoryMovementRow,
    type InventoryReportPreset,
} from '../utils/inventoryReportService';
import { exportInventoryMovementExcel } from '../utils/inventoryReportExcel';
import { Card, SegmentedTabs, StatCard } from './ui';

type ViewTab = 'SUMMARY' | 'LOGS';
type StockStatusFilter = 'ALL' | 'MOVED' | 'LOW_STOCK' | 'IN_STOCK';
type LogTypeFilter = 'ALL' | 'IMPORT' | 'SALE' | 'EXPORT_ADJUST';

interface InventoryMovementReportProps {
    embedded?: boolean;
    bizInfo?: BusinessInfo;
}

const fmtQty = (n: number) => new Intl.NumberFormat('vi-VN').format(Math.round(n));
const fmtVnd = (n: number) => `${new Intl.NumberFormat('vi-VN').format(Math.round(n))}đ`;

function escapeHtml(text: string): string {
    return text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function getLogBadge(type: InventoryLogType, qty: number): { label: string; className: string } {
    if (type === 'IMPORT') {
        return { label: '📥 Nhập kho', className: 'badge badge-success' };
    }
    if (type === 'SALE') {
        return { label: '🛒 Bán POS', className: 'badge badge-info' };
    }
    if (qty >= 0) {
        return { label: '📝 Kiểm kê (+)', className: 'badge badge-success' };
    }
    return { label: '📤 Xuất / KK (-)', className: 'badge badge-warning' };
}

const PRESET_OPTIONS: { key: InventoryReportPreset; label: string }[] = [
    { key: 'TODAY', label: 'Hôm nay' },
    { key: 'THIS_MONTH', label: 'Tháng này' },
    { key: 'LAST_MONTH', label: 'Tháng trước' },
    { key: 'THIS_QUARTER', label: 'Quý này' },
    { key: 'THIS_YEAR', label: 'Năm nay' },
    { key: 'CUSTOM', label: 'Tùy chọn' },
];

const thStyle: React.CSSProperties = {
    textAlign: 'left',
    padding: '10px 10px',
    fontSize: '12px',
    fontWeight: 600,
    color: 'var(--text-secondary)',
    borderBottom: '2px solid var(--border-color)',
    whiteSpace: 'nowrap',
    background: 'var(--bg-subtle)',
};

const thRightStyle: React.CSSProperties = {
    ...thStyle,
    textAlign: 'right',
};

const tdStyle: React.CSSProperties = {
    padding: '9px 10px',
    fontSize: '13px',
    borderBottom: '1px solid var(--border-color)',
    verticalAlign: 'middle',
};

const tdRightStyle: React.CSSProperties = {
    ...tdStyle,
    textAlign: 'right',
    fontVariantNumeric: 'tabular-nums',
};

export default function InventoryMovementReport({
    embedded = false,
    bizInfo: propBizInfo,
}: InventoryMovementReportProps) {
    const { profile } = useAuth();
    const showCost = canViewExpensesReport(profile);
    const canExport = canExportReports(profile);

    const todayVN = getTodayLocalVN();
    const monthStartVN = `${todayVN.slice(0, 7)}-01`;

    const [preset, setPreset] = useState<InventoryReportPreset>('THIS_MONTH');
    const [customFrom, setCustomFrom] = useState<string>(monthStartVN);
    const [customTo, setCustomTo] = useState<string>(todayVN);
    const [draftFrom, setDraftFrom] = useState<string>(monthStartVN);
    const [draftTo, setDraftTo] = useState<string>(todayVN);
    const [dateValidationMsg, setDateValidationMsg] = useState<string | null>(null);

    const [localBizInfo, setLocalBizInfo] = useState<BusinessInfo>(propBizInfo || {});
    const [reportData, setReportData] = useState<InventoryMovementReportData | null>(null);
    const [loading, setLoading] = useState<boolean>(true);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);
    const [refreshNonce, setRefreshNonce] = useState<number>(0);

    const [viewTab, setViewTab] = useState<ViewTab>('SUMMARY');
    const [searchTerm, setSearchTerm] = useState<string>('');
    const [stockFilter, setStockFilter] = useState<StockStatusFilter>('ALL');

    const [logSearchTerm, setLogSearchTerm] = useState<string>('');
    const [logTypeFilter, setLogTypeFilter] = useState<LogTypeFilter>('ALL');

    const [selectedProductRow, setSelectedProductRow] = useState<InventoryMovementRow | null>(null);

    const effectiveBizInfo = propBizInfo && Object.keys(propBizInfo).length > 0 ? propBizInfo : localBizInfo;
    const bizName = effectiveBizInfo.business_name || 'Hệ Thống Vé Bơi';

    const resolvedBounds = useMemo(
        () => resolveInventoryPeriod(preset, customFrom, customTo),
        [preset, customFrom, customTo]
    );

    useEffect(() => {
        if (propBizInfo && Object.keys(propBizInfo).length > 0) return;
        let active = true;
        fetchBusinessSettings()
            .then((info) => {
                if (active) setLocalBizInfo(info);
            })
            .catch(() => {
                // Giữ mặc định nếu chưa cấu hình system_settings
            });
        return () => {
            active = false;
        };
    }, [propBizInfo]);

    useEffect(() => {
        let active = true;
        async function loadReport() {
            setLoading(true);
            setErrorMsg(null);
            try {
                const res = await fetchInventoryMovementReport(
                    resolvedBounds.fromDate,
                    resolvedBounds.toDate,
                    resolvedBounds.periodLabel
                );
                if (active) {
                    setReportData(res);
                }
            } catch (err) {
                if (active) {
                    const msg = err instanceof Error ? err.message : 'Lỗi không xác định khi tải báo cáo kho.';
                    setErrorMsg(msg);
                }
            } finally {
                if (active) {
                    setLoading(false);
                }
            }
        }
        loadReport();
        return () => {
            active = false;
        };
    }, [resolvedBounds.fromDate, resolvedBounds.toDate, resolvedBounds.periodLabel, refreshNonce]);

    function handleSelectPreset(nextPreset: InventoryReportPreset) {
        setDateValidationMsg(null);
        if (nextPreset === 'CUSTOM') {
            setDraftFrom(customFrom);
            setDraftTo(customTo);
        }
        setPreset(nextPreset);
    }

    function applyCustomRange() {
        if (!draftFrom || !draftTo) {
            setDateValidationMsg('Vui lòng chọn đầy đủ Từ ngày và Đến ngày trước khi áp dụng.');
            return;
        }
        if (draftFrom > draftTo) {
            setDateValidationMsg('Từ ngày không được lớn hơn Đến ngày.');
            return;
        }
        setDateValidationMsg(null);
        setCustomFrom(draftFrom);
        setCustomTo(draftTo);
    }

    function handleDateKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
        if (e.key === 'Enter') {
            e.preventDefault();
            applyCustomRange();
        }
    }

    const filteredRows = useMemo(() => {
        const rows = reportData?.rows ?? [];
        const term = searchTerm.trim().toLowerCase();
        return rows.filter((r) => {
            if (term) {
                const matchName = r.name.toLowerCase().includes(term);
                const matchSku = (r.sku || '').toLowerCase().includes(term);
                if (!matchName && !matchSku) return false;
            }
            if (stockFilter === 'MOVED' && r.totalInQty === 0 && r.totalOutQty === 0) return false;
            if (stockFilter === 'LOW_STOCK' && r.closingQty > 5) return false;
            if (stockFilter === 'IN_STOCK' && r.closingQty <= 0) return false;
            return true;
        });
    }, [reportData, searchTerm, stockFilter]);

    const filteredTotals = useMemo(() => {
        return filteredRows.reduce(
            (acc, r) => {
                acc.openingQty += r.openingQty;
                acc.importPurchaseQty += r.importPurchaseQty;
                acc.importAuditQty += r.importAuditQty;
                acc.totalInQty += r.totalInQty;
                acc.exportSaleQty += r.exportSaleQty;
                acc.exportAdjustQty += r.exportAdjustQty;
                acc.totalOutQty += r.totalOutQty;
                acc.closingQty += r.closingQty;
                acc.closingCostValue += r.closingCostValue;
                acc.closingRetailValue += r.closingRetailValue;
                return acc;
            },
            {
                openingQty: 0,
                importPurchaseQty: 0,
                importAuditQty: 0,
                totalInQty: 0,
                exportSaleQty: 0,
                exportAdjustQty: 0,
                totalOutQty: 0,
                closingQty: 0,
                closingCostValue: 0,
                closingRetailValue: 0,
            }
        );
    }, [filteredRows]);

    const filteredLogs = useMemo(() => {
        const logs = reportData?.inPeriodLogs ?? [];
        const term = logSearchTerm.trim().toLowerCase();
        return logs.filter((log) => {
            if (logTypeFilter !== 'ALL' && log.type !== logTypeFilter) return false;
            if (term) {
                const matchName = log.productName.toLowerCase().includes(term);
                const matchSku = (log.sku || '').toLowerCase().includes(term);
                const matchNote = (log.note || '').toLowerCase().includes(term);
                const matchUser = log.createdByName.toLowerCase().includes(term);
                if (!matchName && !matchSku && !matchNote && !matchUser) return false;
            }
            return true;
        });
    }, [reportData, logTypeFilter, logSearchTerm]);

    const selectedProductLogs = useMemo(() => {
        if (!selectedProductRow || !reportData) return [];
        return reportData.inPeriodLogs.filter((l) => l.productId === selectedProductRow.productId);
    }, [selectedProductRow, reportData]);

    function handleExportExcel() {
        if (!reportData || !canExport) return;
        exportInventoryMovementExcel(reportData, {
            bizName,
            showCost,
            rowsToExport: filteredRows,
        });
    }

    function handlePrintA4() {
        if (!reportData || !canExport) return;

        const iframe = document.createElement('iframe');
        iframe.style.position = 'fixed';
        iframe.style.right = '0';
        iframe.style.bottom = '0';
        iframe.style.width = '0';
        iframe.style.height = '0';
        iframe.style.border = 'none';
        document.body.appendChild(iframe);

        const win = iframe.contentWindow;
        if (!win) {
            document.body.removeChild(iframe);
            alert('Không thể khởi tạo trình in.');
            return;
        }

        const rowsHtml = filteredRows
            .map((r, i) => {
                const skuPart = r.sku ? ` <span style="font-size:11px;color:#444;">(${escapeHtml(r.sku)})</span>` : '';
                return `
                <tr>
                    <td style="text-align:center;">${i + 1}</td>
                    <td>${escapeHtml(r.name)}${skuPart}</td>
                    <td style="text-align:center;">${escapeHtml(r.unit)}</td>
                    <td style="text-align:right;">${fmtQty(r.openingQty)}</td>
                    <td style="text-align:right;">${fmtQty(r.importPurchaseQty)}</td>
                    <td style="text-align:right;">${fmtQty(r.importAuditQty)}</td>
                    <td style="text-align:right;">${fmtQty(r.exportSaleQty)}</td>
                    <td style="text-align:right;">${fmtQty(r.exportAdjustQty)}</td>
                    <td style="text-align:right;font-weight:bold;">${fmtQty(r.closingQty)}</td>
                    ${showCost ? `<td style="text-align:right;">${fmtVnd(r.unitCost)}</td><td style="text-align:right;">${fmtVnd(r.closingCostValue)}</td>` : ''}
                    <td style="text-align:right;">${fmtVnd(r.closingRetailValue)}</td>
                </tr>`;
            })
            .join('');

        const totalRowHtml = `
            <tr style="font-weight:bold;background:#f2f2f2;">
                <td colspan="3" style="text-align:center;">TỔNG CỘNG (${filteredRows.length} mặt hàng)</td>
                <td style="text-align:right;">${fmtQty(filteredTotals.openingQty)}</td>
                <td style="text-align:right;">${fmtQty(filteredTotals.importPurchaseQty)}</td>
                <td style="text-align:right;">${fmtQty(filteredTotals.importAuditQty)}</td>
                <td style="text-align:right;">${fmtQty(filteredTotals.exportSaleQty)}</td>
                <td style="text-align:right;">${fmtQty(filteredTotals.exportAdjustQty)}</td>
                <td style="text-align:right;">${fmtQty(filteredTotals.closingQty)}</td>
                ${showCost ? `<td style="text-align:right;">—</td><td style="text-align:right;">${fmtVnd(filteredTotals.closingCostValue)}</td>` : ''}
                <td style="text-align:right;">${fmtVnd(filteredTotals.closingRetailValue)}</td>
            </tr>`;

        const html = [
            '<!DOCTYPE html>',
            '<html>',
            '<head>',
            '<meta charset="utf-8">',
            '<title>Báo cáo Xuất - Nhập - Tồn Kho</title>',
            '<style>',
            '@page { size: A4 landscape; margin: 10mm; }',
            '* { margin: 0; padding: 0; box-sizing: border-box; }',
            'body { font-family: "Times New Roman", Times, serif; color: #000; background: #fff; font-size: 13px; padding: 12px; }',
            '.header { text-align: center; margin-bottom: 16px; }',
            '.header h1 { font-size: 20px; text-transform: uppercase; margin-bottom: 4px; }',
            '.header h2 { font-size: 18px; text-transform: uppercase; margin-top: 8px; border-bottom: 2px solid #000; display: inline-block; padding-bottom: 4px; }',
            '.meta { display: flex; justify-content: space-between; margin-bottom: 12px; font-size: 13px; }',
            'table { width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 12px; }',
            'th, td { border: 1px solid #000; padding: 6px 6px; }',
            'th { background: #e9e9e9; font-weight: bold; text-align: center; }',
            '.signs { display: flex; justify-content: space-around; margin-top: 28px; text-align: center; font-size: 13px; }',
            '.signs div { width: 30%; }',
            '</style>',
            '</head>',
            '<body>',
            '<div class="header">',
            `<h1>${escapeHtml(bizName)}</h1>`,
            effectiveBizInfo.business_address ? `<div>${escapeHtml(effectiveBizInfo.business_address)}</div>` : '',
            '<h2>BÁO CÁO XUẤT - NHẬP - TỒN KHO</h2>',
            '</div>',
            '<div class="meta">',
            `<div><strong>Kỳ báo cáo:</strong> ${escapeHtml(reportData.periodLabel)} (${reportData.fromDate} → ${reportData.toDate})</div>`,
            `<div><strong>Người lập:</strong> ${escapeHtml(profile?.full_name || 'Nhân viên')} · <strong>Ngày in:</strong> ${new Date().toLocaleString('vi-VN')}</div>`,
            '</div>',
            '<table>',
            '<thead><tr>',
            '<th style="width:36px;">STT</th>',
            '<th>Tên sản phẩm / SKU</th>',
            '<th style="width:52px;">ĐVT</th>',
            '<th style="width:72px;">Tồn đầu kỳ</th>',
            '<th style="width:70px;">Nhập kho</th>',
            '<th style="width:72px;">Nhập KK</th>',
            '<th style="width:76px;">Xuất bán</th>',
            '<th style="width:78px;">Xuất khác/KK</th>',
            '<th style="width:74px;">Tồn cuối kỳ</th>',
            showCost ? '<th style="width:88px;">Giá vốn</th><th style="width:105px;">GT Tồn (Vốn)</th>' : '',
            '<th style="width:105px;">GT Tồn (Bán)</th>',
            '</tr></thead>',
            `<tbody>${rowsHtml}${totalRowHtml}</tbody>`,
            '</table>',
            '<div class="signs">',
            '<div><strong>Thủ kho</strong><br><br><br><br><em>(Ký, ghi rõ họ tên)</em></div>',
            '<div><strong>Kế toán</strong><br><br><br><br><em>(Ký, ghi rõ họ tên)</em></div>',
            '<div><strong>Quản lý</strong><br><br><br><br><em>(Ký, đóng dấu)</em></div>',
            '</div>',
            '</body>',
            '</html>',
        ].join('');

        win.document.open();
        win.document.write(html);
        win.document.close();

        setTimeout(() => {
            win.focus();
            win.print();
            setTimeout(() => {
                if (iframe.parentNode) {
                    iframe.parentNode.removeChild(iframe);
                }
            }, 1000);
        }, 300);
    }

    const summary = reportData?.summary;

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {/* Toolbar lọc kỳ & hành động */}
            <Card>
                <div
                    style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '12px',
                    }}
                >
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
                        {PRESET_OPTIONS.map((opt) => {
                            const active = preset === opt.key;
                            return (
                                <button
                                    key={opt.key}
                                    type="button"
                                    className={`btn btn-sm ${active ? 'btn-primary' : 'btn-outline'}`}
                                    onClick={() => handleSelectPreset(opt.key)}
                                >
                                    {opt.label}
                                </button>
                            );
                        })}

                        {preset === 'CUSTOM' && (
                            <div
                                style={{
                                    display: 'flex',
                                    flexWrap: 'wrap',
                                    alignItems: 'center',
                                    gap: '6px',
                                    marginLeft: '4px',
                                }}
                            >
                                <input
                                    type="date"
                                    value={draftFrom}
                                    onChange={(e) => setDraftFrom(e.target.value)}
                                    onKeyDown={handleDateKeyDown}
                                    aria-label="Từ ngày"
                                    style={{
                                        padding: '5px 8px',
                                        borderRadius: '6px',
                                        border: '1px solid var(--border-color)',
                                        background: 'var(--bg-card)',
                                        color: 'var(--text-primary)',
                                        fontSize: '13px',
                                    }}
                                />
                                <span style={{ color: 'var(--text-muted)' }}>→</span>
                                <input
                                    type="date"
                                    value={draftTo}
                                    onChange={(e) => setDraftTo(e.target.value)}
                                    onKeyDown={handleDateKeyDown}
                                    aria-label="Đến ngày"
                                    style={{
                                        padding: '5px 8px',
                                        borderRadius: '6px',
                                        border: '1px solid var(--border-color)',
                                        background: 'var(--bg-card)',
                                        color: 'var(--text-primary)',
                                        fontSize: '13px',
                                    }}
                                />
                                <button
                                    type="button"
                                    className="btn btn-primary btn-sm"
                                    onClick={applyCustomRange}
                                >
                                    Áp dụng ↵
                                </button>
                            </div>
                        )}
                    </div>

                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
                        <span style={{ fontSize: '12.5px', color: 'var(--text-secondary)' }}>
                            Kỳ: <strong>{resolvedBounds.fromDate}</strong> → <strong>{resolvedBounds.toDate}</strong>
                        </span>
                        <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            onClick={() => setRefreshNonce((n) => n + 1)}
                            disabled={loading}
                        >
                            🔄 Tải lại
                        </button>
                        {canExport && (
                            <>
                                <button
                                    type="button"
                                    className="btn btn-outline btn-sm"
                                    onClick={handlePrintA4}
                                    disabled={loading || !reportData}
                                >
                                    🖨️ In A4
                                </button>
                                <button
                                    type="button"
                                    className="btn btn-primary btn-sm"
                                    style={{ background: 'var(--accent-green)', borderColor: 'var(--accent-green)' }}
                                    onClick={handleExportExcel}
                                    disabled={loading || !reportData}
                                >
                                    📊 Xuất Excel
                                </button>
                            </>
                        )}
                    </div>
                </div>

                {dateValidationMsg && (
                    <div
                        style={{
                            marginTop: '10px',
                            padding: '8px 12px',
                            borderRadius: '8px',
                            background: 'var(--accent-red-soft, rgba(239, 68, 68, 0.12))',
                            color: 'var(--accent-red)',
                            fontSize: '13px',
                        }}
                    >
                        ⚠️ {dateValidationMsg}
                    </div>
                )}

                {!embedded && (
                    <div style={{ marginTop: '8px', fontSize: '12px', color: 'var(--text-muted)' }}>
                        Số liệu được đối chiếu trực tiếp theo công thức kế toán kho: Tồn đầu kỳ + Tổng nhập - Tổng xuất = Tồn cuối kỳ.
                    </div>
                )}
            </Card>

            {/* Cảnh báo hoặc lỗi truy vấn */}
            {errorMsg && (
                <Card>
                    <div style={{ color: 'var(--accent-red)', fontSize: '13.5px', fontWeight: 500 }}>
                        ❌ {errorMsg}
                    </div>
                </Card>
            )}

            {reportData && reportData.warnings.length > 0 && (
                <Card>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', color: 'var(--accent-amber, #d97706)', fontSize: '13px' }}>
                        {reportData.warnings.map((w, idx) => (
                            <div key={idx}>⚠️ {w}</div>
                        ))}
                    </div>
                </Card>
            )}

            {/* KPI Grid */}
            {summary && (
                <div
                    style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                        gap: '12px',
                    }}
                >
                    <StatCard
                        label="Tồn đầu kỳ"
                        value={`${fmtQty(summary.totalOpeningQty)} SP`}
                        tone="neutral"
                        subtext={
                            showCost
                                ? `Giá trị vốn: ${fmtVnd(summary.totalOpeningCostValue)}`
                                : `${summary.skuCount} mã hàng`
                        }
                    />
                    <StatCard
                        label="Tổng nhập trong kỳ"
                        value={`+${fmtQty(summary.totalInQty)}`}
                        tone="green"
                        subtext={
                            <span>
                                Nhập: {fmtQty(summary.totalImportPurchaseQty)} · KK(+): {fmtQty(summary.totalImportAuditQty)}
                                {showCost ? ` · Vốn: ${fmtVnd(summary.totalInCostValue)}` : ''}
                            </span>
                        }
                    />
                    <StatCard
                        label="Tổng xuất trong kỳ"
                        value={`-${fmtQty(summary.totalOutQty)}`}
                        tone="amber"
                        subtext={
                            <span>
                                Bán POS: {fmtQty(summary.totalExportSaleQty)} · Khác/KK: {fmtQty(summary.totalExportAdjustQty)}
                                {showCost ? ` · Vốn: ${fmtVnd(summary.totalOutCostValue)}` : ''}
                            </span>
                        }
                    />
                    <StatCard
                        label="Tồn cuối kỳ"
                        value={`${fmtQty(summary.totalClosingQty)} SP`}
                        tone="blue"
                        subtext={
                            <span>
                                GT bán: {fmtVnd(summary.totalClosingRetailValue)}
                                {showCost ? ` · GT vốn: ${fmtVnd(summary.totalClosingCostValue)}` : ''}
                            </span>
                        }
                    />
                    <StatCard
                        label="Cảnh báo tồn kho"
                        value={`${summary.lowStockSkuCount} mã ≤ 5`}
                        tone={summary.outOfStockSkuCount > 0 || summary.lowStockSkuCount > 0 ? 'red' : 'green'}
                        subtext={`Hết hàng (≤0): ${summary.outOfStockSkuCount} mã · Có phát sinh: ${summary.movedSkuCount} mã`}
                    />
                </div>
            )}

            {/* Main Content Card */}
            <Card>
                <div
                    style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '12px',
                        marginBottom: '16px',
                    }}
                >
                    <SegmentedTabs
                        size="sm"
                        activeKey={viewTab}
                        onChange={(k) => setViewTab(k as ViewTab)}
                        tabs={[
                            {
                                key: 'SUMMARY',
                                label: 'Tổng hợp Xuất - Nhập - Tồn',
                                icon: '📦',
                                count: filteredRows.length,
                            },
                            {
                                key: 'LOGS',
                                label: 'Sổ chi tiết Nhập / Xuất',
                                icon: '📋',
                                count: filteredLogs.length,
                            },
                        ]}
                    />

                    {viewTab === 'SUMMARY' ? (
                        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
                            <input
                                type="text"
                                placeholder="Tìm tên SP, mã SKU..."
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                style={{
                                    padding: '6px 10px',
                                    borderRadius: '6px',
                                    border: '1px solid var(--border-color)',
                                    background: 'var(--bg-subtle)',
                                    color: 'var(--text-primary)',
                                    fontSize: '13px',
                                    minWidth: '200px',
                                }}
                            />
                            {(
                                [
                                    { key: 'ALL', label: 'Tất cả' },
                                    { key: 'MOVED', label: 'Có phát sinh' },
                                    { key: 'LOW_STOCK', label: 'Sắp hết / Hết (≤5)' },
                                    { key: 'IN_STOCK', label: 'Còn tồn (>0)' },
                                ] as { key: StockStatusFilter; label: string }[]
                            ).map((f) => (
                                <button
                                    key={f.key}
                                    type="button"
                                    className={`btn btn-sm ${stockFilter === f.key ? 'btn-primary' : 'btn-outline'}`}
                                    onClick={() => setStockFilter(f.key)}
                                >
                                    {f.label}
                                </button>
                            ))}
                        </div>
                    ) : (
                        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
                            <input
                                type="text"
                                placeholder="Tìm SP, ghi chú, người lập..."
                                value={logSearchTerm}
                                onChange={(e) => setLogSearchTerm(e.target.value)}
                                style={{
                                    padding: '6px 10px',
                                    borderRadius: '6px',
                                    border: '1px solid var(--border-color)',
                                    background: 'var(--bg-subtle)',
                                    color: 'var(--text-primary)',
                                    fontSize: '13px',
                                    minWidth: '210px',
                                }}
                            />
                            {(
                                [
                                    { key: 'ALL', label: 'Tất cả' },
                                    { key: 'IMPORT', label: 'Nhập kho' },
                                    { key: 'SALE', label: 'Bán POS' },
                                    { key: 'EXPORT_ADJUST', label: 'Xuất / Kiểm kê' },
                                ] as { key: LogTypeFilter; label: string }[]
                            ).map((f) => (
                                <button
                                    key={f.key}
                                    type="button"
                                    className={`btn btn-sm ${logTypeFilter === f.key ? 'btn-primary' : 'btn-outline'}`}
                                    onClick={() => setLogTypeFilter(f.key)}
                                >
                                    {f.label}
                                </button>
                            ))}
                        </div>
                    )}
                </div>

                {loading && !reportData ? (
                    <div className="page-loading">Đang tổng hợp dữ liệu Xuất - Nhập - Tồn kho...</div>
                ) : viewTab === 'SUMMARY' ? (
                    <div className="table-responsive" style={{ overflowX: 'auto' }}>
                        <table className="data-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                            <thead>
                                <tr>
                                    <th style={{ ...thStyle, textAlign: 'center', width: '44px' }}>STT</th>
                                    <th style={thStyle}>Sản phẩm / SKU</th>
                                    <th style={{ ...thStyle, textAlign: 'center' }}>ĐVT</th>
                                    <th style={thRightStyle}>Tồn đầu kỳ</th>
                                    <th style={thRightStyle}>Nhập kho</th>
                                    <th style={thRightStyle}>Nhập KK</th>
                                    <th style={thRightStyle}>Xuất bán POS</th>
                                    <th style={thRightStyle}>Xuất khác/KK</th>
                                    <th style={thRightStyle}>Tồn cuối kỳ</th>
                                    {showCost && (
                                        <>
                                            <th style={thRightStyle}>Đơn giá vốn</th>
                                            <th style={thRightStyle}>GT Tồn cuối (Vốn)</th>
                                        </>
                                    )}
                                    <th style={thRightStyle}>GT Tồn cuối (Bán)</th>
                                    <th style={{ ...thStyle, textAlign: 'center' }}>Thẻ kho</th>
                                </tr>
                            </thead>
                            <tbody>
                                {filteredRows.map((row, idx) => (
                                    <tr
                                        key={row.productId}
                                        style={{
                                            opacity: row.isActive ? 1 : 0.65,
                                            cursor: 'pointer',
                                        }}
                                        onClick={() => setSelectedProductRow(row)}
                                    >
                                        <td style={{ ...tdStyle, textAlign: 'center', color: 'var(--text-muted)' }}>
                                            {idx + 1}
                                        </td>
                                        <td style={tdStyle}>
                                            <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                                                {row.name}
                                            </div>
                                            <div style={{ display: 'flex', gap: '6px', marginTop: '2px', alignItems: 'center' }}>
                                                {row.sku && (
                                                    <code style={{ fontSize: '11px', color: 'var(--accent-blue)' }}>
                                                        {row.sku}
                                                    </code>
                                                )}
                                                {!row.isActive && (
                                                    <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                                                        (Ngừng bán)
                                                    </span>
                                                )}
                                            </div>
                                        </td>
                                        <td style={{ ...tdStyle, textAlign: 'center', color: 'var(--text-secondary)' }}>
                                            {row.unit}
                                        </td>
                                        <td style={tdRightStyle}>{fmtQty(row.openingQty)}</td>
                                        <td
                                            style={{
                                                ...tdRightStyle,
                                                color: row.importPurchaseQty > 0 ? 'var(--accent-green)' : 'var(--text-muted)',
                                                fontWeight: row.importPurchaseQty > 0 ? 600 : 400,
                                            }}
                                        >
                                            {row.importPurchaseQty > 0 ? `+${fmtQty(row.importPurchaseQty)}` : '0'}
                                        </td>
                                        <td
                                            style={{
                                                ...tdRightStyle,
                                                color: row.importAuditQty > 0 ? 'var(--accent-green)' : 'var(--text-muted)',
                                            }}
                                        >
                                            {row.importAuditQty > 0 ? `+${fmtQty(row.importAuditQty)}` : '0'}
                                        </td>
                                        <td
                                            style={{
                                                ...tdRightStyle,
                                                color: row.exportSaleQty > 0 ? 'var(--accent-blue)' : 'var(--text-muted)',
                                                fontWeight: row.exportSaleQty > 0 ? 600 : 400,
                                            }}
                                        >
                                            {row.exportSaleQty > 0 ? `-${fmtQty(row.exportSaleQty)}` : '0'}
                                        </td>
                                        <td
                                            style={{
                                                ...tdRightStyle,
                                                color: row.exportAdjustQty > 0 ? 'var(--accent-amber, #d97706)' : 'var(--text-muted)',
                                            }}
                                        >
                                            {row.exportAdjustQty > 0 ? `-${fmtQty(row.exportAdjustQty)}` : '0'}
                                        </td>
                                        <td style={tdRightStyle}>
                                            <span
                                                className={`badge ${
                                                    row.closingQty <= 0
                                                        ? 'badge-error'
                                                        : row.closingQty <= 5
                                                          ? 'badge-warning'
                                                          : 'badge-success'
                                                }`}
                                                style={{ fontSize: '12.5px', padding: '3px 8px' }}
                                            >
                                                {fmtQty(row.closingQty)}
                                            </span>
                                        </td>
                                        {showCost && (
                                            <>
                                                <td style={{ ...tdRightStyle, color: 'var(--text-secondary)' }}>
                                                    {fmtVnd(row.unitCost)}
                                                </td>
                                                <td style={{ ...tdRightStyle, fontWeight: 600 }}>
                                                    {fmtVnd(row.closingCostValue)}
                                                </td>
                                            </>
                                        )}
                                        <td style={{ ...tdRightStyle, color: 'var(--text-primary)' }}>
                                            {fmtVnd(row.closingRetailValue)}
                                        </td>
                                        <td style={{ ...tdStyle, textAlign: 'center' }}>
                                            <button
                                                type="button"
                                                className="btn btn-ghost btn-sm"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    setSelectedProductRow(row);
                                                }}
                                            >
                                                Chi tiết →
                                            </button>
                                        </td>
                                    </tr>
                                ))}

                                {filteredRows.length === 0 && (
                                    <tr>
                                        <td
                                            colSpan={showCost ? 13 : 11}
                                            style={{
                                                textAlign: 'center',
                                                padding: '28px',
                                                color: 'var(--text-muted)',
                                            }}
                                        >
                                            Không có mặt hàng nào khớp điều kiện lọc.
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                            {filteredRows.length > 0 && (
                                <tfoot>
                                    <tr style={{ background: 'var(--bg-subtle)', fontWeight: 700 }}>
                                        <td colSpan={3} style={{ ...tdStyle, borderTop: '2px solid var(--border-color)' }}>
                                            TỔNG CỘNG ({filteredRows.length} mã hàng)
                                        </td>
                                        <td style={{ ...tdRightStyle, borderTop: '2px solid var(--border-color)' }}>
                                            {fmtQty(filteredTotals.openingQty)}
                                        </td>
                                        <td
                                            style={{
                                                ...tdRightStyle,
                                                borderTop: '2px solid var(--border-color)',
                                                color: 'var(--accent-green)',
                                            }}
                                        >
                                            +{fmtQty(filteredTotals.importPurchaseQty)}
                                        </td>
                                        <td
                                            style={{
                                                ...tdRightStyle,
                                                borderTop: '2px solid var(--border-color)',
                                                color: 'var(--accent-green)',
                                            }}
                                        >
                                            +{fmtQty(filteredTotals.importAuditQty)}
                                        </td>
                                        <td
                                            style={{
                                                ...tdRightStyle,
                                                borderTop: '2px solid var(--border-color)',
                                                color: 'var(--accent-blue)',
                                            }}
                                        >
                                            -{fmtQty(filteredTotals.exportSaleQty)}
                                        </td>
                                        <td
                                            style={{
                                                ...tdRightStyle,
                                                borderTop: '2px solid var(--border-color)',
                                                color: 'var(--accent-amber, #d97706)',
                                            }}
                                        >
                                            -{fmtQty(filteredTotals.exportAdjustQty)}
                                        </td>
                                        <td style={{ ...tdRightStyle, borderTop: '2px solid var(--border-color)' }}>
                                            {fmtQty(filteredTotals.closingQty)}
                                        </td>
                                        {showCost && (
                                            <>
                                                <td style={{ ...tdRightStyle, borderTop: '2px solid var(--border-color)' }}>
                                                    —
                                                </td>
                                                <td style={{ ...tdRightStyle, borderTop: '2px solid var(--border-color)' }}>
                                                    {fmtVnd(filteredTotals.closingCostValue)}
                                                </td>
                                            </>
                                        )}
                                        <td style={{ ...tdRightStyle, borderTop: '2px solid var(--border-color)' }}>
                                            {fmtVnd(filteredTotals.closingRetailValue)}
                                        </td>
                                        <td style={{ ...tdStyle, borderTop: '2px solid var(--border-color)' }} />
                                    </tr>
                                </tfoot>
                            )}
                        </table>
                    </div>
                ) : (
                    <div className="table-responsive" style={{ overflowX: 'auto' }}>
                        <table className="data-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                            <thead>
                                <tr>
                                    <th style={thStyle}>Thời gian</th>
                                    <th style={thStyle}>Sản phẩm</th>
                                    <th style={thStyle}>Loại phiếu</th>
                                    <th style={thRightStyle}>Biến động</th>
                                    <th style={thStyle}>Người thực hiện</th>
                                    <th style={thStyle}>Ghi chú</th>
                                </tr>
                            </thead>
                            <tbody>
                                {filteredLogs.map((log) => {
                                    const badge = getLogBadge(log.type, log.quantity);
                                    const isPositive = log.quantity > 0;
                                    return (
                                        <tr key={log.id}>
                                            <td style={{ ...tdStyle, whiteSpace: 'nowrap', color: 'var(--text-secondary)' }}>
                                                {new Date(log.createdAt).toLocaleString('vi-VN')}
                                            </td>
                                            <td style={tdStyle}>
                                                <strong>{log.productName}</strong>
                                                {log.sku && (
                                                    <code style={{ fontSize: '11px', marginLeft: '6px', color: 'var(--accent-blue)' }}>
                                                        {log.sku}
                                                    </code>
                                                )}
                                            </td>
                                            <td style={tdStyle}>
                                                <span className={badge.className}>{badge.label}</span>
                                            </td>
                                            <td
                                                style={{
                                                    ...tdRightStyle,
                                                    fontWeight: 700,
                                                    color: isPositive ? 'var(--accent-green)' : 'var(--accent-red)',
                                                }}
                                            >
                                                {isPositive ? `+${fmtQty(log.quantity)}` : fmtQty(log.quantity)} {log.unit}
                                            </td>
                                            <td style={tdStyle}>{log.createdByName}</td>
                                            <td style={{ ...tdStyle, color: 'var(--text-secondary)' }}>
                                                {log.note || '—'}
                                            </td>
                                        </tr>
                                    );
                                })}

                                {filteredLogs.length === 0 && (
                                    <tr>
                                        <td
                                            colSpan={6}
                                            style={{
                                                textAlign: 'center',
                                                padding: '28px',
                                                color: 'var(--text-muted)',
                                            }}
                                        >
                                            Không có giao dịch nhập/xuất nào trong kỳ đã chọn.
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                )}
            </Card>

            {/* Modal Thẻ Kho chi tiết từng sản phẩm */}
            {selectedProductRow && (
                <div className="modal-overlay" onClick={() => setSelectedProductRow(null)}>
                    <div
                        className="modal-card"
                        style={{ maxWidth: '760px', width: '95%', maxHeight: '88vh', overflowY: 'auto' }}
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div
                            style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'flex-start',
                                gap: '12px',
                                marginBottom: '14px',
                            }}
                        >
                            <div>
                                <h2 style={{ margin: 0, fontSize: '18px' }}>
                                    Thẻ Kho: {selectedProductRow.name}
                                </h2>
                                <p style={{ margin: '4px 0 0', fontSize: '13px', color: 'var(--text-secondary)' }}>
                                    {selectedProductRow.sku ? `SKU: ${selectedProductRow.sku} · ` : ''}
                                    ĐVT: {selectedProductRow.unit} · Kỳ: {resolvedBounds.fromDate} → {resolvedBounds.toDate}
                                </p>
                            </div>
                            <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={() => setSelectedProductRow(null)}
                            >
                                ✕ Đóng
                            </button>
                        </div>

                        {/* Tóm tắt cân đối thẻ kho */}
                        <div
                            style={{
                                display: 'grid',
                                gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
                                gap: '10px',
                                padding: '12px',
                                borderRadius: '10px',
                                background: 'var(--bg-subtle)',
                                border: '1px solid var(--border-color)',
                                marginBottom: '16px',
                            }}
                        >
                            <div>
                                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>Tồn đầu kỳ</div>
                                <div style={{ fontSize: '16px', fontWeight: 700 }}>{fmtQty(selectedProductRow.openingQty)}</div>
                            </div>
                            <div>
                                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>+ Tổng nhập</div>
                                <div style={{ fontSize: '16px', fontWeight: 700, color: 'var(--accent-green)' }}>
                                    +{fmtQty(selectedProductRow.totalInQty)}
                                </div>
                            </div>
                            <div>
                                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>- Tổng xuất</div>
                                <div style={{ fontSize: '16px', fontWeight: 700, color: 'var(--accent-red)' }}>
                                    -{fmtQty(selectedProductRow.totalOutQty)}
                                </div>
                            </div>
                            <div>
                                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>= Tồn cuối kỳ</div>
                                <div style={{ fontSize: '16px', fontWeight: 700, color: 'var(--accent-blue)' }}>
                                    {fmtQty(selectedProductRow.closingQty)}
                                </div>
                            </div>
                            <div>
                                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>Tồn hiện tại (Live)</div>
                                <div style={{ fontSize: '16px', fontWeight: 700 }}>{fmtQty(selectedProductRow.currentStock)}</div>
                            </div>
                            {showCost && (
                                <div>
                                    <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>GT Tồn cuối (Vốn)</div>
                                    <div style={{ fontSize: '15px', fontWeight: 700 }}>
                                        {fmtVnd(selectedProductRow.closingCostValue)}
                                    </div>
                                </div>
                            )}
                        </div>

                        <h3 style={{ fontSize: '14px', margin: '0 0 10px' }}>
                            Lịch sử biến động trong kỳ ({selectedProductLogs.length} giao dịch)
                        </h3>

                        <div className="table-responsive" style={{ maxHeight: '320px', overflowY: 'auto' }}>
                            <table className="data-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                                <thead>
                                    <tr>
                                        <th style={thStyle}>Thời gian</th>
                                        <th style={thStyle}>Loại</th>
                                        <th style={thRightStyle}>Số lượng</th>
                                        <th style={thStyle}>Người thực hiện</th>
                                        <th style={thStyle}>Ghi chú</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {selectedProductLogs.map((log) => {
                                        const badge = getLogBadge(log.type, log.quantity);
                                        const isPositive = log.quantity > 0;
                                        return (
                                            <tr key={log.id}>
                                                <td style={{ ...tdStyle, whiteSpace: 'nowrap' }}>
                                                    {new Date(log.createdAt).toLocaleString('vi-VN')}
                                                </td>
                                                <td style={tdStyle}>
                                                    <span className={badge.className}>{badge.label}</span>
                                                </td>
                                                <td
                                                    style={{
                                                        ...tdRightStyle,
                                                        fontWeight: 700,
                                                        color: isPositive ? 'var(--accent-green)' : 'var(--accent-red)',
                                                    }}
                                                >
                                                    {isPositive ? `+${fmtQty(log.quantity)}` : fmtQty(log.quantity)}
                                                </td>
                                                <td style={tdStyle}>{log.createdByName}</td>
                                                <td style={{ ...tdStyle, color: 'var(--text-secondary)' }}>
                                                    {log.note || '—'}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                    {selectedProductLogs.length === 0 && (
                                        <tr>
                                            <td
                                                colSpan={5}
                                                style={{ textAlign: 'center', padding: '20px', color: 'var(--text-muted)' }}
                                            >
                                                Sản phẩm này không có phát sinh nhập/xuất trong kỳ.
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
