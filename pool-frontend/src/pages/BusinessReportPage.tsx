/* eslint-disable @typescript-eslint/no-explicit-any, react-hooks/exhaustive-deps */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import {
    ResponsiveContainer,
    ComposedChart,
    Bar,
    Line,
    PieChart,
    Pie,
    Cell,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    Legend,
} from 'recharts';
import type {
    AccountingMonth,
    CostType,
    FinancialCategory,
    FinancialTransaction,
    FinancialType,
    FixedCostTemplate,
    FundSourceType,
    PaymentMethodType,
    PnLTaxBasis,
    PnLTaxConfig,
} from '../types';
import {
    applyFixedCostsForPeriod,
    deleteFinancialTransaction,
    deleteFixedCostTemplate,
    fetchAccountingMonths,
    fetchFinancialCategories,
    fetchFixedCostTemplates,
    fetchPnLTaxConfig,
    getMonthsInRange,
    saveFinancialCategory,
    saveFinancialTransaction,
    saveFixedCostTemplate,
    savePnLTaxConfig,
    setAccountingMonthStatus,
} from '../utils/financialService';
import {
    computeBusinessReport,
    fetchBusinessReportRawData,
    getPeriodBounds,
    getPreviousPeriodBounds,
    type BusinessReportRawData,
    type ReportPeriodMode,
} from '../utils/businessReportService';
import { exportBusinessReportExcel } from '../utils/businessReportExcel';
import {
    exportDailySwimmingMatrixExcel,
    type DailyMatrixMetric,
} from '../utils/dailySwimmingMatrixExcel';
import {
    canExportReports,
    canViewBusinessReport,
    canViewCustomerPhone,
    canViewExpensesReport,
    fetchBusinessSettings,
    formatPaymentMethod,
    getTodayLocalVN,
} from '../utils/helpers';
import { Badge, PageHeader, SegmentedTabs, StatCard } from '../components/ui';

type DetailTab = 'PNL' | 'REVENUE_DETAIL' | 'EXPENSES_DETAIL' | 'CASHFLOW_OPERATIONS';

const fmt = (n: number) => new Intl.NumberFormat('vi-VN').format(Math.round(n)) + 'đ';
const fmtDate = (d: string | null) =>
    d
        ? new Date(d + (d.length === 10 ? 'T00:00:00' : '')).toLocaleDateString('vi-VN', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
        })
        : '—';

const thS: React.CSSProperties = {
    textAlign: 'left',
    padding: '10px 12px',
    fontSize: '12px',
    fontWeight: 600,
    color: 'var(--text-secondary)',
    borderBottom: '2px solid var(--border-color)',
    whiteSpace: 'nowrap',
    background: 'var(--bg-card)',
};
const tdS: React.CSSProperties = {
    padding: '10px 12px',
    fontSize: '13px',
    borderBottom: '1px solid var(--border-color)',
};

function DeltaBadge({ curr, prev, inverse = false }: { curr: number; prev?: number; inverse?: boolean }) {
    if (prev === undefined) return null;
    if (prev === 0 && curr === 0) {
        return <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>0% so kỳ trước</span>;
    }
    const pct = prev === 0 ? 100 : ((curr - prev) / Math.abs(prev)) * 100;
    const isUp = curr >= prev;
    const isGood = inverse ? !isUp : isUp;
    const color = isGood ? 'var(--accent-green)' : 'var(--accent-red)';
    return (
        <span style={{ fontSize: '11.5px', fontWeight: 700, color }}>
            {isUp ? '▲' : '▼'} {Math.abs(pct).toFixed(1)}% so kỳ trước
        </span>
    );
}

export default function BusinessReportPage() {
    const { profile } = useAuth();
    const isAdmin = profile?.role === 'ADMIN';
    const canViewPage = canViewBusinessReport(profile);
    const showExpenses = canViewExpensesReport(profile);
    const canExport = canExportReports(profile);
    const showPhone = canViewCustomerPhone(profile);

    const todayVN = getTodayLocalVN();
    const currentMonthStr = todayVN.slice(0, 7);
    const currentYearStr = todayVN.slice(0, 4);

    // Bộ lọc kỳ báo cáo (tách state nháp và state đã áp dụng cho Khoảng tháng / Khoảng ngày)
    const [periodMode, setPeriodMode] = useState<ReportPeriodMode>('THIS_MONTH');
    const [draftFromMonth, setDraftFromMonth] = useState<string>(`${currentYearStr}-01`);
    const [draftToMonth, setDraftToMonth] = useState<string>(currentMonthStr);
    const [draftFromDate, setDraftFromDate] = useState<string>(`${currentMonthStr}-01`);
    const [draftToDate, setDraftToDate] = useState<string>(todayVN);
    const [appliedFilter, setAppliedFilter] = useState<{
        mode: ReportPeriodMode;
        fromMonth: string;
        toMonth: string;
        fromDate: string;
        toDate: string;
    }>({
        mode: 'THIS_MONTH',
        fromMonth: `${currentYearStr}-01`,
        toMonth: currentMonthStr,
        fromDate: `${currentMonthStr}-01`,
        toDate: todayVN,
    });
    const fromMonthRef = useRef<HTMLInputElement>(null);
    const toMonthRef = useRef<HTMLInputElement>(null);
    const fromDateRef = useRef<HTMLInputElement>(null);
    const toDateRef = useRef<HTMLInputElement>(null);
    const [comparePrev, setComparePrev] = useState<boolean>(true);

    // Tùy chọn chi phí tự động
    const [includeCoachPayroll, setIncludeCoachPayroll] = useState<boolean>(true);
    const [includeShiftExpenses, setIncludeShiftExpenses] = useState<boolean>(true);
    const [includeAutoRetailCogs, setIncludeAutoRetailCogs] = useState<boolean>(true);

    // Cấu hình thuế khoán / TNDN ước tính
    const [taxConfig, setTaxConfig] = useState<PnLTaxConfig>({ ratePct: 0, basis: 'PROFIT' });
    const [taxDraftRate, setTaxDraftRate] = useState<string>('0');
    const [taxDraftBasis, setTaxDraftBasis] = useState<PnLTaxBasis>('PROFIT');
    const [savingTax, setSavingTax] = useState<boolean>(false);

    // Giao diện tabs
    const [detailTab, setDetailTab] = useState<DetailTab>('PNL');
    const [showMonthlyMatrix, setShowMonthlyMatrix] = useState<boolean>(false);
    const [showMinimumGuide, setShowMinimumGuide] = useState<boolean>(false);

    // Dữ liệu
    const [loading, setLoading] = useState<boolean>(true);
    const [bizInfo, setBizInfo] = useState<{ name: string; address: string; phone: string; logo: string }>({
        name: 'Hệ Thống Vé Bơi',
        address: '',
        phone: '',
        logo: '',
    });
    const [rawCurrent, setRawCurrent] = useState<BusinessReportRawData | null>(null);
    const [rawPrev, setRawPrev] = useState<BusinessReportRawData | null>(null);
    const [categories, setCategories] = useState<FinancialCategory[]>([]);
    const [templates, setTemplates] = useState<FixedCostTemplate[]>([]);
    const [accountingMonths, setAccountingMonths] = useState<Record<string, AccountingMonth>>({});
    const [togglingLock, setTogglingLock] = useState<boolean>(false);

    // Filter sổ bút toán chi tiết
    const [txFilter, setTxFilter] = useState<'ALL' | 'INCOME' | 'FIXED' | 'VARIABLE'>('ALL');
    const [txSearch, setTxSearch] = useState<string>('');

    // --- MODAL 1: THÊM / SỬA BÚT TOÁN THU KHÁC / ĐỊNH PHÍ / BIẾN PHÍ ---
    const [showTxModal, setShowTxModal] = useState<boolean>(false);
    const [editingTxId, setEditingTxId] = useState<string | null>(null);
    const [txDate, setTxDate] = useState<string>(todayVN);
    const [txType, setTxType] = useState<FinancialType>('INCOME');
    const [txCostType, setTxCostType] = useState<CostType>(null);
    const [txCategoryId, setTxCategoryId] = useState<string>('');
    const [txAmount, setTxAmount] = useState<number | ''>('');
    const [txPaymentMethod, setTxPaymentMethod] = useState<PaymentMethodType>('TRANSFER');
    const [txFundSource, setTxFundSource] = useState<FundSourceType>('COMPANY_FUND');
    const [txDescription, setTxDescription] = useState<string>('');
    const [txSaving, setTxSaving] = useState<boolean>(false);

    // --- MODAL 2: ĐỊNH PHÍ HÀNG THÁNG ---
    const [showFixedModal, setShowFixedModal] = useState<boolean>(false);
    const [fixedModalTab, setFixedModalTab] = useState<'APPLY' | 'TEMPLATES'>('APPLY');
    const [applyScope, setApplyScope] = useState<'CURRENT_MONTH' | 'PERIOD_RANGE'>('CURRENT_MONTH');
    const [applySingleMonth, setApplySingleMonth] = useState<string>(currentMonthStr);
    const [applyFromMonth, setApplyFromMonth] = useState<string>(`${currentYearStr}-01`);
    const [applyToMonth, setApplyToMonth] = useState<string>(currentMonthStr);
    const [duplicateMode, setDuplicateMode] = useState<'SKIP_EXISTING' | 'OVERWRITE_EXISTING'>('SKIP_EXISTING');
    const [selectedTemplateIds, setSelectedTemplateIds] = useState<Record<string, boolean>>({});
    const [overrideAmounts, setOverrideAmounts] = useState<Record<string, number>>({});
    const [applyingFixed, setApplyingFixed] = useState<boolean>(false);

    const [editingTplId, setEditingTplId] = useState<string | null>(null);
    const [tplName, setTplName] = useState<string>('');
    const [tplCategoryId, setTplCategoryId] = useState<string>('11111111-0001-4000-8000-000000000001');
    const [tplAmount, setTplAmount] = useState<number | ''>('');
    const [tplPaymentMethod, setTplPaymentMethod] = useState<PaymentMethodType>('TRANSFER_COMPANY');
    const [tplDayOfMonth, setTplDayOfMonth] = useState<number>(1);
    const [tplNote, setTplNote] = useState<string>('');
    const [tplSaving, setTplSaving] = useState<boolean>(false);

    // --- MODAL 3: QUẢN LÝ DANH MỤC ---
    const [showCatModal, setShowCatModal] = useState<boolean>(false);
    const [newCatName, setNewCatName] = useState<string>('');
    const [newCatType, setNewCatType] = useState<FinancialType>('EXPENSE');
    const [newCatCostType, setNewCatCostType] = useState<'FIXED' | 'VARIABLE'>('VARIABLE');
    const [newCatDesc, setNewCatDesc] = useState<string>('');
    const [catSaving, setCatSaving] = useState<boolean>(false);

    // --- MODAL 4: XUẤT BÁO CÁO CHI TIẾT DỊCH VỤ BƠI THEO NGÀY (MỖI SHEET 1 THÁNG) ---
    const [showDailyMatrixModal, setShowDailyMatrixModal] = useState<boolean>(false);
    const [matrixFromMonth, setMatrixFromMonth] = useState<string>(`${currentYearStr}-01`);
    const [matrixToMonth, setMatrixToMonth] = useState<string>(currentMonthStr);
    const [matrixIncludeRevenue, setMatrixIncludeRevenue] = useState<boolean>(true);
    const [matrixIncludeQty, setMatrixIncludeQty] = useState<boolean>(true);
    const [matrixExporting, setMatrixExporting] = useState<boolean>(false);
    const [matrixFeedback, setMatrixFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

    const bounds = useMemo(
        () => getPeriodBounds(
            appliedFilter.mode,
            appliedFilter.fromMonth,
            appliedFilter.toMonth,
            appliedFilter.fromDate,
            appliedFilter.toDate
        ),
        [appliedFilter]
    );
    const prevBounds = useMemo(() => getPreviousPeriodBounds(bounds), [bounds]);
    const monthsInCurrentBounds = useMemo(
        () => getMonthsInRange(bounds.from.slice(0, 7), bounds.to.slice(0, 7)),
        [bounds]
    );

    async function loadAllData() {
        if (!canViewPage) return;
        setLoading(true);
        try {
            const [biz, cats, tpls, loadedTax, accMonths, currRaw, prevRaw] = await Promise.all([
                fetchBusinessSettings(),
                fetchFinancialCategories(),
                showExpenses ? fetchFixedCostTemplates() : Promise.resolve([]),
                showExpenses ? fetchPnLTaxConfig() : Promise.resolve({ ratePct: 0, basis: 'PROFIT' as PnLTaxBasis }),
                showExpenses ? fetchAccountingMonths(monthsInCurrentBounds) : Promise.resolve({}),
                fetchBusinessReportRawData(bounds, showExpenses),
                comparePrev ? fetchBusinessReportRawData(prevBounds, showExpenses, { skipDeferred: true }) : Promise.resolve(null),
            ]);

            setBizInfo({
                name: biz.business_name || 'Hệ Thống Vé Bơi',
                address: biz.business_address || '',
                phone: biz.business_phone || '',
                logo: biz.business_logo || '',
            });
            setCategories(cats);
            setTemplates(tpls);
            setTaxConfig(loadedTax);
            setTaxDraftRate(String(loadedTax.ratePct));
            setTaxDraftBasis(loadedTax.basis);
            setAccountingMonths(accMonths);
            setRawCurrent(currRaw);
            setRawPrev(prevRaw);

            if (tpls.length > 0) {
                setSelectedTemplateIds(prev => {
                    if (Object.keys(prev).length > 0) return prev;
                    const init: Record<string, boolean> = {};
                    tpls.forEach(t => {
                        if (t.is_active) init[t.id] = true;
                    });
                    return init;
                });
                setOverrideAmounts(prev => {
                    const next = { ...prev };
                    tpls.forEach(t => {
                        if (next[t.id] === undefined) next[t.id] = t.default_amount;
                    });
                    return next;
                });
            }
        } catch (err) {
            console.error('Lỗi tải Báo cáo KQKD:', err);
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => {
        loadAllData();
    }, [canViewPage, showExpenses, bounds, comparePrev]);

    // Chuyển tab nếu bị thu hồi quyền xem chi phí
    useEffect(() => {
        if (!showExpenses && detailTab === 'EXPENSES_DETAIL') {
            setDetailTab('PNL');
        }
    }, [showExpenses, detailTab]);

    const liveTaxConfig: PnLTaxConfig = useMemo(() => {
        const parsed = Number(taxDraftRate);
        return {
            ratePct: Number.isFinite(parsed) && parsed >= 0 && parsed <= 100 ? parsed : taxConfig.ratePct,
            basis: taxDraftBasis,
        };
    }, [taxDraftRate, taxDraftBasis, taxConfig]);

    const report = useMemo(() => {
        if (!rawCurrent) return null;
        return computeBusinessReport(rawCurrent, {
            includeCoachPayroll,
            includeShiftExpenses,
            includeAutoRetailCogs,
            taxConfig: liveTaxConfig,
            canViewExpenses: showExpenses,
        });
    }, [rawCurrent, includeCoachPayroll, includeShiftExpenses, includeAutoRetailCogs, liveTaxConfig, showExpenses]);

    const prevReport = useMemo(() => {
        if (!rawPrev || !comparePrev) return null;
        return computeBusinessReport(rawPrev, {
            includeCoachPayroll,
            includeShiftExpenses,
            includeAutoRetailCogs,
            taxConfig: liveTaxConfig,
            canViewExpenses: showExpenses,
        });
    }, [rawPrev, comparePrev, includeCoachPayroll, includeShiftExpenses, includeAutoRetailCogs, liveTaxConfig, showExpenses]);

    const singleMonthKey = monthsInCurrentBounds.length === 1 ? monthsInCurrentBounds[0] : null;
    const isSingleMonthClosed = singleMonthKey ? accountingMonths[singleMonthKey]?.status === 'CLOSED' : false;

    async function handleToggleAccountingMonth() {
        if (!isAdmin || !profile || !singleMonthKey) return;
        const nextStatus = isSingleMonthClosed ? 'OPEN' : 'CLOSED';
        const msg = nextStatus === 'CLOSED'
            ? `Khóa sổ kỳ kế toán tháng ${singleMonthKey}? Sau khi khóa, mọi thao tác thêm/sửa/xóa bút toán tài chính và phiếu chi trong tháng này sẽ bị chặn.`
            : `Mở lại sổ kỳ kế toán tháng ${singleMonthKey}?`;
        if (!confirm(msg)) return;
        setTogglingLock(true);
        try {
            await setAccountingMonthStatus(singleMonthKey, nextStatus, profile.id);
            const refreshed = await fetchAccountingMonths(monthsInCurrentBounds);
            setAccountingMonths(refreshed);
        } catch (err: any) {
            alert('Không thể cập nhật trạng thái khóa sổ: ' + (err.message || 'Lỗi không xác định'));
        } finally {
            setTogglingLock(false);
        }
    }

    async function handleSaveTaxConfig() {
        if (!isAdmin || !profile) return;
        const rate = Math.min(100, Math.max(0, Number(taxDraftRate) || 0));
        setSavingTax(true);
        try {
            const nextCfg: PnLTaxConfig = { ratePct: rate, basis: taxDraftBasis };
            await savePnLTaxConfig(nextCfg, profile.id);
            setTaxConfig(nextCfg);
            setTaxDraftRate(String(rate));
            alert(`✅ Đã lưu cấu hình thuế ước tính: ${rate}% (${taxDraftBasis === 'REVENUE' ? 'Thuế khoán trên Tổng thu' : 'Thuế TNDN trên LN trước thuế'}).`);
        } catch (err: any) {
            alert('Lỗi lưu cấu hình thuế: ' + (err.message || 'Không xác định'));
        } finally {
            setSavingTax(false);
        }
    }

    // --- HANDLERS MODAL THU/CHI ---
    function openCreateTransactionModal(type: FinancialType, costType: CostType = 'VARIABLE', preselectedCatId?: string) {
        if (!isAdmin) return;
        if (type === 'EXPENSE' && !showExpenses) return;
        setEditingTxId(null);
        setTxDate(todayVN);
        setTxType(type);
        setTxCostType(type === 'INCOME' ? null : (costType || 'VARIABLE'));

        const matchingCats = categories.filter(
            c => c.is_active && c.type === type && (type === 'INCOME' || c.cost_type === costType)
        );
        setTxCategoryId(preselectedCatId || matchingCats[0]?.id || '');
        setTxAmount('');
        setTxPaymentMethod('TRANSFER');
        setTxFundSource('COMPANY_FUND');
        setTxDescription('');
        setShowTxModal(true);
    }

    function openEditTransactionModal(tx: FinancialTransaction) {
        if (!isAdmin) return;
        setEditingTxId(tx.id);
        setTxDate(tx.transaction_date);
        setTxType(tx.type);
        setTxCostType(tx.cost_type);
        setTxCategoryId(tx.category_id || '');
        setTxAmount(tx.amount);
        setTxPaymentMethod(tx.payment_method);
        setTxFundSource(tx.fund_source);
        setTxDescription(tx.description);
        setShowTxModal(true);
    }

    async function handleSaveTransaction(e: React.FormEvent) {
        e.preventDefault();
        if (!isAdmin || !profile || !txAmount || Number(txAmount) <= 0) {
            alert('Vui lòng nhập số tiền hợp lệ (> 0).');
            return;
        }
        if (!txDate) {
            alert('Vui lòng chọn ngày hạch toán.');
            return;
        }

        const selectedCat = categories.find(c => c.id === txCategoryId);
        const categoryName =
            selectedCat?.name ||
            (txType === 'INCOME' ? 'Thu nhập khác' : txCostType === 'FIXED' ? 'Định phí khác' : 'Biến phí khác');

        setTxSaving(true);
        try {
            await saveFinancialTransaction(
                {
                    id: editingTxId || undefined,
                    transaction_date: txDate,
                    type: txType,
                    cost_type: txType === 'INCOME' ? null : txCostType,
                    category_id: txCategoryId || null,
                    category_name: categoryName,
                    amount: Number(txAmount),
                    payment_method: txPaymentMethod,
                    fund_source: txFundSource,
                    description: txDescription || categoryName,
                },
                profile.id,
                profile.full_name || 'Admin'
            );
            setShowTxModal(false);
            await loadAllData();
        } catch (err: any) {
            alert('Lỗi lưu bút toán: ' + (err.message || 'Không xác định'));
        } finally {
            setTxSaving(false);
        }
    }

    async function handleDeleteTx(tx: FinancialTransaction) {
        if (!isAdmin) return;
        if (!confirm(`Xóa bút toán "${tx.category_name} — ${fmt(tx.amount)}" ngày ${fmtDate(tx.transaction_date)}?`)) {
            return;
        }
        try {
            await deleteFinancialTransaction(tx.id, profile?.id);
            await loadAllData();
        } catch (err: any) {
            alert('Lỗi xóa bút toán: ' + (err.message || 'Không xác định'));
        }
    }

    // --- HANDLERS ĐỊNH PHÍ ---
    async function handleApplyFixedCosts(e: React.FormEvent) {
        e.preventDefault();
        if (!isAdmin || !profile) return;

        const targetFromMonth = applyScope === 'CURRENT_MONTH' ? applySingleMonth : applyFromMonth;
        const targetToMonth = applyScope === 'CURRENT_MONTH' ? applySingleMonth : applyToMonth;
        if (!targetFromMonth || !targetToMonth || targetFromMonth > targetToMonth) {
            alert('Khoảng thời gian chọn không hợp lệ!');
            return;
        }

        const chosenTemplates = templates.filter(t => selectedTemplateIds[t.id]);
        if (chosenTemplates.length === 0) {
            alert('Vui lòng chọn ít nhất 1 khoản định phí.');
            return;
        }

        const items = chosenTemplates.map(tpl => {
            const cat = categories.find(c => c.id === tpl.category_id);
            return {
                template: tpl,
                category_name: cat?.name || tpl.name,
                amount: Number(overrideAmounts[tpl.id] ?? tpl.default_amount) || 0,
            };
        });

        if (items.every(i => i.amount <= 0)) {
            alert('Vui lòng nhập số tiền > 0 cho ít nhất 1 khoản định phí.');
            return;
        }

        setApplyingFixed(true);
        try {
            for (const item of items) {
                if (item.amount > 0 && item.amount !== item.template.default_amount) {
                    await saveFixedCostTemplate({ ...item.template, default_amount: item.amount }, profile.id);
                }
            }
            const res = await applyFixedCostsForPeriod({
                fromMonth: targetFromMonth,
                toMonth: targetToMonth,
                items,
                duplicateMode,
                userId: profile.id,
                userName: profile.full_name || 'Admin',
            });
            alert(
                `✅ Đã hạch toán Định phí (${targetFromMonth} → ${targetToMonth}):\n` +
                `• Tạo mới: ${res.createdCount}\n• Cập nhật: ${res.updatedCount}\n• Bỏ qua: ${res.skippedCount}`
            );
            setShowFixedModal(false);
            await loadAllData();
        } catch (err: any) {
            alert('Lỗi áp dụng định phí: ' + (err.message || 'Không xác định'));
        } finally {
            setApplyingFixed(false);
        }
    }

    async function handleSaveTemplate(e: React.FormEvent) {
        e.preventDefault();
        if (!isAdmin || !tplName.trim()) return;
        setTplSaving(true);
        try {
            const saved = await saveFixedCostTemplate(
                {
                    id: editingTplId || undefined,
                    name: tplName.trim(),
                    category_id: tplCategoryId,
                    default_amount: Number(tplAmount) || 0,
                    default_payment_method: tplPaymentMethod,
                    day_of_month: tplDayOfMonth,
                    note: tplNote.trim() || null,
                    is_active: true,
                },
                profile?.id
            );
            setOverrideAmounts(prev => ({ ...prev, [saved.id]: saved.default_amount }));
            setSelectedTemplateIds(prev => ({ ...prev, [saved.id]: true }));
            setEditingTplId(null);
            setTplName('');
            setTplAmount('');
            setTplNote('');
            await loadAllData();
        } catch (err: any) {
            alert('Lỗi lưu mẫu định phí: ' + (err.message || 'Không xác định'));
        } finally {
            setTplSaving(false);
        }
    }

    async function handleDeleteTemplate(id: string) {
        if (!isAdmin) return;
        if (!confirm('Xóa khoản định phí mẫu này?')) return;
        try {
            await deleteFixedCostTemplate(id, profile?.id);
            await loadAllData();
        } catch (err: any) {
            alert('Lỗi xóa mẫu định phí: ' + (err.message || 'Không xác định'));
        }
    }

    async function handleSaveNewCategory(e: React.FormEvent) {
        e.preventDefault();
        if (!isAdmin || !newCatName.trim()) return;
        setCatSaving(true);
        try {
            await saveFinancialCategory(
                {
                    name: newCatName.trim(),
                    type: newCatType,
                    cost_type: newCatType === 'INCOME' ? null : newCatCostType,
                    description: newCatDesc.trim() || null,
                },
                profile?.id
            );
            setNewCatName('');
            setNewCatDesc('');
            await loadAllData();
        } catch (err: any) {
            alert('Lỗi lưu danh mục: ' + (err.message || 'Không xác định'));
        } finally {
            setCatSaving(false);
        }
    }

    // --- EXPORT EXCEL ---
    function handleExportExcel() {
        if (!report || !canExport) return;
        exportBusinessReportExcel({
            report,
            prevReport,
            bizName: bizInfo.name,
            userRole: profile?.role,
            canViewPhone: showPhone,
        });
    }

    function openDailyMatrixModal() {
        setMatrixFeedback(null);
        setShowDailyMatrixModal(true);
    }

    async function handleExportDailyMatrix(e: React.FormEvent) {
        e.preventDefault();
        if (!canExport || matrixExporting) return;
        if (!matrixFromMonth || !matrixToMonth) {
            setMatrixFeedback({ type: 'error', text: 'Vui lòng chọn đầy đủ khoảng tháng cần xuất.' });
            return;
        }
        if (!matrixIncludeRevenue && !matrixIncludeQty) {
            setMatrixFeedback({ type: 'error', text: 'Vui lòng chọn ít nhất 1 chỉ tiêu (Doanh thu hoặc Số lượng).' });
            return;
        }

        const metric: DailyMatrixMetric =
            matrixIncludeRevenue && matrixIncludeQty
                ? 'BOTH'
                : matrixIncludeRevenue
                  ? 'REVENUE'
                  : 'QUANTITY';

        setMatrixExporting(true);
        setMatrixFeedback(null);
        try {
            const res = await exportDailySwimmingMatrixExcel({
                fromMonth: matrixFromMonth,
                toMonth: matrixToMonth,
                metric,
                bizName: bizInfo.name,
            });
            const extraNote =
                res.otherTicketTypes.length > 0
                    ? ` (Có ${res.otherTicketTypes.length} loại vé xếp vào "Dịch vụ bơi khác": ${res.otherTicketTypes.join(', ')})`
                    : '';
            setMatrixFeedback({
                type: 'success',
                text: `Đã xuất ${res.monthCount} sheet (${res.ticketCount} vé/gói, tổng ${fmt(res.totalRevenue)}) — ${res.fileName}${extraNote}`,
            });
        } catch (err: any) {
            setMatrixFeedback({
                type: 'error',
                text: 'Lỗi xuất Excel theo ngày: ' + (err?.message || 'Không xác định'),
            });
        } finally {
            setMatrixExporting(false);
        }
    }

    // --- PRINT A4 ---
    function handlePrintA4() {
        if (!report || !canExport) return;
        const printDate = new Date().toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
        const taxLabel = report.taxConfig.basis === 'REVENUE' ? 'Thuế khoán (% Tổng thu)' : 'Thuế TNDN (% LN trước thuế)';

        const expenseRowsHtml = showExpenses
            ? `
                <tr style="font-weight:700;background:#fff7ed;"><td>V. GIÁ VỐN & BIẾN PHÍ HOẠT ĐỘNG</td><td style="text-align:right">-${fmt(report.totalVariableCost)}</td><td style="text-align:right">${report.totalIncome > 0 ? ((report.totalVariableCost / report.totalIncome) * 100).toFixed(1) + '%' : '—'}</td></tr>
                ${report.autoRetailCogs > 0 ? `<tr><td style="padding-left:24px;">• Giá vốn hàng bán lẻ POS</td><td style="text-align:right">-${fmt(report.autoRetailCogs)}</td><td style="text-align:right">Tự động</td></tr>` : ''}
                ${report.autoCoachTotal > 0 ? `<tr><td style="padding-left:24px;">• Thù lao Huấn luyện viên (HLV)</td><td style="text-align:right">-${fmt(report.autoCoachTotal)}</td><td style="text-align:right">Chấm công</td></tr>` : ''}
                ${report.shiftExpensesTotal > 0 ? `<tr><td style="padding-left:24px;">• Phiếu chi tiền mặt tại quầy</td><td style="text-align:right">-${fmt(report.shiftExpensesTotal)}</td><td style="text-align:right">${report.shiftExpenseDetails.length} phiếu</td></tr>` : ''}
                ${Object.entries(report.variableByCat).map(([k, v]) => `<tr><td style="padding-left:24px;">• ${k}</td><td style="text-align:right">-${fmt(v)}</td><td style="text-align:right">Biến phí</td></tr>`).join('')}
                <tr style="font-weight:700;"><td>VI. LỢI NHUẬN GỘP / SỐ DƯ ĐẢM PHÍ (A - V)</td><td style="text-align:right">${fmt(report.grossProfit)}</td><td style="text-align:right">Biên ${report.grossMarginPct.toFixed(1)}%</td></tr>
                <tr style="font-weight:700;background:#fef2f2;"><td>VII. CHI PHÍ CỐ ĐỊNH (ĐỊNH PHÍ)</td><td style="text-align:right">-${fmt(report.totalFixedCost)}</td><td style="text-align:right">${report.totalIncome > 0 ? ((report.totalFixedCost / report.totalIncome) * 100).toFixed(1) + '%' : '—'}</td></tr>
                ${Object.entries(report.fixedByCat).map(([k, v]) => `<tr><td style="padding-left:24px;">• ${k}</td><td style="text-align:right">-${fmt(v)}</td><td style="text-align:right">Định phí</td></tr>`).join('')}
                <tr style="font-weight:700;"><td>TỔNG CHI PHÍ HOẠT ĐỘNG (C = V + VII)</td><td style="text-align:right">-${fmt(report.totalExpenses)}</td><td style="text-align:right">${report.totalIncome > 0 ? ((report.totalExpenses / report.totalIncome) * 100).toFixed(1) + '%' : '—'}</td></tr>
                <tr style="font-weight:700;"><td>VIII. LỢI NHUẬN TRƯỚC THUẾ (EBT = A - C)</td><td style="text-align:right">${fmt(report.ebt)}</td><td style="text-align:right">${report.ebtMarginPct.toFixed(1)}%</td></tr>
                <tr><td>IX. THUẾ ƯỚC TÍNH (${report.taxConfig.ratePct}% — ${taxLabel})</td><td style="text-align:right">-${fmt(report.estimatedTax)}</td><td style="text-align:right">${report.taxConfig.ratePct}%</td></tr>
                <tr class="total-row"><td>X. LỢI NHUẬN RÒNG SAU THUẾ (EAT)</td><td style="text-align:right">${fmt(report.eat)}</td><td style="text-align:right">Tỷ suất ${report.eatMarginPct.toFixed(1)}%</td></tr>
            `
            : '';

        const tableHtml = `
            <div style="margin-bottom:14px;text-align:center;font-size:13px;">
                <strong>Kỳ báo cáo:</strong> ${report.bounds.label} (${fmtDate(report.bounds.from)} — ${fmtDate(report.bounds.to)})
            </div>
            <table>
                <thead>
                    <tr>
                        <th style="width:55%;">CHỈ TIÊU</th>
                        <th style="width:25%;text-align:right;">SỐ TIỀN (VNĐ)</th>
                        <th style="width:20%;text-align:right;">TỶ TRỌNG / CHI TIẾT</th>
                    </tr>
                </thead>
                <tbody>
                    <tr style="font-weight:700;background:#f8fafc;"><td>I. DOANH THU BÁN HÀNG & DỊCH VỤ (GỘP)</td><td style="text-align:right">${fmt(report.grossSalesTotal)}</td><td style="text-align:right">Trước KM</td></tr>
                    <tr><td style="padding-left:24px;">1.1. Vé bơi lẻ (Vé lượt)</td><td style="text-align:right">${fmt(report.revDailyPool)}</td><td style="text-align:right">${report.countDailyPool} vé</td></tr>
                    <tr><td style="padding-left:24px;">1.2. Vé tháng & Vé nhiều buổi</td><td style="text-align:right">${fmt(report.revMultiMonthlyPool)}</td><td style="text-align:right">${report.countMultiMonthlyPool} gói</td></tr>
                    <tr><td style="padding-left:24px;">1.3. Khóa học bơi (Nhóm & Kèm)</td><td style="text-align:right">${fmt(report.revLessonPool)}</td><td style="text-align:right">${report.countLessonPool} gói</td></tr>
                    <tr><td style="padding-left:24px;">1.4. Đào tạo & Vé Bóng rổ</td><td style="text-align:right">${fmt(report.revBasketball)}</td><td style="text-align:right">${report.countBasketball} gói/vé</td></tr>
                    <tr><td style="padding-left:24px;">1.5. Bán lẻ sản phẩm POS</td><td style="text-align:right">${fmt(report.revRetail)}</td><td style="text-align:right">${report.countRetailQty} món</td></tr>
                    <tr><td>II. GIẢM TRỪ DOANH THU (CHIẾT KHẤU KM / VOUCHER)</td><td style="text-align:right">-${fmt(report.promoDiscountTotal)}</td><td style="text-align:right">Hủy: ${report.cancelledTicketsCount} vé</td></tr>
                    <tr style="font-weight:700;"><td>III. DOANH THU THUẦN BÁN HÀNG (I - II)</td><td style="text-align:right">${fmt(report.netSalesTotal)}</td><td style="text-align:right">${report.totalIncome > 0 ? ((report.netSalesTotal / report.totalIncome) * 100).toFixed(1) + '%' : '—'}</td></tr>
                    <tr style="font-weight:700;background:#f8fafc;"><td>IV. THU NHẬP HOẠT ĐỘNG KHÁC</td><td style="text-align:right">${fmt(report.totalOtherIncome)}</td><td style="text-align:right">${report.totalIncome > 0 ? ((report.totalOtherIncome / report.totalIncome) * 100).toFixed(1) + '%' : '—'}</td></tr>
                    ${Object.entries(report.otherIncomeByCat).map(([k, v]) => `<tr><td style="padding-left:24px;">• ${k}</td><td style="text-align:right">${fmt(v)}</td><td style="text-align:right">Thu khác</td></tr>`).join('')}
                    <tr class="total-row"><td>TỔNG DOANH THU & THU NHẬP THUẦN (A = III + IV)</td><td style="text-align:right">${fmt(report.totalIncome)}</td><td style="text-align:right">100%</td></tr>
                    ${expenseRowsHtml}
                </tbody>
            </table>
        `;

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
            return;
        }

        const title = showExpenses ? 'BÁO CÁO KẾT QUẢ HOẠT ĐỘNG KINH DOANH' : 'BÁO CÁO TỔNG HỢP DOANH THU';
        win.document.open();
        win.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${title}</title>
        <style>
            @page { size: A4 landscape; margin: 10mm; }
            * { margin: 0; padding: 0; box-sizing: border-box; }
            body { font-family: 'Times New Roman', Times, serif; font-size: 13px; color: #000; padding: 18px; }
            .header { display: flex; align-items: center; margin-bottom: 18px; border-bottom: 2px solid #333; padding-bottom: 10px; }
            .header img { max-height: 56px; margin-right: 16px; object-fit: contain; }
            .header-info h1 { font-size: 18px; text-transform: uppercase; margin-bottom: 4px; }
            .header-info p { margin: 2px 0; font-size: 12px; }
            .report-title { text-align: center; margin-bottom: 14px; }
            .report-title h2 { font-size: 19px; margin-bottom: 4px; text-transform: uppercase; }
            .subtitle { font-size: 12px; color: #555; font-style: italic; }
            table { width: 100%; border-collapse: collapse; margin-top: 8px; }
            th, td { border: 1px solid #999; padding: 6px 8px; text-align: left; font-size: 12px; }
            th { background: #f0f0f0; font-weight: 700; }
            .total-row { font-weight: 900; background: #e8f5e9; }
            .sig { display: flex; justify-content: space-between; margin-top: 32px; padding: 0 24px; page-break-inside: avoid; }
        </style></head><body>
            <div class="header">
                ${bizInfo.logo ? `<img src="${bizInfo.logo}" alt="Logo" />` : ''}
                <div class="header-info">
                    <h1>${bizInfo.name}</h1>
                    ${bizInfo.address ? `<p>Địa chỉ: ${bizInfo.address}</p>` : ''}
                    ${bizInfo.phone ? `<p>Hotline: ${bizInfo.phone}</p>` : ''}
                </div>
            </div>
            <div class="report-title">
                <h2>${title}</h2>
                <p class="subtitle">Ngày in: ${printDate}</p>
            </div>
            ${tableHtml}
            <div class="sig">
                <div style="text-align:center;min-width:160px;"><strong>Người lập</strong><div style="font-size:10px;font-style:italic;color:#666;">(Ký và ghi rõ họ tên)</div><div style="height:56px;"></div></div>
                <div style="text-align:center;min-width:160px;"><strong>Kế toán</strong><div style="font-size:10px;font-style:italic;color:#666;">(Ký và ghi rõ họ tên)</div><div style="height:56px;"></div></div>
                <div style="text-align:center;min-width:160px;"><strong>Quản lý</strong><div style="font-size:10px;font-style:italic;color:#666;">(Ký và ghi rõ họ tên)</div><div style="height:56px;"></div></div>
            </div>
        </body></html>`);
        win.document.close();
        setTimeout(() => {
            win.focus();
            win.print();
            setTimeout(() => document.body.removeChild(iframe), 500);
        }, 300);
    }

    // Dữ liệu biểu đồ
    const trendChartData = useMemo(() => {
        if (!report) return [];
        return report.matrixPoints.map(pt =>
            showExpenses
                ? {
                    name: pt.label,
                    'Tổng Thu': pt.totalIncome,
                    'Biến phí': pt.totalVariableCost,
                    'Định phí': pt.fixedCost,
                    'Lợi nhuận sau thuế': pt.eat,
                }
                : {
                    name: pt.label,
                    'Doanh thu thuần': pt.netSales,
                    'Thu khác': pt.otherIncome,
                }
        );
    }, [report, showExpenses]);

    const revenuePieData = useMemo(() => {
        if (!report) return [];
        const arr = [
            { name: 'Vé bơi lẻ', value: report.revDailyPool, color: '#f59e0b' },
            { name: 'Vé tháng & Nhiều buổi', value: report.revMultiMonthlyPool, color: '#3b82f6' },
            { name: 'Khóa học bơi', value: report.revLessonPool, color: '#ec4899' },
            { name: 'Bóng rổ', value: report.revBasketball, color: '#f97316' },
            { name: 'Bán lẻ POS', value: report.revRetail, color: '#8b5cf6' },
            { name: 'Thu nhập khác', value: report.totalOtherIncome, color: '#10b981' },
        ];
        return arr.filter(x => x.value > 0);
    }, [report]);

    const expensePieData = useMemo(() => {
        if (!report || !showExpenses) return [];
        const items: { name: string; value: number; color: string }[] = [];
        const palette = ['#ef4444', '#f59e0b', '#6366f1', '#14b8a6', '#ec4899', '#84cc16', '#64748b'];
        const rawList: [string, number][] = [];
        if (report.autoCoachTotal > 0) rawList.push(['Lương HLV', report.autoCoachTotal]);
        if (report.autoRetailCogs > 0) rawList.push(['Giá vốn POS', report.autoRetailCogs]);
        if (report.shiftExpensesTotal > 0) rawList.push(['Chi tiền mặt quầy', report.shiftExpensesTotal]);
        for (const [k, v] of Object.entries(report.fixedByCat)) rawList.push([`[ĐP] ${k}`, v]);
        for (const [k, v] of Object.entries(report.variableByCat)) rawList.push([`[BP] ${k}`, v]);

        rawList.sort((a, b) => b[1] - a[1]);
        const top = rawList.slice(0, 6);
        const others = rawList.slice(6).reduce((s, x) => s + x[1], 0);
        top.forEach(([name, value], i) => {
            if (value > 0) items.push({ name, value, color: palette[i % palette.length] });
        });
        if (others > 0) items.push({ name: 'Chi phí khác', value: others, color: '#94a3b8' });
        return items;
    }, [report, showExpenses]);

    const ledgerTransactions = useMemo(() => {
        if (!rawCurrent) return [];
        return rawCurrent.finTransactions.filter(tx => {
            if (!showExpenses && tx.type === 'EXPENSE') return false;
            if (txFilter === 'INCOME' && tx.type !== 'INCOME') return false;
            if (txFilter === 'FIXED' && !(tx.type === 'EXPENSE' && tx.cost_type === 'FIXED')) return false;
            if (txFilter === 'VARIABLE' && !(tx.type === 'EXPENSE' && tx.cost_type === 'VARIABLE')) return false;
            if (txSearch.trim()) {
                const q = txSearch.toLowerCase();
                return (
                    tx.category_name.toLowerCase().includes(q) ||
                    tx.description.toLowerCase().includes(q) ||
                    tx.transaction_date.includes(q)
                );
            }
            return true;
        });
    }, [rawCurrent, showExpenses, txFilter, txSearch]);

    const netCashflowTotal = useMemo(() => {
        if (!report) return 0;
        return report.paymentChannels.reduce((s, ch) => s + ch.netCashflow, 0);
    }, [report]);

    if (!canViewPage) {
        return (
            <div className="page-container">
                <div className="alert alert-error">
                    🔒 Bạn chưa được cấp quyền xem Báo cáo Kết quả Hoạt động Kinh doanh. Vui lòng liên hệ Quản trị viên (ADMIN).
                </div>
            </div>
        );
    }

    const filteredModalCategories = categories.filter(
        c => c.is_active && c.type === txType && (txType === 'INCOME' || c.cost_type === txCostType)
    );

    function handleSelectPeriodMode(nextMode: ReportPeriodMode) {
        setPeriodMode(nextMode);
        if (nextMode !== 'MONTH_RANGE' && nextMode !== 'DATE_RANGE') {
            setAppliedFilter(prev => ({ ...prev, mode: nextMode }));
        }
    }

    function applyMonthRange() {
        if (!draftFromMonth) {
            fromMonthRef.current?.focus();
            return;
        }
        if (!draftToMonth) {
            toMonthRef.current?.focus();
            return;
        }
        const f = draftFromMonth <= draftToMonth ? draftFromMonth : draftToMonth;
        const t = draftFromMonth <= draftToMonth ? draftToMonth : draftFromMonth;
        setDraftFromMonth(f);
        setDraftToMonth(t);
        setAppliedFilter(prev => ({ ...prev, mode: 'MONTH_RANGE', fromMonth: f, toMonth: t }));
    }

    function applyDateRange() {
        if (!draftFromDate) {
            fromDateRef.current?.focus();
            return;
        }
        if (!draftToDate) {
            toDateRef.current?.focus();
            return;
        }
        const f = draftFromDate <= draftToDate ? draftFromDate : draftToDate;
        const t = draftFromDate <= draftToDate ? draftToDate : draftFromDate;
        setDraftFromDate(f);
        setDraftToDate(t);
        setAppliedFilter(prev => ({ ...prev, mode: 'DATE_RANGE', fromDate: f, toDate: t }));
    }

    const detailTabs: { key: DetailTab; label: string; icon: string }[] = [
        { key: 'PNL', label: showExpenses ? 'Bảng KQKD & Ma trận kỳ' : 'Tổng hợp Doanh thu & Ma trận kỳ', icon: '📑' },
        { key: 'REVENUE_DETAIL', label: 'Chi tiết Doanh thu & POS', icon: '💰' },
        ...(showExpenses ? [{ key: 'EXPENSES_DETAIL' as DetailTab, label: 'Chi phí, Phiếu chi & Lương HLV', icon: '🧾' }] : []),
        { key: 'CASHFLOW_OPERATIONS', label: 'Dòng tiền & Gói trả trước', icon: '🏦' },
    ];

    return (
        <div className="page-container">
            <PageHeader
                title={showExpenses ? 'Kết Quả Hoạt Động Kinh Doanh (P&L)' : 'Báo Cáo Tổng Quan & Chi Tiết Doanh Thu'}
                subtitle={`Kỳ đang xem: ${bounds.label}${comparePrev && prevBounds ? ` · So sánh với ${prevBounds.label}` : ''}`}
                badge={
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                        {!showExpenses && (
                            <Badge variant="amber">Chế độ Doanh thu (Ẩn chi phí)</Badge>
                        )}
                        {singleMonthKey && showExpenses && (
                            <Badge variant={isSingleMonthClosed ? 'red' : 'green'}>
                                {isSingleMonthClosed ? `🔒 Đã khóa sổ ${singleMonthKey}` : `🔓 Sổ ${singleMonthKey} đang mở`}
                            </Badge>
                        )}
                    </div>
                }
                actions={
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                        {isAdmin && singleMonthKey && (
                            <button
                                type="button"
                                className={`btn ${isSingleMonthClosed ? 'btn-outline' : 'btn-ghost'} btn-sm`}
                                onClick={handleToggleAccountingMonth}
                                disabled={togglingLock}
                            >
                                {isSingleMonthClosed ? '🔓 Mở sổ tháng' : '🔒 Khóa sổ tháng'}
                            </button>
                        )}
                        {canExport && (
                            <>
                                <button type="button" className="btn btn-outline btn-sm" onClick={handlePrintA4} disabled={loading || !report}>
                                    🖨️ In A4
                                </button>
                                <button type="button" className="btn btn-outline btn-sm" onClick={openDailyMatrixModal}>
                                    📅 Xuất theo ngày (Từng tháng)
                                </button>
                                <button type="button" className="btn btn-primary btn-sm" onClick={handleExportExcel} disabled={loading || !report}>
                                    📊 Xuất Excel (.xlsx)
                                </button>
                            </>
                        )}
                    </div>
                }
            />

            {/* THANH LỌC KỲ & THAO TÁC HẠCH TOÁN ADMIN */}
            <div className="dashboard-content-card" style={{ marginBottom: '20px', padding: '14px 16px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                        {
                            (
                                [
                                    { key: 'TODAY', label: 'Hôm nay' },
                                    { key: 'THIS_MONTH', label: 'Tháng này' },
                                    { key: 'LAST_MONTH', label: 'Tháng trước' },
                                    { key: 'THIS_QUARTER', label: 'Quý này' },
                                    { key: 'THIS_YEAR', label: 'Năm nay' },
                                    { key: 'MONTH_RANGE', label: 'Khoảng tháng' },
                                    { key: 'DATE_RANGE', label: 'Khoảng ngày' },
                                ] as { key: ReportPeriodMode; label: string }[]
                            ).map(item => (
                                <button
                                    key={item.key}
                                    type="button"
                                    className={`btn ${periodMode === item.key ? 'btn-primary' : 'btn-ghost'} btn-sm`}
                                    onClick={() => handleSelectPeriodMode(item.key)}
                                >
                                    {item.label}
                                </button>
                            ))
                        }

                        {periodMode === 'MONTH_RANGE' && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <input
                                    ref={fromMonthRef}
                                    type="month"
                                    className="ui-date-input"
                                    value={draftFromMonth}
                                    onChange={e => setDraftFromMonth(e.target.value)}
                                    onKeyDown={e => {
                                        if (e.key === 'Enter') {
                                            e.preventDefault();
                                            applyMonthRange();
                                        }
                                    }}
                                />
                                <span style={{ color: 'var(--text-secondary)' }}>→</span>
                                <input
                                    ref={toMonthRef}
                                    type="month"
                                    className="ui-date-input"
                                    value={draftToMonth}
                                    onChange={e => setDraftToMonth(e.target.value)}
                                    onKeyDown={e => {
                                        if (e.key === 'Enter') {
                                            e.preventDefault();
                                            applyMonthRange();
                                        }
                                    }}
                                />
                                <button
                                    type="button"
                                    className={`btn btn-sm ${draftFromMonth && draftToMonth && (appliedFilter.mode !== 'MONTH_RANGE' || draftFromMonth !== appliedFilter.fromMonth || draftToMonth !== appliedFilter.toMonth) ? 'btn-primary' : 'btn-outline'}`}
                                    onClick={applyMonthRange}
                                    title="Chọn xong khoảng tháng và nhấn Enter để tải dữ liệu"
                                >
                                    Áp dụng ↵
                                </button>
                            </div>
                        )}

                        {periodMode === 'DATE_RANGE' && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <input
                                    ref={fromDateRef}
                                    type="date"
                                    className="ui-date-input"
                                    value={draftFromDate}
                                    onChange={e => setDraftFromDate(e.target.value)}
                                    onKeyDown={e => {
                                        if (e.key === 'Enter') {
                                            e.preventDefault();
                                            applyDateRange();
                                        }
                                    }}
                                />
                                <span style={{ color: 'var(--text-secondary)' }}>→</span>
                                <input
                                    ref={toDateRef}
                                    type="date"
                                    className="ui-date-input"
                                    value={draftToDate}
                                    onChange={e => setDraftToDate(e.target.value)}
                                    onKeyDown={e => {
                                        if (e.key === 'Enter') {
                                            e.preventDefault();
                                            applyDateRange();
                                        }
                                    }}
                                />
                                <button
                                    type="button"
                                    className={`btn btn-sm ${draftFromDate && draftToDate && (appliedFilter.mode !== 'DATE_RANGE' || draftFromDate !== appliedFilter.fromDate || draftToDate !== appliedFilter.toDate) ? 'btn-primary' : 'btn-outline'}`}
                                    onClick={applyDateRange}
                                    title="Chọn xong khoảng ngày và nhấn Enter để tải dữ liệu"
                                >
                                    Áp dụng ↵
                                </button>
                            </div>
                        )}
                    </div>

                    <div style={{ display: 'flex', gap: '14px', flexWrap: 'wrap', alignItems: 'center', fontSize: '13px' }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', userSelect: 'none' }}>
                            <input type="checkbox" checked={comparePrev} onChange={e => setComparePrev(e.target.checked)} />
                            <span>So sánh kỳ trước</span>
                        </label>
                        {showExpenses && (
                            <>
                                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', userSelect: 'none' }}>
                                    <input type="checkbox" checked={includeAutoRetailCogs} onChange={e => setIncludeAutoRetailCogs(e.target.checked)} />
                                    <span>Gộp Giá vốn POS</span>
                                </label>
                                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', userSelect: 'none' }}>
                                    <input type="checkbox" checked={includeCoachPayroll} onChange={e => setIncludeCoachPayroll(e.target.checked)} />
                                    <span>Gộp Lương HLV</span>
                                </label>
                                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', userSelect: 'none' }}>
                                    <input type="checkbox" checked={includeShiftExpenses} onChange={e => setIncludeShiftExpenses(e.target.checked)} />
                                    <span>Gộp Phiếu chi quầy</span>
                                </label>
                            </>
                        )}
                    </div>
                </div>

                {isAdmin && (
                    <div
                        style={{
                            marginTop: '12px',
                            paddingTop: '12px',
                            borderTop: '1px solid var(--border-color)',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            flexWrap: 'wrap',
                            gap: '8px',
                        }}
                    >
                        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                            <button type="button" className="btn btn-sm" style={{ background: '#10b981', color: '#fff', border: 'none' }} onClick={() => openCreateTransactionModal('INCOME', null)}>
                                ➕ Thêm Thu Khác
                            </button>
                            {showExpenses && (
                                <>
                                    <button type="button" className="btn btn-sm" style={{ background: '#f59e0b', color: '#fff', border: 'none' }} onClick={() => openCreateTransactionModal('EXPENSE', 'VARIABLE')}>
                                        ➖ Thêm Biến Phí
                                    </button>
                                    <button type="button" className="btn btn-sm" style={{ background: '#ef4444', color: '#fff', border: 'none' }} onClick={() => openCreateTransactionModal('EXPENSE', 'FIXED')}>
                                        🏢 Thêm Định Phí Lẻ
                                    </button>
                                    <button
                                        type="button"
                                        className="btn btn-sm"
                                        style={{ background: '#3b82f6', color: '#fff', border: 'none' }}
                                        onClick={() => {
                                            setFixedModalTab('APPLY');
                                            setShowFixedModal(true);
                                        }}
                                    >
                                        📅 Định Phí Hàng Tháng
                                    </button>
                                </>
                            )}
                            <button type="button" className="btn btn-outline btn-sm" onClick={() => setShowCatModal(true)}>
                                🏷️ Danh mục Thu/Chi
                            </button>
                        </div>

                        {showExpenses && (
                            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowMinimumGuide(!showMinimumGuide)}>
                                💡 {showMinimumGuide ? 'Ẩn gợi ý chi phí tối thiểu' : 'Gợi ý hạng mục chi phí hồ bơi'}
                            </button>
                        )}
                    </div>
                )}
            </div>

            {/* GỢI Ý CHI PHÍ TỐI THIỂU (ADMIN) */}
            {isAdmin && showExpenses && showMinimumGuide && (
                <div className="dashboard-content-card" style={{ marginBottom: '20px', background: 'var(--bg-subtle)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                        <h3 style={{ margin: 0, fontSize: '15px' }}>💡 Gợi Ý Hạng Mục Thu/Chi Chuẩn Cho Hồ Bơi (Bấm để lập phiếu nhanh)</h3>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowMinimumGuide(false)}>✕ Đóng</button>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '14px' }}>
                        <div style={{ background: 'var(--bg-card)', padding: '14px', borderRadius: '10px', border: '1px solid var(--border-color)' }}>
                            <div style={{ fontWeight: 700, color: 'var(--accent-red)', marginBottom: '8px', fontSize: '13px' }}>🏢 1. ĐỊNH PHÍ HÀNG THÁNG</div>
                            <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '12.5px', lineHeight: 1.7 }}>
                                {categories.filter(c => c.type === 'EXPENSE' && c.cost_type === 'FIXED').map(c => (
                                    <li key={c.id}>
                                        <button type="button" onClick={() => openCreateTransactionModal('EXPENSE', 'FIXED', c.id)} style={{ background: 'none', border: 'none', padding: 0, color: 'var(--text-primary)', cursor: 'pointer', textAlign: 'left', fontWeight: 600, textDecoration: 'underline' }}>
                                            {c.name}
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        </div>
                        <div style={{ background: 'var(--bg-card)', padding: '14px', borderRadius: '10px', border: '1px solid var(--border-color)' }}>
                            <div style={{ fontWeight: 700, color: 'var(--accent-orange)', marginBottom: '8px', fontSize: '13px' }}>⚡ 2. BIẾN PHÍ VẬN HÀNH</div>
                            <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '12.5px', lineHeight: 1.7 }}>
                                {categories.filter(c => c.type === 'EXPENSE' && c.cost_type === 'VARIABLE').map(c => (
                                    <li key={c.id}>
                                        <button type="button" onClick={() => openCreateTransactionModal('EXPENSE', 'VARIABLE', c.id)} style={{ background: 'none', border: 'none', padding: 0, color: 'var(--text-primary)', cursor: 'pointer', textAlign: 'left', fontWeight: 600, textDecoration: 'underline' }}>
                                            {c.name}
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        </div>
                        <div style={{ background: 'var(--bg-card)', padding: '14px', borderRadius: '10px', border: '1px solid var(--border-color)' }}>
                            <div style={{ fontWeight: 700, color: 'var(--accent-green)', marginBottom: '8px', fontSize: '13px' }}>💰 3. THU NHẬP KHÁC</div>
                            <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '12.5px', lineHeight: 1.7 }}>
                                {categories.filter(c => c.type === 'INCOME').map(c => (
                                    <li key={c.id}>
                                        <button type="button" onClick={() => openCreateTransactionModal('INCOME', null, c.id)} style={{ background: 'none', border: 'none', padding: 0, color: 'var(--text-primary)', cursor: 'pointer', textAlign: 'left', fontWeight: 600, textDecoration: 'underline' }}>
                                            {c.name}
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    </div>
                </div>
            )}

            {loading || !report ? (
                <div className="page-loading">Đang tổng hợp dữ liệu Báo cáo Kinh doanh...</div>
            ) : (
                <>
                    {report.warnings.length > 0 && (
                        <div className="alert alert-error" style={{ marginBottom: '16px' }}>
                            ⚠️ Một số nguồn dữ liệu tải chưa đầy đủ: {report.warnings.join(' · ')}
                        </div>
                    )}
                    {/* =========================================================
                        PHÂN HỆ 1: TỔNG QUAN ĐIỀU HÀNH (EXECUTIVE OVERVIEW)
                       ========================================================= */}
                    <div className="stats-grid" style={{ marginBottom: '20px' }}>
                        <StatCard
                            label="Tổng Doanh Thu & Thu Nhập Thuần"
                            value={fmt(report.totalIncome)}
                            tone="green"
                            icon="💰"
                            subtext={
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                                    <span>Bán hàng: {fmt(report.netSalesTotal)} · Thu khác: {fmt(report.totalOtherIncome)}</span>
                                    <DeltaBadge curr={report.totalIncome} prev={prevReport?.totalIncome} />
                                </div>
                            }
                        />

                        {showExpenses ? (
                            <>
                                <StatCard
                                    label="Tổng Chi Phí Hoạt Động"
                                    value={`-${fmt(report.totalExpenses)}`}
                                    tone="red"
                                    icon="🧾"
                                    subtext={
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                                            <span>Định phí: {fmt(report.totalFixedCost)} · Biến phí: {fmt(report.totalVariableCost)}</span>
                                            <DeltaBadge curr={report.totalExpenses} prev={prevReport?.totalExpenses} inverse />
                                        </div>
                                    }
                                />
                                <StatCard
                                    label="Lợi Nhuận Gộp (Số Dư Đảm Phí)"
                                    value={fmt(report.grossProfit)}
                                    tone="blue"
                                    icon="📈"
                                    subtext={
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                                            <span>Biên LN gộp: {report.grossMarginPct.toFixed(1)}%</span>
                                            <DeltaBadge curr={report.grossProfit} prev={prevReport?.grossProfit} />
                                        </div>
                                    }
                                />
                                <StatCard
                                    label={report.taxConfig.ratePct > 0 ? 'Lợi Nhuận Ròng Sau Thuế (EAT)' : 'Lợi Nhuận Ròng (EBT)'}
                                    value={`${report.eat >= 0 ? '+' : ''}${fmt(report.eat)}`}
                                    tone={report.eat >= 0 ? 'green' : 'red'}
                                    icon="🏆"
                                    subtext={
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                                            <span>Tỷ suất LN: {report.eatMarginPct.toFixed(1)}% {report.estimatedTax > 0 ? `(Thuế: ${fmt(report.estimatedTax)})` : ''}</span>
                                            <DeltaBadge curr={report.eat} prev={prevReport?.eat} />
                                        </div>
                                    }
                                />
                                <StatCard
                                    label="Điểm Hòa Vốn Ước Tính"
                                    value={report.breakEvenRevenue !== null ? fmt(report.breakEvenRevenue) : '—'}
                                    tone="amber"
                                    icon="⚖️"
                                    subtext={
                                        report.breakEvenProgressPct !== null
                                            ? `Đã đạt ${report.breakEvenProgressPct.toFixed(1)}% ngưỡng hòa vốn`
                                            : 'Cần biên LN gộp > 0 để tính hòa vốn'
                                    }
                                />
                                <StatCard
                                    label="Dòng Tiền Thực Thu Ròng"
                                    value={fmt(netCashflowTotal)}
                                    tone="purple"
                                    icon="🏦"
                                    subtext={`Lượt qua cổng: ${report.totalCheckins.toLocaleString('vi-VN')} lượt (${fmt(report.avgRevenuePerCheckin)}/lượt)`}
                                />
                            </>
                        ) : (
                            <>
                                <StatCard
                                    label="Doanh Thu Vé Lẻ & Gói Bơi"
                                    value={fmt(report.revDailyPool + report.revMultiMonthlyPool)}
                                    tone="blue"
                                    icon="🎫"
                                    subtext={`${report.countDailyPool} vé lẻ · ${report.countMultiMonthlyPool} gói tháng/lượt`}
                                />
                                <StatCard
                                    label="Đào Tạo (Bơi & Bóng Rổ)"
                                    value={fmt(report.revLessonPool + report.revBasketball)}
                                    tone="purple"
                                    icon="🏊"
                                    subtext={`${report.countLessonPool} gói bơi · ${report.countBasketball} bóng rổ`}
                                />
                                <StatCard
                                    label="Bán Lẻ Hàng Hóa (POS)"
                                    value={fmt(report.revRetail)}
                                    tone="amber"
                                    icon="🛒"
                                    subtext={`${report.countRetailQty} sản phẩm đã bán`}
                                />
                                <StatCard
                                    label="Giảm Trừ Khuyến Mãi / Hủy"
                                    value={`-${fmt(report.promoDiscountTotal)}`}
                                    tone="neutral"
                                    icon="🏷️"
                                    subtext={`Vé hủy: ${report.cancelledTicketsCount} vé (${fmt(report.cancelledTicketsValue)})`}
                                />
                                <StatCard
                                    label="Lượt Khách Qua Cổng"
                                    value={report.totalCheckins.toLocaleString('vi-VN')}
                                    tone="green"
                                    icon="🚪"
                                    subtext={`Bình quân: ${fmt(report.avgRevenuePerCheckin)} / lượt khách`}
                                />
                            </>
                        )}
                    </div>

                    {/* BIỂU ĐỒ TỔNG QUAN */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '20px', marginBottom: '24px' }}>
                        <div className="dashboard-content-card" style={{ gridColumn: '1 / -1' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
                                <h3 style={{ margin: 0, fontSize: '15.5px' }}>
                                    📈 {showExpenses ? 'Xu Hướng Doanh Thu — Chi Phí — Lợi Nhuận' : 'Xu Hướng Doanh Thu'} ({report.useMonthlyGranularity ? 'Theo Tháng' : 'Theo Ngày'})
                                </h3>
                                <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                                    Giai đoạn: {bounds.label}
                                </span>
                            </div>
                            <div style={{ width: '100%', height: 320 }}>
                                <ResponsiveContainer>
                                    <ComposedChart data={trendChartData} margin={{ top: 10, right: 20, left: 10, bottom: 5 }}>
                                        <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" vertical={false} />
                                        <XAxis dataKey="name" stroke="var(--text-secondary)" fontSize={12} />
                                        <YAxis
                                            stroke="var(--text-secondary)"
                                            fontSize={12}
                                            width={75}
                                            tickFormatter={val => (Math.abs(val) >= 1000000 ? `${(val / 1000000).toFixed(1)}tr` : `${(val / 1000).toFixed(0)}k`)}
                                        />
                                        <Tooltip
                                            formatter={(value: any, name: any) => [fmt(Number(value) || 0), String(name)]}
                                            contentStyle={{ background: 'var(--bg-card)', borderRadius: '10px', border: '1px solid var(--border-color)', color: 'var(--text-primary)' }}
                                        />
                                        <Legend wrapperStyle={{ paddingTop: '10px' }} />
                                        {showExpenses ? (
                                            <>
                                                <Bar dataKey="Tổng Thu" fill="#10b981" radius={[4, 4, 0, 0]} maxBarSize={40} />
                                                <Bar dataKey="Biến phí" stackId="cost" fill="#f59e0b" maxBarSize={40} />
                                                <Bar dataKey="Định phí" stackId="cost" fill="#ef4444" radius={[4, 4, 0, 0]} maxBarSize={40} />
                                                <Line type="monotone" dataKey="Lợi nhuận sau thuế" stroke="#38bdf8" strokeWidth={3} dot={{ r: 3.5 }} />
                                            </>
                                        ) : (
                                            <>
                                                <Bar dataKey="Doanh thu thuần" stackId="rev" fill="#10b981" maxBarSize={42} />
                                                <Bar dataKey="Thu khác" stackId="rev" fill="#3b82f6" radius={[4, 4, 0, 0]} maxBarSize={42} />
                                            </>
                                        )}
                                    </ComposedChart>
                                </ResponsiveContainer>
                            </div>
                        </div>

                        <div className="dashboard-content-card">
                            <h3 style={{ margin: '0 0 12px', fontSize: '15px' }}>🥧 Cơ Cấu Nguồn Thu Trong Kỳ</h3>
                            {revenuePieData.length === 0 ? (
                                <div style={{ padding: '40px', textAlign: 'center', color: 'var(--text-secondary)' }}>Chưa có dữ liệu doanh thu.</div>
                            ) : (
                                <div style={{ width: '100%', height: 280 }}>
                                    <ResponsiveContainer>
                                        <PieChart>
                                            <Pie
                                                data={revenuePieData}
                                                cx="50%"
                                                cy="50%"
                                                innerRadius={58}
                                                outerRadius={94}
                                                paddingAngle={3}
                                                dataKey="value"
                                                label={({ name, percent }: any) => `${name} ${((percent || 0) * 100).toFixed(0)}%`}
                                            >
                                                {revenuePieData.map((e, i) => <Cell key={i} fill={e.color} />)}
                                            </Pie>
                                            <Tooltip
                                                formatter={(value: any) => fmt(Number(value) || 0)}
                                                contentStyle={{ background: 'var(--bg-card)', borderRadius: '10px', border: '1px solid var(--border-color)', color: 'var(--text-primary)' }}
                                            />
                                        </PieChart>
                                    </ResponsiveContainer>
                                </div>
                            )}
                        </div>

                        {showExpenses && (
                            <div className="dashboard-content-card">
                                <h3 style={{ margin: '0 0 12px', fontSize: '15px' }}>📊 Top Hạng Mục Chi Phí</h3>
                                {expensePieData.length === 0 ? (
                                    <div style={{ padding: '40px', textAlign: 'center', color: 'var(--text-secondary)' }}>Chưa có khoản chi phí nào trong kỳ.</div>
                                ) : (
                                    <div style={{ width: '100%', height: 280 }}>
                                        <ResponsiveContainer>
                                            <PieChart>
                                                <Pie
                                                    data={expensePieData}
                                                    cx="50%"
                                                    cy="50%"
                                                    innerRadius={58}
                                                    outerRadius={94}
                                                    paddingAngle={3}
                                                    dataKey="value"
                                                    label={({ name, percent }: any) => `${name} ${((percent || 0) * 100).toFixed(0)}%`}
                                                >
                                                    {expensePieData.map((e, i) => <Cell key={i} fill={e.color} />)}
                                                </Pie>
                                                <Tooltip
                                                    formatter={(value: any) => fmt(Number(value) || 0)}
                                                    contentStyle={{ background: 'var(--bg-card)', borderRadius: '10px', border: '1px solid var(--border-color)', color: 'var(--text-primary)' }}
                                                />
                                            </PieChart>
                                        </ResponsiveContainer>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>

                    {/* =========================================================
                        PHÂN HỆ 2: BÁO CÁO CHI TIẾT (4 TABS BÓC TÁCH SÂU)
                       ========================================================= */}
                    <div style={{ marginBottom: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
                        <SegmentedTabs
                            tabs={detailTabs}
                            activeKey={detailTab}
                            onChange={k => setDetailTab(k as DetailTab)}
                        />
                        {detailTab === 'PNL' && (
                            <button
                                type="button"
                                className={`btn ${showMonthlyMatrix ? 'btn-primary' : 'btn-outline'} btn-sm`}
                                onClick={() => setShowMonthlyMatrix(!showMonthlyMatrix)}
                            >
                                📅 {showMonthlyMatrix ? 'Ẩn Ma Trận Theo Kỳ' : `Xem Ma Trận Theo ${report.useMonthlyGranularity ? 'Tháng' : 'Ngày'}`}
                            </button>
                        )}
                    </div>

                    {/* TAB 1: BẢNG KQKD CHUẨN & MA TRẬN KỲ */}
                    {detailTab === 'PNL' && (
                        <>
                            <div className="dashboard-content-card" style={{ padding: 0, overflow: 'hidden', marginBottom: '24px' }}>
                                <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-color)' }}>
                                    <h3 style={{ margin: 0, fontSize: '16px' }}>
                                        📑 {showExpenses ? 'Bảng Báo Cáo Kết Quả Hoạt Động Kinh Doanh Chi Tiết (P&L)' : 'Bảng Tổng Hợp Doanh Thu & Giảm Trừ Chi Tiết'}
                                    </h3>
                                </div>
                                <div style={{ overflowX: 'auto' }}>
                                    <table className="data-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                                        <thead>
                                            <tr>
                                                <th style={{ ...thS, width: '44%' }}>CHỈ TIÊU TÀI CHÍNH</th>
                                                <th style={{ ...thS, textAlign: 'center' }}>PHÂN LOẠI</th>
                                                <th style={{ ...thS, textAlign: 'right' }}>KỲ NÀY (VNĐ)</th>
                                                <th style={{ ...thS, textAlign: 'right' }}>TỶ TRỌNG / CHI TIẾT</th>
                                                {prevReport && (
                                                    <>
                                                        <th style={{ ...thS, textAlign: 'right' }}>KỲ TRƯỚC</th>
                                                        <th style={{ ...thS, textAlign: 'right' }}>BIẾN ĐỘNG</th>
                                                    </>
                                                )}
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {/* I. DOANH THU GỘP */}
                                            <tr style={{ background: 'var(--accent-green-soft)', fontWeight: 700 }}>
                                                <td style={tdS}>I. DOANH THU BÁN HÀNG & DỊCH VỤ (GỘP)</td>
                                                <td style={{ ...tdS, textAlign: 'center' }}><Badge variant="green">Doanh thu gộp</Badge></td>
                                                <td style={{ ...tdS, textAlign: 'right', color: 'var(--accent-green)' }} className="tabular-nums">{fmt(report.grossSalesTotal)}</td>
                                                <td style={{ ...tdS, textAlign: 'right' }}>Trước giảm trừ KM</td>
                                                {prevReport && (
                                                    <>
                                                        <td style={{ ...tdS, textAlign: 'right' }} className="tabular-nums">{fmt(prevReport.grossSalesTotal)}</td>
                                                        <td style={{ ...tdS, textAlign: 'right' }}><DeltaBadge curr={report.grossSalesTotal} prev={prevReport.grossSalesTotal} /></td>
                                                    </>
                                                )}
                                            </tr>
                                            <tr>
                                                <td style={{ ...tdS, paddingLeft: '28px' }}>1.1. Doanh thu Vé bơi lẻ (Vé lượt)</td>
                                                <td style={{ ...tdS, textAlign: 'center', color: 'var(--text-secondary)' }}>Bán vé</td>
                                                <td style={{ ...tdS, textAlign: 'right', fontWeight: 600 }} className="tabular-nums">{fmt(report.revDailyPool)}</td>
                                                <td style={{ ...tdS, textAlign: 'right', color: 'var(--text-secondary)' }}>{report.countDailyPool} vé</td>
                                                {prevReport && (
                                                    <>
                                                        <td style={{ ...tdS, textAlign: 'right' }} className="tabular-nums">{fmt(prevReport.revDailyPool)}</td>
                                                        <td style={{ ...tdS, textAlign: 'right' }}><DeltaBadge curr={report.revDailyPool} prev={prevReport.revDailyPool} /></td>
                                                    </>
                                                )}
                                            </tr>
                                            <tr>
                                                <td style={{ ...tdS, paddingLeft: '28px' }}>1.2. Doanh thu Vé tháng & Vé nhiều buổi</td>
                                                <td style={{ ...tdS, textAlign: 'center', color: 'var(--text-secondary)' }}>Gói bơi</td>
                                                <td style={{ ...tdS, textAlign: 'right', fontWeight: 600 }} className="tabular-nums">{fmt(report.revMultiMonthlyPool)}</td>
                                                <td style={{ ...tdS, textAlign: 'right', color: 'var(--text-secondary)' }}>{report.countMultiMonthlyPool} gói</td>
                                                {prevReport && (
                                                    <>
                                                        <td style={{ ...tdS, textAlign: 'right' }} className="tabular-nums">{fmt(prevReport.revMultiMonthlyPool)}</td>
                                                        <td style={{ ...tdS, textAlign: 'right' }}><DeltaBadge curr={report.revMultiMonthlyPool} prev={prevReport.revMultiMonthlyPool} /></td>
                                                    </>
                                                )}
                                            </tr>
                                            <tr>
                                                <td style={{ ...tdS, paddingLeft: '28px' }}>1.3. Doanh thu Khóa học bơi (Nhóm & Kèm)</td>
                                                <td style={{ ...tdS, textAlign: 'center', color: 'var(--text-secondary)' }}>Đào tạo bơi</td>
                                                <td style={{ ...tdS, textAlign: 'right', fontWeight: 600 }} className="tabular-nums">{fmt(report.revLessonPool)}</td>
                                                <td style={{ ...tdS, textAlign: 'right', color: 'var(--text-secondary)' }}>{report.countLessonPool} gói</td>
                                                {prevReport && (
                                                    <>
                                                        <td style={{ ...tdS, textAlign: 'right' }} className="tabular-nums">{fmt(prevReport.revLessonPool)}</td>
                                                        <td style={{ ...tdS, textAlign: 'right' }}><DeltaBadge curr={report.revLessonPool} prev={prevReport.revLessonPool} /></td>
                                                    </>
                                                )}
                                            </tr>
                                            <tr>
                                                <td style={{ ...tdS, paddingLeft: '28px' }}>1.4. Doanh thu Đào tạo & Vé Bóng rổ</td>
                                                <td style={{ ...tdS, textAlign: 'center', color: 'var(--text-secondary)' }}>Bóng rổ</td>
                                                <td style={{ ...tdS, textAlign: 'right', fontWeight: 600 }} className="tabular-nums">{fmt(report.revBasketball)}</td>
                                                <td style={{ ...tdS, textAlign: 'right', color: 'var(--text-secondary)' }}>{report.countBasketball} gói/vé</td>
                                                {prevReport && (
                                                    <>
                                                        <td style={{ ...tdS, textAlign: 'right' }} className="tabular-nums">{fmt(prevReport.revBasketball)}</td>
                                                        <td style={{ ...tdS, textAlign: 'right' }}><DeltaBadge curr={report.revBasketball} prev={prevReport.revBasketball} /></td>
                                                    </>
                                                )}
                                            </tr>
                                            <tr>
                                                <td style={{ ...tdS, paddingLeft: '28px' }}>1.5. Doanh thu Bán lẻ sản phẩm (Quầy POS)</td>
                                                <td style={{ ...tdS, textAlign: 'center', color: 'var(--text-secondary)' }}>Bán lẻ POS</td>
                                                <td style={{ ...tdS, textAlign: 'right', fontWeight: 600 }} className="tabular-nums">{fmt(report.revRetail)}</td>
                                                <td style={{ ...tdS, textAlign: 'right', color: 'var(--text-secondary)' }}>{report.countRetailQty} món</td>
                                                {prevReport && (
                                                    <>
                                                        <td style={{ ...tdS, textAlign: 'right' }} className="tabular-nums">{fmt(prevReport.revRetail)}</td>
                                                        <td style={{ ...tdS, textAlign: 'right' }}><DeltaBadge curr={report.revRetail} prev={prevReport.revRetail} /></td>
                                                    </>
                                                )}
                                            </tr>

                                            {/* II. GIẢM TRỪ DOANH THU */}
                                            <tr>
                                                <td style={tdS}>II. CÁC KHOẢN GIẢM TRỪ DOANH THU (KM / Voucher)</td>
                                                <td style={{ ...tdS, textAlign: 'center' }}><Badge variant="neutral">Giảm trừ</Badge></td>
                                                <td style={{ ...tdS, textAlign: 'right', color: 'var(--text-secondary)', fontWeight: 600 }} className="tabular-nums">-{fmt(report.promoDiscountTotal)}</td>
                                                <td style={{ ...tdS, textAlign: 'right', fontSize: '12px', color: 'var(--text-muted)' }}>
                                                    Vé hủy đối chiếu: {report.cancelledTicketsCount} vé ({fmt(report.cancelledTicketsValue)})
                                                </td>
                                                {prevReport && (
                                                    <>
                                                        <td style={{ ...tdS, textAlign: 'right' }} className="tabular-nums">-{fmt(prevReport.promoDiscountTotal)}</td>
                                                        <td style={{ ...tdS, textAlign: 'right' }}><DeltaBadge curr={report.promoDiscountTotal} prev={prevReport.promoDiscountTotal} inverse /></td>
                                                    </>
                                                )}
                                            </tr>

                                            {/* III. DOANH THU THUẦN */}
                                            <tr style={{ background: 'var(--bg-subtle)', fontWeight: 700 }}>
                                                <td style={tdS}>III. DOANH THU THUẦN BÁN HÀNG & DỊCH VỤ (I - II)</td>
                                                <td style={{ ...tdS, textAlign: 'center' }}><Badge variant="blue">Thuần</Badge></td>
                                                <td style={{ ...tdS, textAlign: 'right', color: 'var(--accent-blue)' }} className="tabular-nums">{fmt(report.netSalesTotal)}</td>
                                                <td style={{ ...tdS, textAlign: 'right' }}>
                                                    {report.totalIncome > 0 ? `${((report.netSalesTotal / report.totalIncome) * 100).toFixed(1)}% Tổng thu` : '—'}
                                                </td>
                                                {prevReport && (
                                                    <>
                                                        <td style={{ ...tdS, textAlign: 'right' }} className="tabular-nums">{fmt(prevReport.netSalesTotal)}</td>
                                                        <td style={{ ...tdS, textAlign: 'right' }}><DeltaBadge curr={report.netSalesTotal} prev={prevReport.netSalesTotal} /></td>
                                                    </>
                                                )}
                                            </tr>

                                            {/* IV. THU NHẬP KHÁC */}
                                            <tr style={{ background: 'var(--accent-green-soft)', fontWeight: 700 }}>
                                                <td style={tdS}>
                                                    IV. THU NHẬP HOẠT ĐỘNG KHÁC
                                                    {isAdmin && (
                                                        <button type="button" className="btn btn-ghost btn-sm" style={{ marginLeft: '8px', padding: '2px 8px', fontSize: '11px' }} onClick={() => openCreateTransactionModal('INCOME', null)}>
                                                            + Thêm
                                                        </button>
                                                    )}
                                                </td>
                                                <td style={{ ...tdS, textAlign: 'center' }}><Badge variant="green">Thu khác</Badge></td>
                                                <td style={{ ...tdS, textAlign: 'right', color: 'var(--accent-green)' }} className="tabular-nums">{fmt(report.totalOtherIncome)}</td>
                                                <td style={{ ...tdS, textAlign: 'right' }}>
                                                    {report.totalIncome > 0 ? `${((report.totalOtherIncome / report.totalIncome) * 100).toFixed(1)}% Tổng thu` : '—'}
                                                </td>
                                                {prevReport && (
                                                    <>
                                                        <td style={{ ...tdS, textAlign: 'right' }} className="tabular-nums">{fmt(prevReport.totalOtherIncome)}</td>
                                                        <td style={{ ...tdS, textAlign: 'right' }}><DeltaBadge curr={report.totalOtherIncome} prev={prevReport.totalOtherIncome} /></td>
                                                    </>
                                                )}
                                            </tr>
                                            {Object.entries(report.otherIncomeByCat).map(([catName, val]) => (
                                                <tr key={catName}>
                                                    <td style={{ ...tdS, paddingLeft: '28px' }}>• {catName}</td>
                                                    <td style={{ ...tdS, textAlign: 'center', color: 'var(--accent-green)', fontSize: '12px' }}>Thu khác</td>
                                                    <td style={{ ...tdS, textAlign: 'right', fontWeight: 600, color: 'var(--accent-green)' }} className="tabular-nums">{fmt(val)}</td>
                                                    <td style={{ ...tdS, textAlign: 'right', color: 'var(--text-secondary)' }}>
                                                        {report.totalIncome > 0 ? `${((val / report.totalIncome) * 100).toFixed(1)}%` : '—'}
                                                    </td>
                                                    {prevReport && (
                                                        <>
                                                            <td style={{ ...tdS, textAlign: 'right' }} className="tabular-nums">{fmt(prevReport.otherIncomeByCat[catName] || 0)}</td>
                                                            <td style={{ ...tdS, textAlign: 'right' }}><DeltaBadge curr={val} prev={prevReport.otherIncomeByCat[catName] || 0} /></td>
                                                        </>
                                                    )}
                                                </tr>
                                            ))}

                                            {/* TỔNG THU (A) */}
                                            <tr style={{ background: '#059669', color: '#fff', fontWeight: 800 }}>
                                                <td style={{ ...tdS, color: '#fff' }}>👉 TỔNG DOANH THU & THU NHẬP THUẦN (A = III + IV)</td>
                                                <td style={{ ...tdS, textAlign: 'center', color: '#fff' }}>TỔNG THU</td>
                                                <td style={{ ...tdS, textAlign: 'right', color: '#fff', fontSize: '15px' }} className="tabular-nums">{fmt(report.totalIncome)}</td>
                                                <td style={{ ...tdS, textAlign: 'right', color: '#fff' }}>100%</td>
                                                {prevReport && (
                                                    <>
                                                        <td style={{ ...tdS, textAlign: 'right', color: '#fff' }} className="tabular-nums">{fmt(prevReport.totalIncome)}</td>
                                                        <td style={{ ...tdS, textAlign: 'right', color: '#fff' }}>
                                                            {prevReport.totalIncome === 0 ? '—' : `${(((report.totalIncome - prevReport.totalIncome) / Math.abs(prevReport.totalIncome)) * 100).toFixed(1)}%`}
                                                        </td>
                                                    </>
                                                )}
                                            </tr>

                                            {/* PHẦN CHI PHÍ & LỢI NHUẬN — CHỈ HIỂN THỊ KHI showExpenses === true */}
                                            {showExpenses && (
                                                <>
                                                    {/* V. BIẾN PHÍ */}
                                                    <tr style={{ background: 'var(--accent-orange-soft)', fontWeight: 700 }}>
                                                        <td style={tdS}>
                                                            V. GIÁ VỐN & CHI PHÍ BIẾN ĐỔI (BIẾN PHÍ)
                                                            {isAdmin && (
                                                                <button type="button" className="btn btn-ghost btn-sm" style={{ marginLeft: '8px', padding: '2px 8px', fontSize: '11px' }} onClick={() => openCreateTransactionModal('EXPENSE', 'VARIABLE')}>
                                                                    + Thêm
                                                                </button>
                                                            )}
                                                        </td>
                                                        <td style={{ ...tdS, textAlign: 'center' }}><Badge variant="amber">Biến phí</Badge></td>
                                                        <td style={{ ...tdS, textAlign: 'right', color: 'var(--accent-orange)' }} className="tabular-nums">-{fmt(report.totalVariableCost)}</td>
                                                        <td style={{ ...tdS, textAlign: 'right' }}>
                                                            {report.totalIncome > 0 ? `${((report.totalVariableCost / report.totalIncome) * 100).toFixed(1)}% Tổng thu` : '—'}
                                                        </td>
                                                        {prevReport && (
                                                            <>
                                                                <td style={{ ...tdS, textAlign: 'right' }} className="tabular-nums">-{fmt(prevReport.totalVariableCost)}</td>
                                                                <td style={{ ...tdS, textAlign: 'right' }}><DeltaBadge curr={report.totalVariableCost} prev={prevReport.totalVariableCost} inverse /></td>
                                                            </>
                                                        )}
                                                    </tr>
                                                    {includeAutoRetailCogs && report.autoRetailCogs > 0 && (
                                                        <tr>
                                                            <td style={{ ...tdS, paddingLeft: '28px' }}>• Giá vốn hàng bán lẻ POS (Tự động theo giá vốn SP)</td>
                                                            <td style={{ ...tdS, textAlign: 'center', color: 'var(--accent-orange)', fontSize: '12px' }}>Giá vốn POS</td>
                                                            <td style={{ ...tdS, textAlign: 'right', color: 'var(--accent-orange)', fontWeight: 600 }} className="tabular-nums">-{fmt(report.autoRetailCogs)}</td>
                                                            <td style={{ ...tdS, textAlign: 'right', color: 'var(--text-secondary)' }}>Kho sản phẩm</td>
                                                            {prevReport && (
                                                                <>
                                                                    <td style={{ ...tdS, textAlign: 'right' }} className="tabular-nums">-{fmt(prevReport.autoRetailCogs)}</td>
                                                                    <td style={{ ...tdS, textAlign: 'right' }}><DeltaBadge curr={report.autoRetailCogs} prev={prevReport.autoRetailCogs} inverse /></td>
                                                                </>
                                                            )}
                                                        </tr>
                                                    )}
                                                    {includeCoachPayroll && report.autoCoachTotal > 0 && (
                                                        <tr>
                                                            <td style={{ ...tdS, paddingLeft: '28px' }}>• Thù lao Huấn luyện viên (Chấm công + Check-in)</td>
                                                            <td style={{ ...tdS, textAlign: 'center', color: 'var(--accent-orange)', fontSize: '12px' }}>Lương HLV</td>
                                                            <td style={{ ...tdS, textAlign: 'right', color: 'var(--accent-orange)', fontWeight: 600 }} className="tabular-nums">-{fmt(report.autoCoachTotal)}</td>
                                                            <td style={{ ...tdS, textAlign: 'right', color: 'var(--text-secondary)' }}>{report.coachPayrolls.length} HLV</td>
                                                            {prevReport && (
                                                                <>
                                                                    <td style={{ ...tdS, textAlign: 'right' }} className="tabular-nums">-{fmt(prevReport.autoCoachTotal)}</td>
                                                                    <td style={{ ...tdS, textAlign: 'right' }}><DeltaBadge curr={report.autoCoachTotal} prev={prevReport.autoCoachTotal} inverse /></td>
                                                                </>
                                                            )}
                                                        </tr>
                                                    )}
                                                    {includeShiftExpenses && report.shiftExpensesTotal > 0 && (
                                                        <tr>
                                                            <td style={{ ...tdS, paddingLeft: '28px' }}>• Phiếu chi tiền mặt tại quầy lễ tân</td>
                                                            <td style={{ ...tdS, textAlign: 'center', color: 'var(--accent-orange)', fontSize: '12px' }}>Chi tại quầy</td>
                                                            <td style={{ ...tdS, textAlign: 'right', color: 'var(--accent-orange)', fontWeight: 600 }} className="tabular-nums">-{fmt(report.shiftExpensesTotal)}</td>
                                                            <td style={{ ...tdS, textAlign: 'right', color: 'var(--text-secondary)' }}>{report.shiftExpenseDetails.length} phiếu</td>
                                                            {prevReport && (
                                                                <>
                                                                    <td style={{ ...tdS, textAlign: 'right' }} className="tabular-nums">-{fmt(prevReport.shiftExpensesTotal)}</td>
                                                                    <td style={{ ...tdS, textAlign: 'right' }}><DeltaBadge curr={report.shiftExpensesTotal} prev={prevReport.shiftExpensesTotal} inverse /></td>
                                                                </>
                                                            )}
                                                        </tr>
                                                    )}
                                                    {Object.entries(report.variableByCat).map(([catName, val]) => (
                                                        <tr key={catName}>
                                                            <td style={{ ...tdS, paddingLeft: '28px' }}>• {catName}</td>
                                                            <td style={{ ...tdS, textAlign: 'center', color: 'var(--accent-orange)', fontSize: '12px' }}>Biến phí</td>
                                                            <td style={{ ...tdS, textAlign: 'right', color: 'var(--accent-orange)', fontWeight: 600 }} className="tabular-nums">-{fmt(val)}</td>
                                                            <td style={{ ...tdS, textAlign: 'right', color: 'var(--text-secondary)' }}>
                                                                {report.totalIncome > 0 ? `${((val / report.totalIncome) * 100).toFixed(1)}%` : '—'}
                                                            </td>
                                                            {prevReport && (
                                                                <>
                                                                    <td style={{ ...tdS, textAlign: 'right' }} className="tabular-nums">-{fmt(prevReport.variableByCat[catName] || 0)}</td>
                                                                    <td style={{ ...tdS, textAlign: 'right' }}><DeltaBadge curr={val} prev={prevReport.variableByCat[catName] || 0} inverse /></td>
                                                                </>
                                                            )}
                                                        </tr>
                                                    ))}

                                                    {/* VI. LỢI NHUẬN GỘP */}
                                                    <tr style={{ background: 'var(--accent-blue-soft)', fontWeight: 800 }}>
                                                        <td style={{ ...tdS, color: 'var(--accent-blue)' }}>👉 VI. LỢI NHUẬN GỘP / SỐ DƯ ĐẢM PHÍ (B = A - V)</td>
                                                        <td style={{ ...tdS, textAlign: 'center', color: 'var(--accent-blue)' }}>LN GỘP</td>
                                                        <td style={{ ...tdS, textAlign: 'right', color: 'var(--accent-blue)', fontSize: '14px' }} className="tabular-nums">{fmt(report.grossProfit)}</td>
                                                        <td style={{ ...tdS, textAlign: 'right', color: 'var(--accent-blue)' }}>Biên: {report.grossMarginPct.toFixed(1)}%</td>
                                                        {prevReport && (
                                                            <>
                                                                <td style={{ ...tdS, textAlign: 'right', color: 'var(--accent-blue)' }} className="tabular-nums">{fmt(prevReport.grossProfit)}</td>
                                                                <td style={{ ...tdS, textAlign: 'right' }}><DeltaBadge curr={report.grossProfit} prev={prevReport.grossProfit} /></td>
                                                            </>
                                                        )}
                                                    </tr>

                                                    {/* VII. ĐỊNH PHÍ */}
                                                    <tr style={{ background: 'var(--accent-red-soft)', fontWeight: 700 }}>
                                                        <td style={tdS}>
                                                            VII. CHI PHÍ CỐ ĐỊNH HÀNG THÁNG (ĐỊNH PHÍ)
                                                            {isAdmin && (
                                                                <button
                                                                    type="button"
                                                                    className="btn btn-ghost btn-sm"
                                                                    style={{ marginLeft: '8px', padding: '2px 8px', fontSize: '11px' }}
                                                                    onClick={() => {
                                                                        setFixedModalTab('APPLY');
                                                                        setShowFixedModal(true);
                                                                    }}
                                                                >
                                                                    📅 Áp dụng định phí
                                                                </button>
                                                            )}
                                                        </td>
                                                        <td style={{ ...tdS, textAlign: 'center' }}><Badge variant="red">Định phí</Badge></td>
                                                        <td style={{ ...tdS, textAlign: 'right', color: 'var(--accent-red)' }} className="tabular-nums">-{fmt(report.totalFixedCost)}</td>
                                                        <td style={{ ...tdS, textAlign: 'right' }}>
                                                            {report.totalIncome > 0 ? `${((report.totalFixedCost / report.totalIncome) * 100).toFixed(1)}% Tổng thu` : '—'}
                                                        </td>
                                                        {prevReport && (
                                                            <>
                                                                <td style={{ ...tdS, textAlign: 'right' }} className="tabular-nums">-{fmt(prevReport.totalFixedCost)}</td>
                                                                <td style={{ ...tdS, textAlign: 'right' }}><DeltaBadge curr={report.totalFixedCost} prev={prevReport.totalFixedCost} inverse /></td>
                                                            </>
                                                        )}
                                                    </tr>
                                                    {Object.entries(report.fixedByCat).map(([catName, val]) => (
                                                        <tr key={catName}>
                                                            <td style={{ ...tdS, paddingLeft: '28px' }}>• {catName}</td>
                                                            <td style={{ ...tdS, textAlign: 'center', color: 'var(--accent-red)', fontSize: '12px' }}>Định phí</td>
                                                            <td style={{ ...tdS, textAlign: 'right', color: 'var(--accent-red)', fontWeight: 600 }} className="tabular-nums">-{fmt(val)}</td>
                                                            <td style={{ ...tdS, textAlign: 'right', color: 'var(--text-secondary)' }}>
                                                                {report.totalIncome > 0 ? `${((val / report.totalIncome) * 100).toFixed(1)}%` : '—'}
                                                            </td>
                                                            {prevReport && (
                                                                <>
                                                                    <td style={{ ...tdS, textAlign: 'right' }} className="tabular-nums">-{fmt(prevReport.fixedByCat[catName] || 0)}</td>
                                                                    <td style={{ ...tdS, textAlign: 'right' }}><DeltaBadge curr={val} prev={prevReport.fixedByCat[catName] || 0} inverse /></td>
                                                                </>
                                                            )}
                                                        </tr>
                                                    ))}

                                                    {/* TỔNG CHI PHÍ */}
                                                    <tr style={{ background: 'var(--bg-subtle)', fontWeight: 800 }}>
                                                        <td style={tdS}>👉 TỔNG CHI PHÍ HOẠT ĐỘNG (C = V + VII)</td>
                                                        <td style={{ ...tdS, textAlign: 'center', color: 'var(--accent-red)' }}>TỔNG CHI</td>
                                                        <td style={{ ...tdS, textAlign: 'right', color: 'var(--accent-red)' }} className="tabular-nums">-{fmt(report.totalExpenses)}</td>
                                                        <td style={{ ...tdS, textAlign: 'right' }}>
                                                            {report.totalIncome > 0 ? `${((report.totalExpenses / report.totalIncome) * 100).toFixed(1)}% Tổng thu` : '—'}
                                                        </td>
                                                        {prevReport && (
                                                            <>
                                                                <td style={{ ...tdS, textAlign: 'right' }} className="tabular-nums">-{fmt(prevReport.totalExpenses)}</td>
                                                                <td style={{ ...tdS, textAlign: 'right' }}><DeltaBadge curr={report.totalExpenses} prev={prevReport.totalExpenses} inverse /></td>
                                                            </>
                                                        )}
                                                    </tr>

                                                    {/* VIII. LỢI NHUẬN TRƯỚC THUẾ (EBT) */}
                                                    <tr style={{ background: 'var(--bg-subtle)', fontWeight: 800 }}>
                                                        <td style={tdS}>VIII. LỢI NHUẬN TRƯỚC THUẾ (EBT = A - C)</td>
                                                        <td style={{ ...tdS, textAlign: 'center' }}><Badge variant={report.ebt >= 0 ? 'green' : 'red'}>{report.ebt >= 0 ? 'Lãi EBT' : 'Lỗ EBT'}</Badge></td>
                                                        <td style={{ ...tdS, textAlign: 'right', color: report.ebt >= 0 ? 'var(--accent-green)' : 'var(--accent-red)', fontSize: '14px' }} className="tabular-nums">
                                                            {report.ebt >= 0 ? '+' : ''}{fmt(report.ebt)}
                                                        </td>
                                                        <td style={{ ...tdS, textAlign: 'right' }}>Biên EBT: {report.ebtMarginPct.toFixed(1)}%</td>
                                                        {prevReport && (
                                                            <>
                                                                <td style={{ ...tdS, textAlign: 'right' }} className="tabular-nums">{fmt(prevReport.ebt)}</td>
                                                                <td style={{ ...tdS, textAlign: 'right' }}><DeltaBadge curr={report.ebt} prev={prevReport.ebt} /></td>
                                                            </>
                                                        )}
                                                    </tr>

                                                    {/* IX. CẤU HÌNH % THUẾ KHOÁN / THUẾ TNDN ƯỚC TÍNH */}
                                                    <tr style={{ background: 'var(--bg-card)' }}>
                                                        <td style={tdS} colSpan={2}>
                                                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                                                <strong>IX. THUẾ KHOÁN / THUẾ TNDN ƯỚC TÍNH:</strong>
                                                                {isAdmin ? (
                                                                    <>
                                                                        <select
                                                                            className="input"
                                                                            style={{ width: 'auto', padding: '4px 8px', fontSize: '12px' }}
                                                                            value={taxDraftBasis}
                                                                            onChange={e => setTaxDraftBasis(e.target.value as PnLTaxBasis)}
                                                                        >
                                                                            <option value="PROFIT">% trên LN trước thuế (TNDN)</option>
                                                                            <option value="REVENUE">% trên Tổng thu (Thuế khoán)</option>
                                                                        </select>
                                                                        <input
                                                                            type="number"
                                                                            min="0"
                                                                            max="100"
                                                                            step="0.5"
                                                                            value={taxDraftRate}
                                                                            onChange={e => setTaxDraftRate(e.target.value)}
                                                                            style={{ width: '74px', padding: '4px 8px', borderRadius: '6px', border: '1px solid var(--border-color)', fontSize: '12.5px', textAlign: 'right' }}
                                                                        />
                                                                        <span style={{ fontSize: '12.5px' }}>%</span>
                                                                        <button
                                                                            type="button"
                                                                            className="btn btn-outline btn-sm"
                                                                            style={{ padding: '4px 10px', fontSize: '11.5px' }}
                                                                            onClick={handleSaveTaxConfig}
                                                                            disabled={savingTax}
                                                                        >
                                                                            {savingTax ? 'Đang lưu...' : '💾 Lưu % thuế'}
                                                                        </button>
                                                                    </>
                                                                ) : (
                                                                    <span style={{ fontSize: '12.5px', color: 'var(--text-secondary)' }}>
                                                                        {report.taxConfig.ratePct}% ({report.taxConfig.basis === 'REVENUE' ? 'Thuế khoán trên Tổng thu' : 'Thuế TNDN trên LN trước thuế'})
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </td>
                                                        <td style={{ ...tdS, textAlign: 'right', color: 'var(--accent-red)', fontWeight: 700 }} className="tabular-nums">
                                                            -{fmt(report.estimatedTax)}
                                                        </td>
                                                        <td style={{ ...tdS, textAlign: 'right', color: 'var(--text-secondary)' }}>
                                                            {report.taxConfig.ratePct}% {report.taxConfig.basis === 'REVENUE' ? 'Tổng thu' : 'EBT'}
                                                        </td>
                                                        {prevReport && (
                                                            <>
                                                                <td style={{ ...tdS, textAlign: 'right' }} className="tabular-nums">-{fmt(prevReport.estimatedTax)}</td>
                                                                <td style={{ ...tdS, textAlign: 'right' }}><DeltaBadge curr={report.estimatedTax} prev={prevReport.estimatedTax} inverse /></td>
                                                            </>
                                                        )}
                                                    </tr>

                                                    {/* X. LỢI NHUẬN RÒNG SAU THUẾ (EAT) */}
                                                    <tr
                                                        style={{
                                                            background: report.eat >= 0 ? '#065f46' : '#991b1b',
                                                            color: '#fff',
                                                            fontWeight: 900,
                                                        }}
                                                    >
                                                        <td style={{ ...tdS, color: '#fff', fontSize: '14.5px', padding: '14px 12px' }}>
                                                            🏆 X. LỢI NHUẬN RÒNG SAU THUẾ (EAT = VIII - IX)
                                                        </td>
                                                        <td style={{ ...tdS, textAlign: 'center', color: '#fff', padding: '14px 12px' }}>
                                                            {report.eat >= 0 ? 'LÃI RÒNG' : 'LỖ RÒNG'}
                                                        </td>
                                                        <td style={{ ...tdS, textAlign: 'right', color: '#fff', fontSize: '17px', padding: '14px 12px' }} className="tabular-nums">
                                                            {report.eat >= 0 ? '+' : ''}{fmt(report.eat)}
                                                        </td>
                                                        <td style={{ ...tdS, textAlign: 'right', color: '#fff', padding: '14px 12px' }}>
                                                            Tỷ suất: {report.eatMarginPct.toFixed(1)}%
                                                        </td>
                                                        {prevReport && (
                                                            <>
                                                                <td style={{ ...tdS, textAlign: 'right', color: '#fff' }} className="tabular-nums">{fmt(prevReport.eat)}</td>
                                                                <td style={{ ...tdS, textAlign: 'right', color: '#fff' }}>
                                                                    {prevReport.eat === 0 ? '—' : `${(((report.eat - prevReport.eat) / Math.abs(prevReport.eat)) * 100).toFixed(1)}%`}
                                                                </td>
                                                            </>
                                                        )}
                                                    </tr>
                                                </>
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            </div>

                            {/* MA TRẬN NGANG THEO KỲ */}
                            {showMonthlyMatrix && (
                                <div className="dashboard-content-card" style={{ padding: 0, overflow: 'hidden', marginBottom: '24px' }}>
                                    <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--border-color)' }}>
                                        <h3 style={{ margin: 0, fontSize: '15px' }}>
                                            📅 Ma Trận {showExpenses ? 'Kết Quả Kinh Doanh' : 'Doanh Thu'} Theo {report.useMonthlyGranularity ? 'Từng Tháng' : 'Từng Ngày'}
                                        </h3>
                                    </div>
                                    <div style={{ overflowX: 'auto' }}>
                                        <table className="data-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                                            <thead>
                                                <tr>
                                                    <th style={thS}>CHỈ TIÊU</th>
                                                    {report.matrixPoints.map(pt => (
                                                        <th key={pt.key} style={{ ...thS, textAlign: 'right' }}>{pt.label}</th>
                                                    ))}
                                                    <th style={{ ...thS, textAlign: 'right', background: 'var(--bg-subtle)' }}>TỔNG CỘNG</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {[
                                                    { label: 'Doanh thu thuần bán hàng', fn: (p: any) => p.netSales },
                                                    { label: 'Thu nhập khác', fn: (p: any) => p.otherIncome },
                                                    { label: 'TỔNG THU NHẬP', fn: (p: any) => p.totalIncome, bold: true },
                                                    ...(showExpenses
                                                        ? [
                                                            { label: 'Tổng Biến phí', fn: (p: any) => -p.totalVariableCost },
                                                            { label: 'Lợi nhuận gộp', fn: (p: any) => p.grossProfit, bold: true },
                                                            { label: 'Tổng Định phí', fn: (p: any) => -p.fixedCost },
                                                            { label: 'LN trước thuế (EBT)', fn: (p: any) => p.ebt },
                                                            { label: 'Thuế ước tính', fn: (p: any) => -p.estimatedTax },
                                                            { label: 'LN RÒNG SAU THUẾ (EAT)', fn: (p: any) => p.eat, bold: true },
                                                        ]
                                                        : []),
                                                ].map(row => {
                                                    const sum = report.matrixPoints.reduce((s, p) => s + row.fn(p), 0);
                                                    return (
                                                        <tr key={row.label} style={{ fontWeight: row.bold ? 700 : 400, background: row.bold ? 'var(--bg-subtle)' : undefined }}>
                                                            <td style={{ ...tdS, whiteSpace: 'nowrap' }}>{row.label}</td>
                                                            {report.matrixPoints.map(pt => (
                                                                <td key={pt.key} style={{ ...tdS, textAlign: 'right', whiteSpace: 'nowrap' }} className="tabular-nums">
                                                                    {fmt(row.fn(pt))}
                                                                </td>
                                                            ))}
                                                            <td style={{ ...tdS, textAlign: 'right', fontWeight: 700, background: 'var(--bg-subtle)', whiteSpace: 'nowrap' }} className="tabular-nums">
                                                                {fmt(sum)}
                                                            </td>
                                                        </tr>
                                                    );
                                                })}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            )}
                        </>
                    )}

                    {/* TAB 2: CHI TIẾT DOANH THU THEO DỊCH VỤ, SẢN PHẨM POS & NHÂN VIÊN */}
                    {detailTab === 'REVENUE_DETAIL' && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                            <div className="dashboard-content-card" style={{ padding: 0, overflow: 'hidden' }}>
                                <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--border-color)' }}>
                                    <h3 style={{ margin: 0, fontSize: '15.5px' }}>🎫 Chi Tiết Doanh Thu Theo Từng Loại Vé & Khóa Học ({report.serviceBreakdown.length} hạng mục)</h3>
                                </div>
                                <div style={{ overflowX: 'auto' }}>
                                    <table className="data-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                                        <thead>
                                            <tr>
                                                <th style={thS}>#</th>
                                                <th style={thS}>Nhóm dịch vụ</th>
                                                <th style={thS}>Tên vé / Gói</th>
                                                <th style={{ ...thS, textAlign: 'right' }}>Số lượng</th>
                                                <th style={{ ...thS, textAlign: 'right' }}>Doanh thu gộp</th>
                                                <th style={{ ...thS, textAlign: 'right' }}>Giảm giá KM</th>
                                                <th style={{ ...thS, textAlign: 'right' }}>Thực thu</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {report.serviceBreakdown.length === 0 ? (
                                                <tr><td colSpan={7} style={{ ...tdS, textAlign: 'center', color: 'var(--text-secondary)' }}>Chưa có vé/gói bán ra trong kỳ.</td></tr>
                                            ) : (
                                                report.serviceBreakdown.map((sv, idx) => (
                                                    <tr key={sv.key}>
                                                        <td style={tdS}>{idx + 1}</td>
                                                        <td style={tdS}><Badge variant="blue">{sv.group}</Badge></td>
                                                        <td style={{ ...tdS, fontWeight: 600 }}>{sv.name}</td>
                                                        <td style={{ ...tdS, textAlign: 'right' }} className="tabular-nums">{sv.quantity}</td>
                                                        <td style={{ ...tdS, textAlign: 'right' }} className="tabular-nums">{fmt(sv.grossAmount)}</td>
                                                        <td style={{ ...tdS, textAlign: 'right', color: 'var(--text-secondary)' }} className="tabular-nums">{sv.discountAmount > 0 ? `-${fmt(sv.discountAmount)}` : '0đ'}</td>
                                                        <td style={{ ...tdS, textAlign: 'right', fontWeight: 700, color: 'var(--accent-green)' }} className="tabular-nums">{fmt(sv.netAmount)}</td>
                                                    </tr>
                                                ))
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            </div>

                            <div className="dashboard-content-card" style={{ padding: 0, overflow: 'hidden' }}>
                                <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--border-color)' }}>
                                    <h3 style={{ margin: 0, fontSize: '15.5px' }}>🛒 Chi Tiết Bán Lẻ Sản Phẩm POS ({report.productBreakdown.length} mặt hàng)</h3>
                                </div>
                                <div style={{ overflowX: 'auto' }}>
                                    <table className="data-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                                        <thead>
                                            <tr>
                                                <th style={thS}>#</th>
                                                <th style={thS}>Sản phẩm</th>
                                                <th style={thS}>ĐVT</th>
                                                <th style={{ ...thS, textAlign: 'right' }}>SL bán</th>
                                                <th style={{ ...thS, textAlign: 'right' }}>Doanh thu</th>
                                                {showExpenses && (
                                                    <>
                                                        <th style={{ ...thS, textAlign: 'right' }}>Giá vốn</th>
                                                        <th style={{ ...thS, textAlign: 'right' }}>Lãi gộp</th>
                                                        <th style={{ ...thS, textAlign: 'right' }}>Biên LN</th>
                                                    </>
                                                )}
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {report.productBreakdown.length === 0 ? (
                                                <tr><td colSpan={showExpenses ? 8 : 5} style={{ ...tdS, textAlign: 'center', color: 'var(--text-secondary)' }}>Chưa có sản phẩm POS bán ra trong kỳ.</td></tr>
                                            ) : (
                                                report.productBreakdown.map((pr, idx) => (
                                                    <tr key={pr.productId}>
                                                        <td style={tdS}>{idx + 1}</td>
                                                        <td style={{ ...tdS, fontWeight: 600 }}>{pr.productName}</td>
                                                        <td style={tdS}>{pr.unit}</td>
                                                        <td style={{ ...tdS, textAlign: 'right' }} className="tabular-nums">{pr.quantity}</td>
                                                        <td style={{ ...tdS, textAlign: 'right', fontWeight: 600 }} className="tabular-nums">{fmt(pr.revenue)}</td>
                                                        {showExpenses && (
                                                            <>
                                                                <td style={{ ...tdS, textAlign: 'right', color: 'var(--accent-orange)' }} className="tabular-nums">{fmt(pr.cogsTotal)}</td>
                                                                <td style={{ ...tdS, textAlign: 'right', fontWeight: 700, color: 'var(--accent-green)' }} className="tabular-nums">{fmt(pr.grossProfit)}</td>
                                                                <td style={{ ...tdS, textAlign: 'right' }}>{pr.grossMarginPct.toFixed(1)}%</td>
                                                            </>
                                                        )}
                                                    </tr>
                                                ))
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            </div>

                            <div className="dashboard-content-card" style={{ padding: 0, overflow: 'hidden' }}>
                                <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--border-color)' }}>
                                    <h3 style={{ margin: 0, fontSize: '15.5px' }}>👤 Doanh Số Bán Hàng Theo Nhân Viên</h3>
                                </div>
                                <div style={{ overflowX: 'auto' }}>
                                    <table className="data-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                                        <thead>
                                            <tr>
                                                <th style={thS}>#</th>
                                                <th style={thS}>Nhân viên</th>
                                                <th style={{ ...thS, textAlign: 'right' }}>Số vé/gói</th>
                                                <th style={{ ...thS, textAlign: 'right' }}>Doanh thu vé</th>
                                                <th style={{ ...thS, textAlign: 'right' }}>Số đơn POS</th>
                                                <th style={{ ...thS, textAlign: 'right' }}>Doanh thu POS</th>
                                                <th style={{ ...thS, textAlign: 'right' }}>Tổng doanh thu</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {report.staffSales.length === 0 ? (
                                                <tr><td colSpan={7} style={{ ...tdS, textAlign: 'center', color: 'var(--text-secondary)' }}>Chưa có dữ liệu bán hàng theo nhân viên.</td></tr>
                                            ) : (
                                                report.staffSales.map((st, idx) => (
                                                    <tr key={st.staffName}>
                                                        <td style={tdS}>{idx + 1}</td>
                                                        <td style={{ ...tdS, fontWeight: 600 }}>{st.staffName}</td>
                                                        <td style={{ ...tdS, textAlign: 'right' }} className="tabular-nums">{st.ticketCount}</td>
                                                        <td style={{ ...tdS, textAlign: 'right' }} className="tabular-nums">{fmt(st.ticketRevenue)}</td>
                                                        <td style={{ ...tdS, textAlign: 'right' }} className="tabular-nums">{st.retailOrdersCount}</td>
                                                        <td style={{ ...tdS, textAlign: 'right' }} className="tabular-nums">{fmt(st.retailRevenue)}</td>
                                                        <td style={{ ...tdS, textAlign: 'right', fontWeight: 700, color: 'var(--accent-blue)' }} className="tabular-nums">{fmt(st.totalRevenue)}</td>
                                                    </tr>
                                                ))
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* TAB 3: CHI TIẾT CHI PHÍ, PHIẾU CHI QUẦY & LƯƠNG HLV (CHỈ KHI showExpenses === true) */}
                    {detailTab === 'EXPENSES_DETAIL' && showExpenses && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                            {/* Bảng lương HLV */}
                            <div className="dashboard-content-card" style={{ padding: 0, overflow: 'hidden' }}>
                                <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                    <h3 style={{ margin: 0, fontSize: '15.5px' }}>🏊 Tổng Hợp Thù Lao Huấn Luyện Viên Trong Kỳ</h3>
                                    <Badge variant="amber">Tổng: {fmt(report.coachPayrolls.reduce((s, c) => s + c.totalAmount, 0))}</Badge>
                                </div>
                                <div style={{ overflowX: 'auto' }}>
                                    <table className="data-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                                        <thead>
                                            <tr>
                                                <th style={thS}>Huấn luyện viên</th>
                                                <th style={{ ...thS, textAlign: 'right' }}>Buổi nhóm</th>
                                                <th style={{ ...thS, textAlign: 'right' }}>Thù lao nhóm</th>
                                                <th style={{ ...thS, textAlign: 'right' }}>Buổi kèm (Check-in)</th>
                                                <th style={{ ...thS, textAlign: 'right' }}>Thù lao kèm</th>
                                                <th style={{ ...thS, textAlign: 'right' }}>Tổng thù lao</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {report.coachPayrolls.length === 0 ? (
                                                <tr><td colSpan={6} style={{ ...tdS, textAlign: 'center', color: 'var(--text-secondary)' }}>Chưa phát sinh thù lao HLV trong kỳ.</td></tr>
                                            ) : (
                                                report.coachPayrolls.map(c => (
                                                    <tr key={c.coachId}>
                                                        <td style={{ ...tdS, fontWeight: 600 }}>{c.coachName}</td>
                                                        <td style={{ ...tdS, textAlign: 'right' }}>{c.groupSessions}</td>
                                                        <td style={{ ...tdS, textAlign: 'right' }} className="tabular-nums">{fmt(c.groupAmount)}</td>
                                                        <td style={{ ...tdS, textAlign: 'right' }}>{c.privateSessions}</td>
                                                        <td style={{ ...tdS, textAlign: 'right' }} className="tabular-nums">{fmt(c.privateAmount)}</td>
                                                        <td style={{ ...tdS, textAlign: 'right', fontWeight: 700, color: 'var(--accent-orange)' }} className="tabular-nums">{fmt(c.totalAmount)}</td>
                                                    </tr>
                                                ))
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            </div>

                            {/* Phiếu chi quầy lễ tân */}
                            <div className="dashboard-content-card" style={{ padding: 0, overflow: 'hidden' }}>
                                <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                    <h3 style={{ margin: 0, fontSize: '15.5px' }}>💵 Phiếu Chi Tiền Mặt Tại Quầy ({report.shiftExpenseDetails.length} phiếu)</h3>
                                    <Badge variant="red">Tổng: -{fmt(report.shiftExpenseDetails.reduce((s, e) => s + e.amount, 0))}</Badge>
                                </div>
                                <div style={{ overflowX: 'auto', maxHeight: '45vh' }}>
                                    <table className="data-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                                        <thead>
                                            <tr>
                                                <th style={thS}>Ngày</th>
                                                <th style={thS}>Lý do chi</th>
                                                <th style={thS}>Người lập</th>
                                                <th style={{ ...thS, textAlign: 'right' }}>Số tiền</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {report.shiftExpenseDetails.length === 0 ? (
                                                <tr><td colSpan={4} style={{ ...tdS, textAlign: 'center', color: 'var(--text-secondary)' }}>Không có phiếu chi tiền mặt tại quầy trong kỳ.</td></tr>
                                            ) : (
                                                report.shiftExpenseDetails.map(se => (
                                                    <tr key={se.id}>
                                                        <td style={tdS}>{fmtDate(se.dateStr)}</td>
                                                        <td style={{ ...tdS, whiteSpace: 'normal', maxWidth: '380px' }}>{se.reason}</td>
                                                        <td style={tdS}>{se.createdByName}</td>
                                                        <td style={{ ...tdS, textAlign: 'right', fontWeight: 700, color: 'var(--accent-red)' }} className="tabular-nums">-{fmt(se.amount)}</td>
                                                    </tr>
                                                ))
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* TAB 4: DÒNG TIỀN & GÓI TRẢ TRƯỚC */}
                    {detailTab === 'CASHFLOW_OPERATIONS' && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                            <div className="dashboard-content-card" style={{ padding: 0, overflow: 'hidden' }}>
                                <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--border-color)' }}>
                                    <h3 style={{ margin: 0, fontSize: '15.5px' }}>
                                        💳 {showExpenses ? 'Đối Soát Dòng Tiền Theo Phương Thức Thanh Toán' : 'Tổng Hợp Thu Theo Phương Thức Thanh Toán'}
                                    </h3>
                                </div>
                                <div style={{ overflowX: 'auto' }}>
                                    <table className="data-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                                        <thead>
                                            <tr>
                                                <th style={thS}>Phương thức</th>
                                                <th style={{ ...thS, textAlign: 'right' }}>Thu bán vé</th>
                                                <th style={{ ...thS, textAlign: 'right' }}>Thu POS</th>
                                                <th style={{ ...thS, textAlign: 'right' }}>Thu khác</th>
                                                <th style={{ ...thS, textAlign: 'right' }}>Tổng thu</th>
                                                {showExpenses && (
                                                    <>
                                                        <th style={{ ...thS, textAlign: 'right' }}>Chi kế toán</th>
                                                        <th style={{ ...thS, textAlign: 'right' }}>Chi quầy</th>
                                                        <th style={{ ...thS, textAlign: 'right' }}>Dòng tiền ròng</th>
                                                    </>
                                                )}
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {report.paymentChannels.map(ch => (
                                                <tr key={ch.method}>
                                                    <td style={{ ...tdS, fontWeight: 600 }}>{formatPaymentMethod(ch.method, true)}</td>
                                                    <td style={{ ...tdS, textAlign: 'right' }} className="tabular-nums">{fmt(ch.ticketRevenue)}</td>
                                                    <td style={{ ...tdS, textAlign: 'right' }} className="tabular-nums">{fmt(ch.retailRevenue)}</td>
                                                    <td style={{ ...tdS, textAlign: 'right' }} className="tabular-nums">{fmt(ch.otherIncome)}</td>
                                                    <td style={{ ...tdS, textAlign: 'right', fontWeight: 700, color: 'var(--accent-green)' }} className="tabular-nums">{fmt(ch.totalInflow)}</td>
                                                    {showExpenses && (
                                                        <>
                                                            <td style={{ ...tdS, textAlign: 'right', color: 'var(--accent-red)' }} className="tabular-nums">-{fmt(ch.accountingExpenseOutflow)}</td>
                                                            <td style={{ ...tdS, textAlign: 'right', color: 'var(--accent-red)' }} className="tabular-nums">-{fmt(ch.shiftExpenseOutflow)}</td>
                                                            <td style={{ ...tdS, textAlign: 'right', fontWeight: 800, color: ch.netCashflow >= 0 ? 'var(--accent-blue)' : 'var(--accent-red)' }} className="tabular-nums">{fmt(ch.netCashflow)}</td>
                                                        </>
                                                    )}
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </div>

                            <div className="dashboard-content-card" style={{ padding: 0, overflow: 'hidden' }}>
                                <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                                    <div>
                                        <h3 style={{ margin: 0, fontSize: '15.5px' }}>🎟️ Nghĩa Vụ Gói Trả Trước Đang Lưu Hành (Doanh Thu Chưa Thực Hiện)</h3>
                                        <p style={{ margin: '2px 0 0', fontSize: '12px', color: 'var(--text-secondary)' }}>
                                            Thống kê các thẻ tháng, vé nhiều buổi và khóa học còn hạn, còn buổi khách chưa sử dụng hết
                                        </p>
                                    </div>
                                    <Badge variant="purple">
                                        {report.deferredPackages.totalActivePackages} gói · {report.deferredPackages.totalRemainingSessions} buổi còn tồn
                                    </Badge>
                                </div>
                                <div style={{ overflowX: 'auto' }}>
                                    <table className="data-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                                        <thead>
                                            <tr>
                                                <th style={thS}>Loại gói dịch vụ</th>
                                                <th style={{ ...thS, textAlign: 'right' }}>Số gói còn hiệu lực</th>
                                                <th style={{ ...thS, textAlign: 'right' }}>Tổng số buổi còn lại</th>
                                                <th style={{ ...thS, textAlign: 'right' }}>Giá trị trả trước ước tính</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {report.deferredPackages.byCategory.map(c => (
                                                <tr key={c.category}>
                                                    <td style={{ ...tdS, fontWeight: 600 }}>{c.label}</td>
                                                    <td style={{ ...tdS, textAlign: 'right' }} className="tabular-nums">{c.packageCount}</td>
                                                    <td style={{ ...tdS, textAlign: 'right' }} className="tabular-nums">{c.remainingSessions}</td>
                                                    <td style={{ ...tdS, textAlign: 'right', fontWeight: 700 }} className="tabular-nums">{fmt(c.estimatedValue)}</td>
                                                </tr>
                                            ))}
                                            <tr style={{ background: 'var(--bg-subtle)', fontWeight: 800 }}>
                                                <td style={tdS}>TỔNG CỘNG NGHĨA VỤ GÓI TỒN</td>
                                                <td style={{ ...tdS, textAlign: 'right' }} className="tabular-nums">{report.deferredPackages.totalActivePackages}</td>
                                                <td style={{ ...tdS, textAlign: 'right' }} className="tabular-nums">{report.deferredPackages.totalRemainingSessions}</td>
                                                <td style={{ ...tdS, textAlign: 'right', color: 'var(--accent-purple)' }} className="tabular-nums">{fmt(report.deferredPackages.estimatedDeferredValue)}</td>
                                            </tr>
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* SỔ BÚT TOÁN THU KHÁC & CHI PHÍ KẾ TOÁN */}
                    <div className="dashboard-content-card" style={{ marginTop: '24px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '14px' }}>
                            <div>
                                <h3 style={{ margin: 0, fontSize: '16px' }}>
                                    📒 {showExpenses ? 'Sổ Bút Toán Thu Khác & Chi Phí Kế Toán' : 'Sổ Bút Toán Thu Nhập Khác'} ({ledgerTransactions.length} bút toán)
                                </h3>
                                <p style={{ margin: '2px 0 0', fontSize: '12px', color: 'var(--text-secondary)' }}>
                                    {isAdmin
                                        ? 'Admin có thể thêm, sửa hoặc xóa các khoản hạch toán (kể cả ngày quá khứ khi tháng chưa khóa sổ)'
                                        : 'Chế độ chỉ xem theo phân quyền'}
                                </p>
                            </div>
                            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                                <input
                                    type="text"
                                    className="input"
                                    placeholder="🔍 Tìm danh mục, nội dung..."
                                    value={txSearch}
                                    onChange={e => setTxSearch(e.target.value)}
                                    style={{ width: '210px', padding: '6px 10px', fontSize: '13px' }}
                                />
                                {showExpenses && (
                                    <div style={{ display: 'flex', gap: '6px' }}>
                                        {(
                                            [
                                                { key: 'ALL', label: 'Tất cả' },
                                                { key: 'INCOME', label: '🟢 Thu khác' },
                                                { key: 'FIXED', label: '🔴 Định phí' },
                                                { key: 'VARIABLE', label: '🟠 Biến phí' },
                                            ] as const
                                        ).map(f => (
                                            <button
                                                key={f.key}
                                                type="button"
                                                className={`btn ${txFilter === f.key ? 'btn-primary' : 'btn-ghost'} btn-sm`}
                                                onClick={() => setTxFilter(f.key)}
                                            >
                                                {f.label}
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>

                        <div style={{ overflowX: 'auto', maxHeight: '50vh' }}>
                            <table className="data-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                                <thead>
                                    <tr>
                                        <th style={thS}>Ngày</th>
                                        <th style={thS}>Kỳ KQKD</th>
                                        <th style={thS}>Phân loại</th>
                                        <th style={thS}>Danh mục</th>
                                        <th style={thS}>Nội dung</th>
                                        <th style={thS}>Thanh toán</th>
                                        <th style={{ ...thS, textAlign: 'right' }}>Số tiền</th>
                                        <th style={thS}>Người lập</th>
                                        {isAdmin && <th style={{ ...thS, textAlign: 'center' }}>Thao tác</th>}
                                    </tr>
                                </thead>
                                <tbody>
                                    {ledgerTransactions.length === 0 ? (
                                        <tr>
                                            <td colSpan={isAdmin ? 9 : 8} style={{ textAlign: 'center', padding: '28px', color: 'var(--text-secondary)' }}>
                                                Chưa có bút toán nào phù hợp trong kỳ này.
                                            </td>
                                        </tr>
                                    ) : (
                                        ledgerTransactions.map(tx => {
                                            const isInc = tx.type === 'INCOME';
                                            const isFixed = tx.type === 'EXPENSE' && tx.cost_type === 'FIXED';
                                            return (
                                                <tr key={tx.id}>
                                                    <td style={{ ...tdS, fontWeight: 600, whiteSpace: 'nowrap' }}>{fmtDate(tx.transaction_date)}</td>
                                                    <td style={tdS}><code>{tx.accounting_month}</code></td>
                                                    <td style={tdS}>
                                                        <Badge variant={isInc ? 'green' : isFixed ? 'red' : 'amber'}>
                                                            {isInc ? 'Thu khác' : isFixed ? 'Định phí' : 'Biến phí'}
                                                        </Badge>
                                                    </td>
                                                    <td style={{ ...tdS, fontWeight: 600 }}>{tx.category_name}</td>
                                                    <td style={{ ...tdS, maxWidth: '300px', whiteSpace: 'normal' }}>{tx.description}</td>
                                                    <td style={tdS}>{formatPaymentMethod(tx.payment_method, true)}</td>
                                                    <td style={{ ...tdS, textAlign: 'right', fontWeight: 700, color: isInc ? 'var(--accent-green)' : 'var(--accent-red)', whiteSpace: 'nowrap' }} className="tabular-nums">
                                                        {isInc ? '+' : '-'}{fmt(tx.amount)}
                                                    </td>
                                                    <td style={tdS}>{tx.created_by_name || 'Admin'}</td>
                                                    {isAdmin && (
                                                        <td style={{ ...tdS, textAlign: 'center', whiteSpace: 'nowrap' }}>
                                                            <button type="button" className="btn btn-ghost btn-sm" onClick={() => openEditTransactionModal(tx)} title="Sửa">✏️</button>
                                                            <button type="button" className="btn btn-ghost btn-sm" style={{ color: 'var(--accent-red)' }} onClick={() => handleDeleteTx(tx)} title="Xóa">🗑️</button>
                                                        </td>
                                                    )}
                                                </tr>
                                            );
                                        })
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </>
            )}

            {/* =========================================================
                MODALS QUẢN TRỊ (CHỈ ADMIN)
               ========================================================= */}
            {isAdmin && showTxModal && (
                <div className="modal-overlay" onClick={() => !txSaving && setShowTxModal(false)}>
                    <div className="modal-card" style={{ maxWidth: '520px', width: '95%' }} onClick={e => e.stopPropagation()}>
                        <h2 style={{ marginBottom: '6px' }}>
                            {editingTxId ? '✏️ Chỉnh sửa Bút toán' : txType === 'INCOME' ? '➕ Thêm Thu Khác' : txCostType === 'FIXED' ? '🏢 Thêm Định Phí Lẻ' : '➖ Thêm Biến Phí'}
                        </h2>
                        <form onSubmit={handleSaveTransaction}>
                            <div style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}>
                                <button
                                    type="button"
                                    className={`btn ${txType === 'INCOME' ? 'btn-primary' : 'btn-ghost'} btn-sm`}
                                    style={{ flex: 1 }}
                                    onClick={() => {
                                        setTxType('INCOME');
                                        setTxCostType(null);
                                        const first = categories.find(c => c.is_active && c.type === 'INCOME');
                                        setTxCategoryId(first?.id || '');
                                    }}
                                >
                                    🟢 Thu khác
                                </button>
                                {showExpenses && (
                                    <>
                                        <button
                                            type="button"
                                            className={`btn ${txType === 'EXPENSE' && txCostType === 'VARIABLE' ? 'btn-primary' : 'btn-ghost'} btn-sm`}
                                            style={{ flex: 1 }}
                                            onClick={() => {
                                                setTxType('EXPENSE');
                                                setTxCostType('VARIABLE');
                                                const first = categories.find(c => c.is_active && c.type === 'EXPENSE' && c.cost_type === 'VARIABLE');
                                                setTxCategoryId(first?.id || '');
                                            }}
                                        >
                                            🟠 Biến phí
                                        </button>
                                        <button
                                            type="button"
                                            className={`btn ${txType === 'EXPENSE' && txCostType === 'FIXED' ? 'btn-primary' : 'btn-ghost'} btn-sm`}
                                            style={{ flex: 1 }}
                                            onClick={() => {
                                                setTxType('EXPENSE');
                                                setTxCostType('FIXED');
                                                const first = categories.find(c => c.is_active && c.type === 'EXPENSE' && c.cost_type === 'FIXED');
                                                setTxCategoryId(first?.id || '');
                                            }}
                                        >
                                            🔴 Định phí
                                        </button>
                                    </>
                                )}
                            </div>

                            <div className="form-row">
                                <div className="form-group">
                                    <label>Ngày hạch toán</label>
                                    <input type="date" required value={txDate} onChange={e => setTxDate(e.target.value)} />
                                </div>
                                <div className="form-group">
                                    <label>Số tiền (VNĐ)</label>
                                    <input type="number" min="1" required value={txAmount} onChange={e => setTxAmount(e.target.value ? Number(e.target.value) : '')} placeholder="500000" />
                                </div>
                            </div>

                            <div className="form-group">
                                <label>Danh mục</label>
                                <select value={txCategoryId} onChange={e => setTxCategoryId(e.target.value)}>
                                    {filteredModalCategories.map(c => (
                                        <option key={c.id} value={c.id}>{c.name}</option>
                                    ))}
                                </select>
                            </div>

                            <div className="form-row">
                                <div className="form-group">
                                    <label>Phương thức thanh toán</label>
                                    <select value={txPaymentMethod} onChange={e => setTxPaymentMethod(e.target.value as PaymentMethodType)}>
                                        <option value="TRANSFER">🏦 CK Cá nhân</option>
                                        <option value="TRANSFER_COMPANY">🏢 CK Công ty</option>
                                        <option value="CASH">💵 Tiền mặt</option>
                                        <option value="CARD">💳 Thẻ POS</option>
                                    </select>
                                </div>
                                <div className="form-group">
                                    <label>Nguồn quỹ</label>
                                    <select value={txFundSource} onChange={e => setTxFundSource(e.target.value as FundSourceType)}>
                                        <option value="COMPANY_FUND">Quỹ Công ty / Chủ hồ</option>
                                        <option value="SHIFT_CASH">Quỹ tiền mặt tại quầy</option>
                                    </select>
                                </div>
                            </div>

                            <div className="form-group">
                                <label>Diễn giải chi tiết</label>
                                <textarea rows={2} value={txDescription} onChange={e => setTxDescription(e.target.value)} placeholder="Ghi chú nội dung..." />
                            </div>

                            <div className="modal-actions" style={{ marginTop: '16px' }}>
                                <button type="button" className="btn btn-ghost" style={{ flex: 1 }} onClick={() => setShowTxModal(false)} disabled={txSaving}>Hủy</button>
                                <button type="submit" className="btn btn-primary" style={{ flex: 1 }} disabled={txSaving}>{txSaving ? 'Đang lưu...' : 'Lưu bút toán'}</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {isAdmin && showExpenses && showFixedModal && (
                <div className="modal-overlay" onClick={() => !applyingFixed && !tplSaving && setShowFixedModal(false)}>
                    <div className="modal-card" style={{ maxWidth: '720px', width: '95%', maxHeight: '90vh', overflowY: 'auto' }} onClick={e => e.stopPropagation()}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                            <h2 style={{ margin: 0 }}>📅 Quản Lý & Áp Dụng Định Phí Hàng Tháng</h2>
                            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowFixedModal(false)}>✕</button>
                        </div>

                        <div style={{ display: 'flex', gap: '8px', marginBottom: '16px' }}>
                            <button type="button" className={`btn ${fixedModalTab === 'APPLY' ? 'btn-primary' : 'btn-ghost'} btn-sm`} onClick={() => setFixedModalTab('APPLY')}>
                                Áp dụng vào kỳ KQKD
                            </button>
                            <button type="button" className={`btn ${fixedModalTab === 'TEMPLATES' ? 'btn-primary' : 'btn-ghost'} btn-sm`} onClick={() => setFixedModalTab('TEMPLATES')}>
                                Cấu hình mẫu định phí ({templates.length})
                            </button>
                        </div>

                        {fixedModalTab === 'APPLY' ? (
                            <form onSubmit={handleApplyFixedCosts}>
                                <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', marginBottom: '14px', alignItems: 'center' }}>
                                    <label style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                                        <input type="radio" checked={applyScope === 'CURRENT_MONTH'} onChange={() => setApplyScope('CURRENT_MONTH')} />
                                        <span>1 tháng:</span>
                                    </label>
                                    {applyScope === 'CURRENT_MONTH' && (
                                        <input type="month" value={applySingleMonth} onChange={e => setApplySingleMonth(e.target.value)} />
                                    )}
                                    <label style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                                        <input type="radio" checked={applyScope === 'PERIOD_RANGE'} onChange={() => setApplyScope('PERIOD_RANGE')} />
                                        <span>Khoảng tháng:</span>
                                    </label>
                                    {applyScope === 'PERIOD_RANGE' && (
                                        <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                                            <input type="month" value={applyFromMonth} onChange={e => setApplyFromMonth(e.target.value)} />
                                            <span>→</span>
                                            <input type="month" value={applyToMonth} onChange={e => setApplyToMonth(e.target.value)} />
                                        </div>
                                    )}
                                </div>

                                <div className="form-group" style={{ marginBottom: '14px' }}>
                                    <label>Xử lý nếu tháng đó đã có bút toán mẫu</label>
                                    <select value={duplicateMode} onChange={e => setDuplicateMode(e.target.value as any)}>
                                        <option value="SKIP_EXISTING">Bỏ qua tháng đã có (Khuyên dùng)</option>
                                        <option value="OVERWRITE_EXISTING">Ghi đè cập nhật số tiền mới</option>
                                    </select>
                                </div>

                                <table className="data-table" style={{ width: '100%', marginBottom: '16px' }}>
                                    <thead>
                                        <tr>
                                            <th style={thS}>Chọn</th>
                                            <th style={thS}>Khoản định phí</th>
                                            <th style={thS}>Ngày</th>
                                            <th style={{ ...thS, textAlign: 'right' }}>Số tiền/tháng (VNĐ)</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {templates.map(t => (
                                            <tr key={t.id}>
                                                <td style={tdS}>
                                                    <input
                                                        type="checkbox"
                                                        checked={Boolean(selectedTemplateIds[t.id])}
                                                        onChange={e => setSelectedTemplateIds(prev => ({ ...prev, [t.id]: e.target.checked }))}
                                                    />
                                                </td>
                                                <td style={tdS}>{t.name}</td>
                                                <td style={tdS}>Ngày {t.day_of_month}</td>
                                                <td style={{ ...tdS, textAlign: 'right' }}>
                                                    <input
                                                        type="number"
                                                        min="0"
                                                        value={overrideAmounts[t.id] ?? t.default_amount}
                                                        onChange={e => setOverrideAmounts(prev => ({ ...prev, [t.id]: Number(e.target.value) || 0 }))}
                                                        style={{ width: '140px', textAlign: 'right', padding: '4px 8px' }}
                                                    />
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>

                                <div className="modal-actions">
                                    <button type="button" className="btn btn-ghost" style={{ flex: 1 }} onClick={() => setShowFixedModal(false)}>Đóng</button>
                                    <button type="submit" className="btn btn-primary" style={{ flex: 1 }} disabled={applyingFixed}>
                                        {applyingFixed ? 'Đang hạch toán...' : '✅ Hạch toán Định phí'}
                                    </button>
                                </div>
                            </form>
                        ) : (
                            <div>
                                <form onSubmit={handleSaveTemplate} style={{ marginBottom: '16px', padding: '12px', background: 'var(--bg-subtle)', borderRadius: '10px' }}>
                                    <div className="form-row">
                                        <div className="form-group">
                                            <label>Tên khoản định phí</label>
                                            <input type="text" required value={tplName} onChange={e => setTplName(e.target.value)} placeholder="VD: Thuê mặt bằng" />
                                        </div>
                                        <div className="form-group">
                                            <label>Danh mục</label>
                                            <select value={tplCategoryId} onChange={e => setTplCategoryId(e.target.value)}>
                                                {categories.filter(c => c.type === 'EXPENSE' && c.cost_type === 'FIXED').map(c => (
                                                    <option key={c.id} value={c.id}>{c.name}</option>
                                                ))}
                                            </select>
                                        </div>
                                    </div>
                                    <div className="form-row">
                                        <div className="form-group">
                                            <label>Số tiền mặc định/tháng</label>
                                            <input type="number" min="0" value={tplAmount} onChange={e => setTplAmount(e.target.value ? Number(e.target.value) : '')} />
                                        </div>
                                        <div className="form-group">
                                            <label>Ngày hạch toán (1-28)</label>
                                            <input type="number" min="1" max="28" value={tplDayOfMonth} onChange={e => setTplDayOfMonth(Number(e.target.value) || 1)} />
                                        </div>
                                    </div>
                                    <button type="submit" className="btn btn-primary btn-sm" disabled={tplSaving}>
                                        {tplSaving ? 'Đang lưu...' : editingTplId ? 'Cập nhật mẫu' : '➕ Thêm mẫu định phí'}
                                    </button>
                                </form>
                                <table className="data-table" style={{ width: '100%' }}>
                                    <thead>
                                        <tr>
                                            <th style={thS}>Tên khoản</th>
                                            <th style={{ ...thS, textAlign: 'right' }}>Mặc định</th>
                                            <th style={thS}>Thao tác</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {templates.map(t => (
                                            <tr key={t.id}>
                                                <td style={tdS}>{t.name}</td>
                                                <td style={{ ...tdS, textAlign: 'right' }}>{fmt(t.default_amount)}</td>
                                                <td style={tdS}>
                                                    <button
                                                        type="button"
                                                        className="btn btn-ghost btn-sm"
                                                        onClick={() => {
                                                            setEditingTplId(t.id);
                                                            setTplName(t.name);
                                                            setTplCategoryId(t.category_id || '11111111-0001-4000-8000-000000000001');
                                                            setTplAmount(t.default_amount);
                                                            setTplPaymentMethod(t.default_payment_method);
                                                            setTplDayOfMonth(t.day_of_month);
                                                            setTplNote(t.note || '');
                                                        }}
                                                    >
                                                        ✏️
                                                    </button>
                                                    <button type="button" className="btn btn-ghost btn-sm" style={{ color: 'var(--accent-red)' }} onClick={() => handleDeleteTemplate(t.id)}>🗑️</button>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {isAdmin && showCatModal && (
                <div className="modal-overlay" onClick={() => !catSaving && setShowCatModal(false)}>
                    <div className="modal-card" style={{ maxWidth: '520px', width: '95%' }} onClick={e => e.stopPropagation()}>
                        <h2>🏷️ Thêm Danh Mục Thu / Chi Mới</h2>
                        <form onSubmit={handleSaveNewCategory}>
                            <div className="form-row">
                                <div className="form-group">
                                    <label>Loại</label>
                                    <select value={newCatType} onChange={e => setNewCatType(e.target.value as FinancialType)}>
                                        <option value="EXPENSE">Chi phí</option>
                                        <option value="INCOME">Thu nhập khác</option>
                                    </select>
                                </div>
                                {newCatType === 'EXPENSE' && (
                                    <div className="form-group">
                                        <label>Nhóm chi phí</label>
                                        <select value={newCatCostType} onChange={e => setNewCatCostType(e.target.value as 'FIXED' | 'VARIABLE')}>
                                            <option value="VARIABLE">Biến phí</option>
                                            <option value="FIXED">Định phí</option>
                                        </select>
                                    </div>
                                )}
                            </div>
                            <div className="form-group">
                                <label>Tên danh mục</label>
                                <input type="text" required value={newCatName} onChange={e => setNewCatName(e.target.value)} placeholder="VD: Chi phí điện năng lượng mặt trời" />
                            </div>
                            <div className="form-group">
                                <label>Mô tả</label>
                                <input type="text" value={newCatDesc} onChange={e => setNewCatDesc(e.target.value)} />
                            </div>
                            <div className="modal-actions" style={{ marginTop: '16px' }}>
                                <button type="button" className="btn btn-ghost" style={{ flex: 1 }} onClick={() => setShowCatModal(false)}>Đóng</button>
                                <button type="submit" className="btn btn-primary" style={{ flex: 1 }} disabled={catSaving}>{catSaving ? 'Đang lưu...' : 'Thêm danh mục'}</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* =========================================================
                MODAL 4: XUẤT BÁO CÁO CHI TIẾT DỊCH VỤ BƠI THEO NGÀY (MỖI SHEET 1 THÁNG)
               ========================================================= */}
            {canExport && showDailyMatrixModal && (
                <div className="modal-overlay" onClick={() => !matrixExporting && setShowDailyMatrixModal(false)}>
                    <div className="modal-card" style={{ maxWidth: '520px', width: '95%' }} onClick={e => e.stopPropagation()}>
                        <h2 style={{ marginBottom: '6px' }}>📅 Xuất Báo Cáo Bơi Theo Ngày (.xlsx)</h2>
                        <p style={{ fontSize: '12.5px', color: 'var(--text-secondary)', marginTop: 0, marginBottom: '14px' }}>
                            Mỗi tháng 1 sheet · Cột ngày liên tiếp kèm hàng Thứ · Tô vàng kem Thứ Bảy/Chủ Nhật · Nhóm dịch vụ <strong>BƠI</strong> (không gồm Cầu lông/Bóng rổ).
                        </p>
                        <form onSubmit={handleExportDailyMatrix}>
                            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '12px' }}>
                                <button
                                    type="button"
                                    className={`btn btn-sm ${matrixFromMonth === `${currentYearStr}-01` && matrixToMonth === currentMonthStr ? 'btn-primary' : 'btn-outline'}`}
                                    onClick={() => {
                                        setMatrixFromMonth(`${currentYearStr}-01`);
                                        setMatrixToMonth(currentMonthStr);
                                    }}
                                >
                                    T1 → Hiện tại
                                </button>
                                <button
                                    type="button"
                                    className={`btn btn-sm ${matrixFromMonth === currentMonthStr && matrixToMonth === currentMonthStr ? 'btn-primary' : 'btn-outline'}`}
                                    onClick={() => {
                                        setMatrixFromMonth(currentMonthStr);
                                        setMatrixToMonth(currentMonthStr);
                                    }}
                                >
                                    Chỉ tháng này
                                </button>
                                <button
                                    type="button"
                                    className={`btn btn-sm ${matrixFromMonth === `${currentYearStr}-01` && matrixToMonth === `${currentYearStr}-12` ? 'btn-primary' : 'btn-outline'}`}
                                    onClick={() => {
                                        setMatrixFromMonth(`${currentYearStr}-01`);
                                        setMatrixToMonth(`${currentYearStr}-12`);
                                    }}
                                >
                                    Cả năm {currentYearStr}
                                </button>
                            </div>

                            <div className="form-row">
                                <div className="form-group">
                                    <label>Từ tháng</label>
                                    <input
                                        type="month"
                                        required
                                        value={matrixFromMonth}
                                        onChange={e => setMatrixFromMonth(e.target.value)}
                                        disabled={matrixExporting}
                                    />
                                </div>
                                <div className="form-group">
                                    <label>Đến tháng</label>
                                    <input
                                        type="month"
                                        required
                                        value={matrixToMonth}
                                        onChange={e => setMatrixToMonth(e.target.value)}
                                        disabled={matrixExporting}
                                    />
                                </div>
                            </div>

                            <div className="form-group" style={{ marginTop: '6px' }}>
                                <label style={{ marginBottom: '6px', display: 'block' }}>Chỉ tiêu hiển thị (chọn 1 hoặc cả 2)</label>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', padding: '10px 12px', borderRadius: '8px', background: 'var(--bg-secondary)', border: '1px solid var(--border-color)' }}>
                                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '13.5px', fontWeight: 500, margin: 0 }}>
                                        <input
                                            type="checkbox"
                                            checked={matrixIncludeRevenue}
                                            onChange={e => setMatrixIncludeRevenue(e.target.checked)}
                                            disabled={matrixExporting}
                                        />
                                        <span>Doanh thu thực thu (VNĐ)</span>
                                    </label>
                                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '13.5px', fontWeight: 500, margin: 0 }}>
                                        <input
                                            type="checkbox"
                                            checked={matrixIncludeQty}
                                            onChange={e => setMatrixIncludeQty(e.target.checked)}
                                            disabled={matrixExporting}
                                        />
                                        <span>Số lượng vé/gói bán ra</span>
                                    </label>
                                </div>
                            </div>

                            <div style={{ fontSize: '11.5px', color: 'var(--text-secondary)', marginTop: '10px', lineHeight: 1.5 }}>
                                Gồm các dòng: <em>Vé bơi lượt (vãng lai)</em>, <em>Vé combo 10 buổi</em>, <em>Vé tháng combo 30 buổi</em>, <em>Khóa bơi 1:1</em>, <em>Khóa bơi 1:2</em>, <em>Khóa bơi 1:4</em>, <em>Khóa bơi nhóm</em>. Nếu chọn cả 2 chỉ tiêu, mỗi sheet tháng sẽ trình bày 2 bảng (I. Doanh thu &amp; II. Số lượng) kèm công thức tổng cộng tự động.
                            </div>

                            {matrixFeedback && (
                                <div
                                    style={{
                                        marginTop: '12px',
                                        padding: '9px 12px',
                                        borderRadius: '8px',
                                        fontSize: '12.5px',
                                        background: matrixFeedback.type === 'success' ? 'rgba(22, 163, 74, 0.12)' : 'rgba(220, 38, 38, 0.12)',
                                        color: matrixFeedback.type === 'success' ? 'var(--accent-green)' : 'var(--accent-red)',
                                        border: `1px solid ${matrixFeedback.type === 'success' ? 'rgba(22, 163, 74, 0.35)' : 'rgba(220, 38, 38, 0.35)'}`,
                                    }}
                                >
                                    {matrixFeedback.type === 'success' ? '✅ ' : '⚠️ '}{matrixFeedback.text}
                                </div>
                            )}

                            <div className="modal-actions" style={{ marginTop: '16px' }}>
                                <button
                                    type="button"
                                    className="btn btn-ghost"
                                    style={{ flex: 1 }}
                                    onClick={() => setShowDailyMatrixModal(false)}
                                    disabled={matrixExporting}
                                >
                                    Đóng
                                </button>
                                <button
                                    type="submit"
                                    className="btn btn-primary"
                                    style={{ flex: 1.4 }}
                                    disabled={matrixExporting || (!matrixIncludeRevenue && !matrixIncludeQty)}
                                >
                                    {matrixExporting ? '⏳ Đang tạo file Excel...' : '📥 Tải file Excel (.xlsx)'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
