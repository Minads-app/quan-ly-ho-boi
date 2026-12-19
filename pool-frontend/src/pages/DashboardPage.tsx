/* eslint-disable @typescript-eslint/no-explicit-any, react-hooks/exhaustive-deps, react-hooks/set-state-in-effect */
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import * as XLSX from 'xlsx';
import PrintTicketModal, { type PrintTicketData } from '../components/PrintTicketModal';
import { fetchAllSupabaseRows } from '../utils/financialService';
import {
    canExportReports,
    canViewBusinessReport,
    canViewCustomerPhone,
    canViewExpensesReport,
    canViewRevenueReport,
    formatPaymentMethod,
} from '../utils/helpers';
import { PageHeader, SegmentedTabs, StatCard } from '../components/ui';

type ReportTab = 'REVENUE' | 'SESSIONS' | 'WARNINGS' | 'DAILY_PASSES' | 'MY_SALES' | 'LESSON_PACKAGES' | 'BASKETBALL';
type DateRange = 'TODAY' | 'THIS_MONTH' | 'LAST_MONTH' | 'CUSTOM';

interface TicketRow {
    id: string;
    customer_name: string | null;
    customer_phone: string | null;
    card_code: string | null;
    price_paid: number;
    sold_at: string;
    status: string;
    valid_from: string | null;
    valid_until: string | null;
    remaining_sessions: number | null;
    total_sessions: number | null;
    type_name: string;
    category: string;
    type_price: number;
    sold_by_name: string | null;
    sold_by_id: string | null;
    payment_method: string;
    lesson_class_type: string | null;
    source?: string | null;
    lesson_schedule_type: string | null;
}

interface RetailRow {
    id: string;
    product_name: string;
    quantity: number;
    subtotal: number;
    sold_at: string;
    sold_by_name: string | null;
    created_by_id: string | null;
    payment_method: string;
}

interface ExpenseRow {
    id: string;
    amount: number;
    reason: string;
    created_at: string;
    created_by_name: string | null;
}

interface ScanLogRow {
    id: string;
    scanned_at: string;
    status: string;
    ticket_id: string;
    gate_id: string | null;
    ticket: {
        customer_name: string | null;
        customer_phone: string | null;
        card_code: string | null;
        price_paid: number;
        type_name: string;
        category: string;
        sport_type?: string;
    } | null;
}

const fmt = (n: number) => new Intl.NumberFormat('vi-VN').format(n) + 'đ';
const fmtDate = (d: string | null) => d ? new Date(d).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—';
const fmtDateTime = (d: string) => { const dt = new Date(d); return dt.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) + ' ' + dt.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' }); };

const thS: React.CSSProperties = { textAlign: 'left', padding: '8px 10px', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', borderBottom: '2px solid var(--border-color)', whiteSpace: 'nowrap', position: 'sticky', top: 0, zIndex: 10, background: 'var(--bg-card)' };
const tdS: React.CSSProperties = { padding: '8px 10px', fontSize: '13px', whiteSpace: 'nowrap' };

function maskCardCode(code: string | null, isAdmin: boolean): string | null {
    if (!code) return null;
    if (isAdmin) return code;
    if (code.length <= 6) return '***';
    // Show first 5 and last 4, middle masked
    return `${code.substring(0, 5)}***${code.substring(code.length - 4)}`;
}

function TicketTable({ data, title, isAdmin, bizInfo }: { data: TicketRow[], title?: string, isAdmin?: boolean, bizInfo?: any }) {
    const [page, setPage] = useState(1);
    const [printTicket, setPrintTicket] = useState<PrintTicketData | null>(null);
    useEffect(() => setPage(1), [data]);

    const limit = 50;
    const totalPages = Math.max(1, Math.ceil(data.length / limit));
    const paginated = data.slice((page - 1) * limit, page * limit);

    return (
        <div style={{ overflowX: 'auto', overflowY: 'auto', maxHeight: '65vh', marginBottom: '24px' }}>
            {title && <h3 style={{ fontSize: '15.5px', fontWeight: 700, marginBottom: '12px', color: 'var(--text-primary)' }}>🎟️ {title} ({data.length} vé)</h3>}
            <table className="data-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                    <tr>
                        <th style={thS}>#</th><th style={thS}>Loại vé</th><th style={thS}>Khách</th><th style={thS}>Mã thẻ</th><th style={thS}>Thanh toán</th><th style={thS}>Giá bán</th><th style={thS}>Người bán</th><th style={thS}>Thời gian</th>
                        {isAdmin && <th style={thS}>Thao tác</th>}
                    </tr>
                </thead>
                <tbody>
                    {data.length === 0 ? (
                        <tr><td colSpan={isAdmin ? 9 : 8} style={{ textAlign: 'center', padding: '32px', color: 'var(--text-secondary)' }}>Không có dữ liệu.</td></tr>
                    ) : paginated.map((t, i) => {
                        const actualIdx = (page - 1) * limit + i + 1;
                        return (
                            <tr key={t.id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                                <td style={tdS}>{actualIdx}</td>
                                <td style={tdS}>
                                    <span style={{ background: t.category === 'DAILY' ? '#dcfce7' : t.category === 'MONTHLY' ? '#dbeafe' : t.category === 'LESSON' ? '#fce7f3' : '#fef3c7', color: t.category === 'DAILY' ? '#166534' : t.category === 'MONTHLY' ? '#1d4ed8' : t.category === 'LESSON' ? '#be185d' : '#92400e', padding: '2px 8px', borderRadius: '12px', fontSize: '11px', fontWeight: 600 }}>
                                        {t.category === 'LESSON' ? `[Học Bơi] ${t.type_name}` : t.category === 'MULTI' ? `[Nhiều buổi] ${t.type_name}` : t.type_name}
                                    </span>
                                </td>
                                <td style={tdS}>{t.customer_name || 'Khách lẻ'}</td>
                                <td style={tdS}>{t.card_code ? <code style={{ background: 'var(--bg-hover)', padding: '2px 6px', borderRadius: '4px', fontSize: '12px' }}>{maskCardCode(t.card_code, isAdmin || false)}</code> : '—'}</td>
                                <td style={tdS}>{formatPaymentMethod(t.payment_method, true)}</td>
                                <td style={{ ...tdS, textAlign: 'right', fontWeight: 600 }}>{fmt(t.price_paid)}</td>
                                <td style={tdS}>{t.sold_by_name}</td>
                                <td style={tdS}>{fmtDateTime(t.sold_at)}</td>
                                {isAdmin && (
                                    <td style={tdS}>
                                        <button className="btn btn-outline btn-sm" onClick={() => setPrintTicket(t as any)}>🖨️ In Lại</button>
                                    </td>
                                )}
                            </tr>
                        );
                    })}
                    {data.length > 0 && (
                        <tr style={{ background: 'var(--bg-hover)', fontWeight: 700 }}>
                            <td colSpan={5} style={{ ...tdS, textAlign: 'right' }}>TỔNG CỘNG ({data.length} vé)</td>
                            <td style={{ ...tdS, textAlign: 'right', color: '#10b981', fontSize: '15px' }}>{fmt(data.reduce((s, t) => s + t.price_paid, 0))}</td>
                            <td colSpan={isAdmin ? 3 : 2} style={tdS}></td>
                        </tr>
                    )}
                </tbody>
            </table>
            {totalPages > 1 && (
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center', justifyContent: 'center', marginTop: '16px', padding: '12px' }}>
                    <button className="btn btn-outline btn-sm" disabled={page === 1} onClick={() => setPage(page - 1)}>Trước</button>
                    <span style={{ fontSize: '13px', fontWeight: 600 }}>Trang {page} / {totalPages}</span>
                    <button className="btn btn-outline btn-sm" disabled={page === totalPages} onClick={() => setPage(page + 1)}>Sau</button>
                </div>
            )}
            {printTicket && (
                <PrintTicketModal
                    isOpen={true}
                    onClose={() => setPrintTicket(null)}
                    ticket={printTicket}
                    bizInfo={bizInfo}
                />
            )}
        </div>
    );
}

function RetailTable({ data }: { data: RetailRow[] }) {
    const [page, setPage] = useState(1);
    useEffect(() => setPage(1), [data]);

    const limit = 50;
    const totalPages = Math.max(1, Math.ceil(data.length / limit));
    const paginated = data.slice((page - 1) * limit, page * limit);
    const totalQty = data.reduce((s, r) => s + r.quantity, 0);

    return (
        <div style={{ overflowX: 'auto', overflowY: 'auto', maxHeight: '65vh', marginBottom: '24px' }}>
            <h3 style={{ fontSize: '15.5px', fontWeight: 700, marginBottom: '12px', color: 'var(--text-primary)' }}>🛒 Sản Phẩm Bán Lẻ Đã Bán ({totalQty} món)</h3>
            <table className="data-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                    <tr>
                        <th style={thS}>#</th><th style={thS}>Sản phẩm</th><th style={thS}>Số lượng</th><th style={thS}>Thanh toán</th><th style={thS}>Thành tiền</th><th style={thS}>Người bán</th><th style={thS}>Thời gian</th>
                    </tr>
                </thead>
                <tbody>
                    {data.length === 0 ? (
                        <tr><td colSpan={7} style={{ textAlign: 'center', padding: '32px', color: 'var(--text-secondary)' }}>Không có giao dịch bán lẻ.</td></tr>
                    ) : paginated.map((r, i) => {
                        const actualIdx = (page - 1) * limit + i + 1;
                        return (
                            <tr key={r.id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                                <td style={tdS}>{actualIdx}</td>
                                <td style={tdS}><span style={{ fontWeight: 500 }}>{r.product_name}</span></td>
                                <td style={{ ...tdS, textAlign: 'center', fontWeight: 600 }}>{r.quantity}</td>
                                <td style={tdS}>{formatPaymentMethod(r.payment_method, true)}</td>
                                <td style={{ ...tdS, textAlign: 'right', fontWeight: 600 }}>{fmt(r.subtotal)}</td>
                                <td style={tdS}>{r.sold_by_name}</td>
                                <td style={tdS}>{fmtDateTime(r.sold_at)}</td>
                            </tr>
                        );
                    })}
                    {data.length > 0 && (
                        <tr style={{ background: 'var(--bg-hover)', fontWeight: 700 }}>
                            <td colSpan={3} style={{ ...tdS, textAlign: 'right' }}>TỔNG CỘNG ({totalQty} món)</td>
                            <td></td>
                            <td style={{ ...tdS, textAlign: 'right', color: '#10b981', fontSize: '15px' }}>{fmt(data.reduce((s, r) => s + r.subtotal, 0))}</td>
                            <td colSpan={2} style={tdS}></td>
                        </tr>
                    )}
                </tbody>
            </table>
            {totalPages > 1 && (
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center', justifyContent: 'center', marginTop: '16px', padding: '12px' }}>
                    <button className="btn btn-outline btn-sm" disabled={page === 1} onClick={() => setPage(page - 1)}>Trước</button>
                    <span style={{ fontSize: '13px', fontWeight: 600 }}>Trang {page} / {totalPages}</span>
                    <button className="btn btn-outline btn-sm" disabled={page === totalPages} onClick={() => setPage(page + 1)}>Sau</button>
                </div>
            )}
        </div>
    );
}

function computePresetDateBounds(range: 'TODAY' | 'THIS_MONTH' | 'LAST_MONTH'): { from: string; to: string } {
    const now = new Date();
    const pad = (n: number) => n.toString().padStart(2, '0');
    const todayStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    if (range === 'TODAY') {
        return { from: todayStr, to: todayStr };
    }
    if (range === 'THIS_MONTH') {
        return { from: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-01`, to: todayStr };
    }
    const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const lastDay = new Date(now.getFullYear(), now.getMonth(), 0);
    return {
        from: `${lastMonth.getFullYear()}-${pad(lastMonth.getMonth() + 1)}-01`,
        to: `${lastDay.getFullYear()}-${pad(lastDay.getMonth() + 1)}-${pad(lastDay.getDate())}`,
    };
}

export default function DashboardPage() {
    const { profile } = useAuth();
    const isAdmin = profile?.role === 'ADMIN';
    const canViewRevenue = canViewRevenueReport(profile);
    const canViewBusiness = canViewBusinessReport(profile);
    const showExpenses = canViewExpensesReport(profile);
    const canExport = canExportReports(profile);
    const showPhone = canViewCustomerPhone(profile);

    const [activeTab, setActiveTab] = useState<ReportTab>(() => (canViewRevenue ? 'REVENUE' : 'MY_SALES'));
    const [dateRange, setDateRange] = useState<DateRange>('TODAY');
    const [draftFrom, setDraftFrom] = useState('');
    const [draftTo, setDraftTo] = useState('');
    const [appliedBounds, setAppliedBounds] = useState<{ from: string; to: string }>(() => computePresetDateBounds('TODAY'));
    const fromInputRef = useRef<HTMLInputElement>(null);
    const toInputRef = useRef<HTMLInputElement>(null);
    const [tickets, setTickets] = useState<TicketRow[]>([]);
    const [retailItems, setRetailItems] = useState<RetailRow[]>([]);
    const [expenses, setExpenses] = useState<ExpenseRow[]>([]);
    const [scanLogs, setScanLogs] = useState<ScanLogRow[]>([]);
    const [scanLogsError, setScanLogsError] = useState<string | null>(null);

    // --- CANCELLATION STATE ---
    const [ticketToCancel, setTicketToCancel] = useState<TicketRow | null>(null);
    const [cancelReason, setCancelReason] = useState('');
    const [cancelling, setCancelling] = useState(false);

    async function handleCancelTicket(e: React.FormEvent) {
        e.preventDefault();
        if (!ticketToCancel || !profile) return;
        if (!cancelReason.trim()) {
            alert('Vui lòng nhập lý do hủy vé!');
            return;
        }

        setCancelling(true);
        const { data, error } = await supabase.rpc('cancel_ticket', {
            p_ticket_id: ticketToCancel.id,
            p_reason: cancelReason.trim(),
            p_cancelled_by: profile.id
        });

        setCancelling(false);

        if (error || !data?.success) {
            alert('Lỗi hủy vé: ' + (error?.message || data?.message || 'Có lỗi xảy ra'));
            return;
        }

        alert('✅ ' + data.message);
        setTicketToCancel(null);
        setCancelReason('');
        fetchTickets(); // Refresh table
    }

    const [loading, setLoading] = useState(false);

    // Business Info for Printing
    const [bizInfo, setBizInfo] = useState<{ name: string; address: string; phone: string; logo: string }>({
        name: 'Hệ Thống Vé Bơi', address: '', phone: '', logo: ''
    });

    const [dailyPassFilter, setDailyPassFilter] = useState<'ALL' | 'UNUSED' | 'VERIFIED' | 'EXPIRED' | 'CANCELLED'>('ALL');
    const [dailyPassSearch, setDailyPassSearch] = useState('');
    const [dailyScanMap, setDailyScanMap] = useState<Record<string, string>>({});

    // Compute date range (chỉ trả về khoảng ngày đã xác nhận để tránh tải lại khi đang gõ)
    function getDateBounds(): { from: string; to: string } {
        return appliedBounds;
    }

    function handleSelectDateRange(nextRange: DateRange) {
        setDateRange(nextRange);
        if (nextRange !== 'CUSTOM') {
            setAppliedBounds(computePresetDateBounds(nextRange));
        }
    }

    function applyCustomRange() {
        if (!draftFrom) {
            fromInputRef.current?.focus();
            return;
        }
        if (!draftTo) {
            toInputRef.current?.focus();
            return;
        }
        if (draftFrom > draftTo) {
            const f = draftTo;
            const t = draftFrom;
            setDraftFrom(f);
            setDraftTo(t);
            setAppliedBounds({ from: f, to: t });
        } else {
            setAppliedBounds({ from: draftFrom, to: draftTo });
        }
    }

    async function fetchBusinessInfo() {
        const { data } = await supabase.from('system_settings').select('key, value');
        if (data) {
            const info: Record<string, string> = {};
            data.forEach(r => {
                let val = r.value;
                try {
                    val = typeof val === 'string' ? val.replace(/^"|"$/g, '') : JSON.parse(JSON.stringify(val)).replace(/^"|"$/g, '');
                } catch {
                    val = typeof val === 'string' ? val : String(val);
                }
                info[r.key] = val;
            });
            setBizInfo({
                name: info.business_name || 'Hệ Thống Vé Bơi',
                address: info.business_address || '',
                phone: info.business_phone || '',
                logo: info.business_logo || ''
            });
        }
    }

    async function fetchTickets() {
        setLoading(true);
        const { from, to } = getDateBounds();

        const { data, error } = await fetchAllSupabaseRows<any>((fromIdx, toIdx) =>
            supabase
                .from('tickets')
                .select(`
                    id, customer_name, customer_phone, card_code, price_paid, sold_at, status,
                    valid_from, valid_until, remaining_sessions, total_sessions, payment_method, sold_by, source,
                    ticket_types!inner (name, category, price, lesson_class_type, lesson_schedule_type, student_count),
                    profiles:sold_by (full_name),
                    customers:customer_id (full_name)
                `)
                .gte('sold_at', from + 'T00:00:00+07:00')
                .lte('sold_at', to + 'T23:59:59+07:00')
                .order('sold_at', { ascending: false })
                .order('id', { ascending: true })
                .range(fromIdx, toIdx)
        );

        if (error) {
            console.error('Error:', error);
            setTickets([]);
        } else {
            const today = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Ho_Chi_Minh' }));
            const todayStr = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');

            const mapped = (data || []).map((t: any) => {
                let computedStatus = t.status;

                // Vé DAILY chưa quét mà valid_until đã qua ngày hôm nay → hết hạn
                if (t.ticket_types?.category === 'DAILY' && computedStatus === 'UNUSED' && t.valid_until && t.valid_until < todayStr) {
                    computedStatus = 'EXPIRED';
                }

                return {
                    id: t.id,
                    customer_name: t.customers?.full_name || t.customer_name,
                    customer_phone: t.customer_phone,
                    card_code: t.card_code,
                    price_paid: t.price_paid,
                    sold_at: t.sold_at,
                    status: computedStatus,
                    valid_from: t.valid_from,
                    valid_until: t.valid_until,
                    remaining_sessions: t.remaining_sessions,
                    total_sessions: t.total_sessions,
                    type_name: t.ticket_types?.name || '',
                    category: t.ticket_types?.category || '',
                    type_price: t.ticket_types?.price || 0,
                    sold_by_name: t.profiles?.full_name || '—',
                    sold_by_id: t.sold_by,
                    payment_method: t.payment_method || 'CASH',
                    lesson_class_type: t.ticket_types?.lesson_class_type || null,
                    lesson_schedule_type: t.ticket_types?.lesson_schedule_type || null,
                    student_count: t.ticket_types?.student_count || null,
                    source: t.source
                };
            });
            setTickets(mapped);
        }
        setLoading(false);
    }

    async function fetchRetailItems() {
        const { from, to } = getDateBounds();

        const { data, error } = await fetchAllSupabaseRows<any>((fromIdx, toIdx) =>
            supabase
                .from('order_items')
                .select(`
                    id, product_id, quantity, subtotal, created_at,
                    products(name),
                    orders!inner(id, created_at, payment_method, created_by, profiles:created_by(full_name))
                `)
                .not('product_id', 'is', null)
                .gte('orders.created_at', from + 'T00:00:00+07:00')
                .lte('orders.created_at', to + 'T23:59:59+07:00')
                .order('created_at', { ascending: false })
                .order('id', { ascending: true })
                .range(fromIdx, toIdx)
        );
        if (error) {
            console.error('Error fetching retail:', error);
            setRetailItems([]);
        } else {
            const mapped: RetailRow[] = [];

            (data || []).forEach((item: any) => {
                const ord = Array.isArray(item.orders) ? item.orders[0] : item.orders;
                const prod = Array.isArray(item.products) ? item.products[0] : item.products;
                if (!ord || !prod) return;
                const ordProfile = Array.isArray(ord.profiles) ? ord.profiles[0] : ord.profiles;

                mapped.push({
                    id: item.id,
                    product_name: prod.name,
                    quantity: item.quantity,
                    subtotal: item.subtotal,
                    sold_at: ord.created_at || item.created_at,
                    sold_by_name: ordProfile?.full_name || '—',
                    created_by_id: ord.created_by,
                    payment_method: ord.payment_method || 'CASH'
                });
            });
            setRetailItems(mapped);
        }
    }

    async function fetchExpenses() {
        const { from, to } = getDateBounds();

        const { data, error } = await fetchAllSupabaseRows<any>((fromIdx, toIdx) =>
            supabase
                .from('expenses')
                .select(`
                    id, amount, reason, created_at,
                    profiles:created_by (full_name)
                `)
                .gte('created_at', from + 'T00:00:00+07:00')
                .lte('created_at', to + 'T23:59:59+07:00')
                .order('created_at', { ascending: false })
                .order('id', { ascending: true })
                .range(fromIdx, toIdx)
        );

        if (error) {
            console.error('Error fetching expenses:', error);
            setExpenses([]);
        } else {

            const mapped = (data || []).map((e: any) => ({
                id: e.id,
                amount: e.amount,
                reason: e.reason,
                created_at: e.created_at,
                created_by_name: e.profiles?.full_name || '—'
            }));
            setExpenses(mapped);
        }
    }

    async function fetchScanLogs() {
        setLoading(true);
        setScanLogsError(null);
        const { from, to } = getDateBounds();

        const { data, error } = await fetchAllSupabaseRows<any>((fromIdx, toIdx) =>
            supabase
                .from('scan_logs')
                .select(`
                    id, scanned_at, direction, success, ticket_id, gate_id,
                    tickets (
                        customer_name, customer_phone, card_code, price_paid,
                        ticket_types (name, category, sport_type),
                        customers:customer_id (full_name)
                    )
                `)
                .eq('direction', 'IN')
                .eq('success', true)
                .gte('scanned_at', from + 'T00:00:00+07:00')
                .lte('scanned_at', to + 'T23:59:59+07:00')
                .order('scanned_at', { ascending: false })
                .order('id', { ascending: true })
                .range(fromIdx, toIdx)
        );

        if (error) {
            console.error('Error fetching scan logs:', error);
            setScanLogsError(error.message || 'Không thể tải dữ liệu lượt quét cổng.');
            setScanLogs([]);
        } else {

            const mapped = (data || []).map((row: any) => ({
                id: row.id,
                scanned_at: row.scanned_at,
                status: row.direction,
                ticket_id: row.ticket_id,
                gate_id: row.gate_id || null,
                ticket: row.tickets ? {
                    customer_name: row.tickets.customers?.full_name || row.tickets.customer_name,
                    customer_phone: row.tickets.customer_phone,
                    card_code: row.tickets.card_code,
                    price_paid: row.tickets.price_paid,
                    type_name: row.tickets.ticket_types?.name || 'Không rõ',
                    category: row.tickets.ticket_types?.category || 'UNKNOWN',
                    sport_type: row.tickets.ticket_types?.sport_type || 'SWIMMING'
                } : null
            }));
            setScanLogs(mapped);
        }
        setLoading(false);
    }

    // --- WARNINGS: Fetch all active passes ---
    const [warningTickets, setWarningTickets] = useState<TicketRow[]>([]);

    async function fetchWarnings() {
        setLoading(true);
        const { data } = await supabase
            .from('tickets')
            .select(`
                id, customer_name, customer_phone, card_code, price_paid, sold_at, status,
                valid_from, valid_until, remaining_sessions, total_sessions, payment_method, sold_by,
                ticket_types!inner (name, category, price, lesson_class_type, lesson_schedule_type),
                profiles:sold_by (full_name),
                customers:customer_id (full_name)
            `)
            .in('ticket_types.category', ['MONTHLY', 'MULTI', 'LESSON'])
            .neq('status', 'EXPIRED')
            .order('valid_until', { ascending: true });


        const mapped = (data || []).map((t: any) => ({
            id: t.id,
            customer_name: t.customers?.full_name || t.customer_name,
            customer_phone: t.customer_phone,
            card_code: t.card_code,
            price_paid: t.price_paid,
            sold_at: t.sold_at,
            status: t.status,
            valid_from: t.valid_from,
            valid_until: t.valid_until,
            remaining_sessions: t.remaining_sessions,
            total_sessions: t.total_sessions,
            type_name: t.ticket_types?.name || '',
            category: t.ticket_types?.category || '',
            type_price: t.ticket_types?.price || 0,
            sold_by_name: t.profiles?.full_name || '—',
            sold_by_id: t.sold_by,
            payment_method: t.payment_method || 'CASH',
            lesson_class_type: t.ticket_types?.lesson_class_type || null,
            lesson_schedule_type: t.ticket_types?.lesson_schedule_type || null
        }));

        // Filter: expiring within 7 days OR remaining_sessions <= 3
        const now = new Date();
        const sevenDaysLater = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
        const filtered = mapped.filter(t => {
            const expiringSoon = t.valid_until && new Date(t.valid_until) <= sevenDaysLater;
            const lowSessions = t.remaining_sessions !== null && t.remaining_sessions <= 3;
            return expiringSoon || lowSessions;
        });

        setWarningTickets(filtered);
        setLoading(false);
    }


    async function fetchDailyScanMap() {
        const { from, to } = getDateBounds();
        const { data } = await fetchAllSupabaseRows<any>((fromIdx, toIdx) =>
            supabase
                .from('scan_logs')
                .select('id, ticket_id, scanned_at')
                .eq('direction', 'IN')
                .eq('success', true)
                .gte('scanned_at', from + 'T00:00:00+07:00')
                .lte('scanned_at', to + 'T23:59:59+07:00')
                .order('scanned_at', { ascending: true })
                .order('id', { ascending: true })
                .range(fromIdx, toIdx)
        );

        if (data) {
            const map: Record<string, string> = {};
            data.forEach((row: any) => {
                if (!map[row.ticket_id]) map[row.ticket_id] = row.scanned_at;
            });
            setDailyScanMap(map);
        }
    }

    useEffect(() => {
        if (!canViewRevenue && activeTab === 'REVENUE') {
            setActiveTab('MY_SALES');
        }
    }, [canViewRevenue, activeTab]);

    useEffect(() => {
        fetchTickets();
        fetchRetailItems();
        if (showExpenses) {
            fetchExpenses();
        } else {
            setExpenses([]);
        }
        if (activeTab === 'SESSIONS' || activeTab === 'BASKETBALL') fetchScanLogs();
        if (activeTab === 'DAILY_PASSES') fetchDailyScanMap();
        fetchBusinessInfo();
    }, [appliedBounds.from, appliedBounds.to, activeTab, showExpenses]);

    useEffect(() => {
        if (activeTab === 'WARNINGS') fetchWarnings();

    }, [activeTab]);

    // --- Computed data ---
    const dailyTickets = tickets.filter(t => t.category === 'DAILY');
    const activeRevenueTickets = tickets.filter(t => t.status !== 'CANCELLED');

    const totalTicketRevenue = activeRevenueTickets.reduce((s, t) => s + t.price_paid, 0);
    const totalRetailRevenue = retailItems.reduce((s, r) => s + r.subtotal, 0);
    const totalRevenue = totalTicketRevenue + totalRetailRevenue;

    const revCash = activeRevenueTickets.filter(t => t.payment_method === 'CASH').reduce((s, t) => s + t.price_paid, 0) + retailItems.filter(r => r.payment_method === 'CASH').reduce((s, r) => s + r.subtotal, 0);
    const revTransfer = activeRevenueTickets.filter(t => t.payment_method === 'TRANSFER').reduce((s, t) => s + t.price_paid, 0) + retailItems.filter(r => r.payment_method === 'TRANSFER').reduce((s, r) => s + r.subtotal, 0);
    const revTransferCompany = activeRevenueTickets.filter(t => t.payment_method === 'TRANSFER_COMPANY').reduce((s, t) => s + t.price_paid, 0) + retailItems.filter(r => r.payment_method === 'TRANSFER_COMPANY').reduce((s, r) => s + r.subtotal, 0);
    const revCard = activeRevenueTickets.filter(t => t.payment_method === 'CARD').reduce((s, t) => s + t.price_paid, 0) + retailItems.filter(r => r.payment_method === 'CARD').reduce((s, r) => s + r.subtotal, 0);

    // --- PRINT A4 Landscape ---
    function handlePrintReport(title: string, tableHtml: string) {
        const now = new Date();
        const printDate = now.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
        const signatureFooter = `
            <div style="display:flex; justify-content:space-between; margin-top:40px; padding:0 24px; page-break-inside:avoid;">
                <div style="text-align:center; min-width:160px;">
                    <div style="font-weight:700; margin-bottom:4px;">Người lập</div>
                    <div style="font-size:10px; font-style:italic; color:#666;">(Ký và ghi rõ họ tên)</div>
                    <div style="height:60px;"></div>
                </div>
                <div style="text-align:center; min-width:160px;">
                    <div style="font-weight:700; margin-bottom:4px;">Kế toán</div>
                    <div style="font-size:10px; font-style:italic; color:#666;">(Ký và ghi rõ họ tên)</div>
                    <div style="height:60px;"></div>
                </div>
                <div style="text-align:center; min-width:160px;">
                    <div style="font-weight:700; margin-bottom:4px;">Quản lý</div>
                    <div style="font-size:10px; font-style:italic; color:#666;">(Ký và ghi rõ họ tên)</div>
                    <div style="height:60px;"></div>
            </div>`;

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
            alert('Không thể khởi tạo trình in bộ nhớ tạm.');
            return;
        }

        win.document.open();
        win.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${title}</title>
        <style>
            @page { size: A4 landscape; margin: 10mm; }
            * { margin: 0; padding: 0; box-sizing: border-box; }
            body { font-family: 'Times New Roman', Times, serif; font-size: 13px; color: #000; padding: 20px; }
            .header { display: flex; align-items: center; margin-bottom: 24px; border-bottom: 2px solid #333; padding-bottom: 12px; }
            .header img { max-height: 60px; margin-right: 16px; object-fit: contain; }
            .header-info h1 { font-size: 18px; text-transform: uppercase; margin-bottom: 4px; }
            .header-info p { margin: 2px 0; font-size: 12px; }
            .report-title { text-align: center; margin-bottom: 20px; }
            .report-title h2 { font-size: 20px; margin-bottom: 4px; text-transform: uppercase; }
            .subtitle { font-size: 12px; color: #666; margin-bottom: 16px; text-align: center; font-style: italic; }
            table { width: 100%; border-collapse: collapse; margin-top: 12px; }
            th, td { border: 1px solid #999; padding: 6px 8px; text-align: left; font-size: 12px; }
            th { background: #f0f0f0; font-weight: 700; }
            .total-row { font-weight: 900; background: #e8f5e9; }
            .footer { margin-top: 16px; font-size: 10px; color: #999; text-align: center; }
            @media print { * { color: #000 !important; background: transparent !important; filter: grayscale(100%) !important; } }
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
            ${signatureFooter}
            <p class="footer">${bizInfo.name} — Phầm mềm quản lý bán vé tự động</p>
            <div style="text-align: center; margin-top: 32px; font-size: 10px; color: #888; font-style: italic;">Phần mềm quản lý bởi Minads Soft</div>
        </body></html>`);
        win.document.close();
        
        setTimeout(() => {
            win.focus();
            win.print();
            setTimeout(() => {
                document.body.removeChild(iframe);
            }, 500);
        }, 300);
    }

    // --- EXCEL EXPORT (.xlsx) ---
    function exportExcel(filename: string, headers: string[], rows: string[][]) {
        const wsData = [headers, ...rows];
        const ws = XLSX.utils.aoa_to_sheet(wsData);

        // Auto-fit column widths
        const colWidths = headers.map((h, i) => {
            const maxLen = Math.max(h.length, ...rows.map(r => (r[i] || '').length));
            return { wch: Math.min(maxLen + 2, 40) };
        });
        ws['!cols'] = colWidths;

        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Báo cáo');
        XLSX.writeFile(wb, filename + '.xlsx');
    }

    // --- RENDER HELPERS ---
    function renderDateFilter() {
        const hasPendingCustom = Boolean(
            dateRange === 'CUSTOM' &&
            draftFrom &&
            draftTo &&
            (draftFrom !== appliedBounds.from || draftTo !== appliedBounds.to)
        );
        return (
            <div className="ui-filter-bar">
                <SegmentedTabs
                    size="sm"
                    tabs={[
                        { key: 'TODAY', label: 'Hôm nay' },
                        { key: 'THIS_MONTH', label: 'Tháng này' },
                        { key: 'LAST_MONTH', label: 'Tháng trước' },
                        { key: 'CUSTOM', label: 'Tùy chọn' },
                    ]}
                    activeKey={dateRange}
                    onChange={(k) => handleSelectDateRange(k as DateRange)}
                />
                {dateRange === 'CUSTOM' && (
                    <>
                        <input
                            ref={fromInputRef}
                            type="date"
                            className="ui-date-input"
                            value={draftFrom}
                            onChange={e => setDraftFrom(e.target.value)}
                            onKeyDown={e => {
                                if (e.key === 'Enter') {
                                    e.preventDefault();
                                    applyCustomRange();
                                }
                            }}
                        />
                        <span style={{ color: 'var(--text-secondary)' }}>→</span>
                        <input
                            ref={toInputRef}
                            type="date"
                            className="ui-date-input"
                            value={draftTo}
                            onChange={e => setDraftTo(e.target.value)}
                            onKeyDown={e => {
                                if (e.key === 'Enter') {
                                    e.preventDefault();
                                    applyCustomRange();
                                }
                            }}
                        />
                        <button
                            type="button"
                            className={`btn btn-sm ${hasPendingCustom ? 'btn-primary' : 'btn-outline'}`}
                            onClick={applyCustomRange}
                            title="Chọn xong khoảng ngày và nhấn Enter để tải dữ liệu"
                        >
                            Áp dụng ↵
                        </button>
                    </>
                )}
            </div>
        );
    }

    function renderRevenueTab() {
        const { from, to } = getDateBounds();

        const countDaily = activeRevenueTickets.filter(t => t.category === 'DAILY').length;
        const countMultiMonthly = activeRevenueTickets.filter(t => t.category === 'MULTI' || t.category === 'MONTHLY').length;
        const countLesson = activeRevenueTickets.filter(t => t.category === 'LESSON').length;
        const countRetail = retailItems.reduce((s, r) => s + r.quantity, 0);
        const countExpenses = expenses.length;

        const totalExpenses = expenses.reduce((s, e) => s + e.amount, 0);

        const tableHtml = `<table><thead><tr><th>STT</th><th>Loại vé</th><th>Khách hàng</th>${showPhone ? '<th>SĐT</th>' : ''}<th>Mã thẻ</th><th>H/T Thanh toán</th><th>Giá bán</th><th>Người bán</th><th>Thời gian</th></tr></thead><tbody>
            ${activeRevenueTickets.map((t, i) => {
            const paymentStr = formatPaymentMethod(t.payment_method);
            const displayType = t.category === 'LESSON' ? `[Học Bơi] ${t.type_name}` : t.category === 'MULTI' ? `[Nhiều buổi] ${t.type_name}` : t.category === 'MONTHLY' ? `[Vé tháng] ${t.type_name}` : t.type_name;
            return `<tr><td>${i + 1}</td><td>${displayType}</td><td>${t.customer_name || 'Khách lẻ'}</td>${showPhone ? `<td>${t.customer_phone || ''}</td>` : ''}<td>${maskCardCode(t.card_code, isAdmin || false) || ''}</td><td>${paymentStr}</td><td style="text-align:right">${fmt(t.price_paid)}</td><td>${t.sold_by_name}</td><td>${fmtDateTime(t.sold_at)}</td></tr>`;
        }).join('')}
            <tr class="total-row"><td colspan="${showPhone ? 6 : 5}">TỔNG CỘNG VÉ (${activeRevenueTickets.length} vé)</td><td style="text-align:right">${fmt(totalTicketRevenue)}</td><td colspan="2"></td></tr>
            </tbody></table>
            
            ${retailItems.length > 0 ? `
            <h3 style="margin-top: 24px; margin-bottom: 8px;">🛒 Sản Phẩm Bán Lẻ</h3>
            <table><thead><tr><th>STT</th><th>Sản phẩm</th><th>Số lượng</th><th>H/T Thanh toán</th><th>Thành tiền</th><th>Người bán</th><th>Thời gian</th></tr></thead><tbody>
            ${retailItems.map((r, i) => `<tr><td>${i + 1}</td><td>${r.product_name}</td><td>${r.quantity}</td><td>${formatPaymentMethod(r.payment_method)}</td><td style="text-align:right">${fmt(r.subtotal)}</td><td>${r.sold_by_name}</td><td>${fmtDateTime(r.sold_at)}</td></tr>`).join('')}
            <tr class="total-row"><td colspan="4">TỔNG CỘNG SẢN PHẨM (${countRetail} món)</td><td style="text-align:right">${fmt(totalRetailRevenue)}</td><td colspan="2"></td></tr>
            </tbody></table>
            ` : ''}
            
            ${showExpenses && expenses.length > 0 ? `
            <h3 style="margin-top: 24px; margin-bottom: 8px;">💵 Phiếu Chi Tiền Mặt</h3>
            <table><thead><tr><th>STT</th><th>Thời gian</th><th>Lý do chi</th><th>Người lập phiếu</th><th>Số tiền chi</th></tr></thead><tbody>
            ${expenses.map((e, i) => `<tr><td>${i + 1}</td><td>${fmtDateTime(e.created_at)}</td><td>${e.reason}</td><td>${e.created_by_name}</td><td style="text-align:right; color: red;">-${fmt(e.amount)}</td></tr>`).join('')}
            <tr class="total-row"><td colspan="4">TỔNG CHI TIỀN MẶT (${countExpenses} phiếu)</td><td style="text-align:right; color:red;">-${fmt(totalExpenses)}</td></tr>
            </tbody></table>
            ` : ''}
            
            <div style="display:flex; justify-content:space-between; margin-top:24px; gap: 24px;">
                <div style="padding: 16px; border: 1px solid #999; flex: 1; font-weight: bold; line-height: 1.8;">
                    <h3 style="margin-bottom: 8px; font-size: 14px; text-transform: uppercase;">Thống kê Hạng Mục Vé</h3>
                    <div style="display:flex; justify-content:space-between; color: #3b82f6;"><span>Vé Lẻ (QR):</span> <span>${countDaily} vé</span></div>
                    <div style="display:flex; justify-content:space-between; color: #f59e0b;"><span>Gói Bơi (Tháng/Lượt):</span> <span>${countMultiMonthly} vé</span></div>
                    <div style="display:flex; justify-content:space-between; color: #ec4899;"><span>Khách Học Bơi:</span> <span>${countLesson} vé</span></div>
                    <div style="display:flex; justify-content:space-between; color: #8b5cf6;"><span>Sản Phẩm Bán Lẻ:</span> <span>${countRetail} món</span></div>
                    <div style="display:flex; justify-content:space-between; border-top: 1px solid #ccc; margin-top: 8px; padding-top: 8px; color: #000;"><span>TỔNG VÉ BÁN:</span> <span>${activeRevenueTickets.length} vé</span></div>
                </div>

                <div style="padding: 16px; border: 1px solid #999; flex: 1; font-weight: bold; line-height: 1.8;">
                    <h3 style="margin-bottom: 8px; font-size: 14px; text-transform: uppercase;">Thống kê Thanh Toán</h3>
                    <div style="display:flex; justify-content:space-between; color: #64748b;"><span>Thu tiền mặt:</span> <span>${fmt(revCash)}</span></div>
                    <div style="display:flex; justify-content:space-between; color: #d97706;"><span>Thu chuyển khoản:</span> <span>${fmt(revTransfer)}</span></div>
                    <div style="display:flex; justify-content:space-between; color: #8b5cf6;"><span>Thu quẹt thẻ POS:</span> <span>${fmt(revCard)}</span></div>
                    <div style="display:flex; justify-content:space-between; color: #0284c7;"><span>Thu CK Công ty:</span> <span>${fmt(revTransferCompany)}</span></div>
                    ${showExpenses ? `<div style="display:flex; justify-content:space-between; color: #ef4444; border-top: 1px dashed #ccc; margin-top: 4px; padding-top: 4px;"><span>Chi tiền mặt:</span> <span>-${fmt(totalExpenses)}</span></div>` : ''}
                    <div style="display:flex; justify-content:space-between; color: #10b981; border-top: 1px solid #ccc; margin-top: 8px; padding-top: 8px;"><span>${showExpenses ? 'TỔNG THU (ĐÃ TRỪ CHI):' : 'TỔNG DOANH THU:'}</span> <span>${fmt(showExpenses ? totalRevenue - totalExpenses : totalRevenue)}</span></div>
                </div>
            </div>`;

        return (
            <>
                {renderDateFilter()}
                <div className="stats-grid">
                    <StatCard label={showExpenses ? 'Thực thu (Đã trừ chi)' : 'Tổng Doanh thu'} value={fmt(showExpenses ? totalRevenue - totalExpenses : totalRevenue)} tone="green" />
                    <StatCard label="Doanh thu Vé" value={fmt(totalTicketRevenue)} tone="blue" />
                    <StatCard label="Doanh thu SP" value={fmt(totalRetailRevenue)} tone="purple" />
                    <StatCard label="Thu tiền mặt" value={fmt(revCash)} tone="neutral" />
                    <StatCard label="Thu CK & Thẻ" value={fmt(revTransfer + revTransferCompany + revCard)} tone="amber" />
                    {showExpenses && <StatCard label="Chi tiền mặt" value={`-${fmt(totalExpenses)}`} tone="red" />}
                </div>
                {canExport && (
                    <div style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}>
                        <button className="btn btn-secondary" onClick={() => handlePrintReport(`Báo cáo Doanh thu (${from} → ${to})`, tableHtml)}>🖨️ In A4</button>
                        <button className="btn btn-secondary" onClick={() => exportExcel(`doanh_thu_${from}_${to}`,
                            showPhone
                                ? ['STT', 'Loại vé', 'Khách hàng', 'SĐT', 'Mã thẻ', 'H/T Thanh toán', 'Giá bán', 'Người bán', 'Thời gian']
                                : ['STT', 'Loại vé', 'Khách hàng', 'Mã thẻ', 'H/T Thanh toán', 'Giá bán', 'Người bán', 'Thời gian'],
                            activeRevenueTickets.map((t, i) => {
                                const displayType = t.category === 'LESSON' ? `[Học Bơi] ${t.type_name}` : t.category === 'MULTI' ? `[Nhiều buổi] ${t.type_name}` : t.category === 'MONTHLY' ? `[Vé tháng] ${t.type_name}` : t.type_name;
                                return showPhone
                                    ? [
                                        String(i + 1), displayType, t.customer_name || 'Khách lẻ', t.customer_phone || '', maskCardCode(t.card_code, isAdmin || false) || '',
                                        formatPaymentMethod(t.payment_method),
                                        String(t.price_paid), t.sold_by_name || '', fmtDateTime(t.sold_at)
                                    ]
                                    : [
                                        String(i + 1), displayType, t.customer_name || 'Khách lẻ', maskCardCode(t.card_code, isAdmin || false) || '',
                                        formatPaymentMethod(t.payment_method),
                                        String(t.price_paid), t.sold_by_name || '', fmtDateTime(t.sold_at)
                                    ];
                            })
                        )}>📊 Xuất Excel</button>
                    </div>
                )}
                <TicketTable data={activeRevenueTickets} title="Danh sách Vé đã Bán" isAdmin={isAdmin} bizInfo={bizInfo} />
                {retailItems.length > 0 && (
                    <div style={{ marginTop: '32px' }}>
                        <RetailTable data={retailItems} />
                    </div>
                )}
                {showExpenses && expenses.length > 0 && (
                    <div style={{ marginTop: '32px' }}>
                        <h2 style={{ fontSize: '18px', marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <span>💵</span> Lịch Sử Phiếu Chi Tiền Mặt
                        </h2>
                        <div style={{ overflowX: 'auto', overflowY: 'auto', maxHeight: '65vh' }}>
                            <table className="data-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                                <thead>
                                    <tr>
                                        <th style={thS}>Thời gian</th>
                                        <th style={thS}>Số tiền chi</th>
                                        <th style={thS}>Lý do</th>
                                        <th style={thS}>Người lập phiếu</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {expenses.map(exp => (
                                        <tr key={exp.id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                                            <td style={tdS}>{fmtDateTime(exp.created_at)}</td>
                                            <td style={{ ...tdS, fontWeight: 600, color: '#ef4444' }}>
                                                -{exp.amount.toLocaleString('vi-VN')}đ
                                            </td>
                                            <td style={{ ...tdS, whiteSpace: 'normal', maxWidth: '300px' }}>{exp.reason}</td>
                                            <td style={tdS}>{exp.created_by_name}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}
            </>
        );
    }

    function renderSessionsTab() {
        const { from, to } = getDateBounds();

        const poolLogs = scanLogs.filter(s => s.gate_id !== 'BASKETBALL_POS' && s.ticket?.sport_type !== 'BASKETBALL');

        // Categorize scan logs
        const dailyScans = poolLogs.filter(s => s.ticket?.category === 'DAILY');
        const multiScans = poolLogs.filter(s => s.ticket?.category === 'MULTI');
        const monthlyScans = poolLogs.filter(s => s.ticket?.category === 'MONTHLY');
        const lessonScans = poolLogs.filter(s => s.ticket?.category === 'LESSON');

        const sections = [
            { title: 'Khách Lẻ (Vé lượt)', data: dailyScans, color: '#f59e0b' },
            { title: 'Khách Nhiều Buổi', data: multiScans, color: '#8b5cf6' },
            { title: 'Khách Vé Tháng', data: monthlyScans, color: '#3b82f6' },
            { title: 'Học Bơi', data: lessonScans, color: '#ec4899' },
        ];

        const allTableHtml = sections.map(s => `<h3 style="margin:16px 0 4px">${s.title} (${s.data.length} lượt)</h3>` +
            `<table><thead><tr><th>STT</th><th>Khách</th><th>Loại vé</th><th>Mã thẻ</th><th>Thời gian vào cổng</th></tr></thead><tbody>` +
            s.data.map((t, i) => `<tr><td>${i + 1}</td><td>${t.ticket?.customer_name || 'Khách lẻ'}</td><td>${t.ticket?.type_name || ''}</td><td>${maskCardCode(t.ticket?.card_code || null, isAdmin || false) || ''}</td><td>${fmtDateTime(t.scanned_at)}</td></tr>`).join('') +
            `</tbody></table>`
        ).join('');

        return (
            <>
                {renderDateFilter()}
                <div className="ui-callout ui-callout-blue" style={{ marginBottom: '16px' }}>
                    ℹ️ Lượt khách: Đếm số người khách <strong>đã quét mã/quẹt thẻ qua cổng</strong> thành công (chỉ đếm lượt IN). Báo cáo liệt kê khách thực tế đến hồ bơi.
                </div>
                {scanLogsError && (
                    <div className="ui-callout" style={{ marginBottom: '16px', background: 'rgba(220,38,38,0.12)', border: '1px solid rgba(220,38,38,0.35)', color: '#ef4444' }}>
                        ⚠️ Lỗi tải dữ liệu lượt quét cổng: {scanLogsError}
                    </div>
                )}
                <div style={{ display: 'flex', gap: '12px', marginBottom: '16px', flexWrap: 'wrap' }}>
                    {sections.map(s => (
                        <div key={s.title} style={{ flex: 1, minWidth: '140px', background: 'var(--bg-card)', border: '1px solid var(--border-color)', borderRadius: '12px', padding: '14px 16px' }}>
                            <div style={{ fontSize: '22px', fontWeight: 700, color: s.color }}>{s.data.length}</div>
                            <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>{s.title}</div>
                        </div>
                    ))}
                </div>
                <div style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}>
                    <button className="btn btn-secondary" onClick={() => handlePrintReport(`Báo cáo Lượt Khách Qua Cổng (${from} → ${to})`, allTableHtml)}>🖨️ In A4</button>
                    <button className="btn btn-secondary" onClick={() => exportExcel(`luot_khach_qua_cong_${from}_${to}`, ['STT', 'Loại', 'Khách', 'Loại vé', 'Mã thẻ', 'Thời gian vào'],
                        scanLogs.map((s, i) => [String(i + 1), s.ticket?.category || '', s.ticket?.customer_name || 'Khách lẻ', s.ticket?.type_name || '', maskCardCode(s.ticket?.card_code || null, isAdmin || false) || '', fmtDateTime(s.scanned_at)])
                    )}>📊 Xuất Excel</button>
                </div>
                {sections.map(s => (
                    <div key={s.title} style={{ marginBottom: '20px' }}>
                        <h3 style={{ fontSize: '15px', marginBottom: '8px', color: s.color }}>● {s.title} ({s.data.length} lượt vào)</h3>
                        {s.data.length > 0 ? (
                            <div style={{ overflowX: 'auto', overflowY: 'auto', maxHeight: '65vh' }}>
                                <table className="data-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                                    <thead>
                                        <tr>
                                            <th style={thS}>#</th><th style={thS}>Loại vé</th><th style={thS}>Khách</th><th style={thS}>Mã thẻ</th><th style={thS}>Thời gian qua cổng</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {s.data.map((l, i) => (
                                            <tr key={l.id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                                                <td style={tdS}>{i + 1}</td>
                                                <td style={tdS}>
                                                    <span style={{ background: l.ticket?.category === 'DAILY' ? '#dcfce7' : l.ticket?.category === 'MONTHLY' ? '#dbeafe' : '#fef3c7', color: l.ticket?.category === 'DAILY' ? '#166534' : l.ticket?.category === 'MONTHLY' ? '#1d4ed8' : '#92400e', padding: '2px 8px', borderRadius: '12px', fontSize: '11px', fontWeight: 600 }}>
                                                        {l.ticket?.type_name || 'Không rõ'}
                                                    </span>
                                                </td>
                                                <td style={tdS}>{l.ticket?.customer_name || 'Khách lẻ'}</td>
                                                <td style={tdS}>{l.ticket?.card_code ? <code style={{ background: 'var(--bg-hover)', padding: '2px 6px', borderRadius: '4px', fontSize: '12px' }}>{maskCardCode(l.ticket.card_code, isAdmin || false)}</code> : '—'}</td>
                                                <td style={{ ...tdS, fontWeight: 600, color: '#059669' }}>{fmtDateTime(l.scanned_at)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        ) : <p style={{ color: 'var(--text-secondary)', fontSize: '13px' }}>Không có lượt khách qua cổng ở phân loại này.</p>}
                    </div>
                ))}
            </>
        );
    }

    function renderBasketballTab() {
        const { from, to } = getDateBounds();

        const basketballLogs = scanLogs.filter(s => s.gate_id === 'BASKETBALL_POS' || s.ticket?.sport_type === 'BASKETBALL');

        const tableHtml = `<h3 style="margin:16px 0 4px">Khách Check-in Bóng Rổ (${basketballLogs.length} lượt)</h3>` +
            `<table><thead><tr><th>STT</th><th>Khách</th><th>Loại vé</th><th>Mã thẻ</th><th>Thời gian check-in</th></tr></thead><tbody>` +
            basketballLogs.map((t, i) => `<tr><td>${i + 1}</td><td>${t.ticket?.customer_name || 'Khách lẻ'}</td><td>${t.ticket?.type_name || ''}</td><td>${maskCardCode(t.ticket?.card_code || null, isAdmin || false) || ''}</td><td>${fmtDateTime(t.scanned_at)}</td></tr>`).join('') +
            `</tbody></table>`;

        return (
            <>
                {renderDateFilter()}
                <div style={{ marginBottom: '16px', padding: '12px', background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: '8px', color: '#c2410c', fontSize: '13px' }}>
                    🏀 <strong>Lịch sử Check-in Bóng Rổ:</strong> Đây là danh sách học viên bóng rổ đã được lễ tân check-in tại quầy POS. Các khách này không đi qua cổng từ hồ bơi.
                </div>
                {scanLogsError && (
                    <div className="ui-callout" style={{ marginBottom: '16px', background: 'rgba(220,38,38,0.12)', border: '1px solid rgba(220,38,38,0.35)', color: '#ef4444' }}>
                        ⚠️ Lỗi tải dữ liệu check-in bóng rổ: {scanLogsError}
                    </div>
                )}
                <div style={{ display: 'flex', gap: '12px', marginBottom: '16px', flexWrap: 'wrap' }}>
                    <div style={{ flex: 1, minWidth: '140px', background: 'var(--bg-card)', border: '1px solid var(--border-color)', borderRadius: '12px', padding: '14px 16px' }}>
                        <div style={{ fontSize: '22px', fontWeight: 700, color: '#f97316' }}>{basketballLogs.length}</div>
                        <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Lượt check-in Bóng rổ</div>
                    </div>
                </div>
                <div style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}>
                    <button className="btn btn-secondary" onClick={() => handlePrintReport(`Báo cáo Check-in Bóng Rổ (${from} → ${to})`, tableHtml)}>🖨️ In A4</button>
                    <button className="btn btn-secondary" onClick={() => exportExcel(`checkin_bong_ro_${from}_${to}`, ['STT', 'Khách', 'Loại vé', 'Mã thẻ', 'Thời gian check-in'],
                        basketballLogs.map((s, i) => [String(i + 1), s.ticket?.customer_name || 'Khách lẻ', s.ticket?.type_name || '', maskCardCode(s.ticket?.card_code || null, isAdmin || false) || '', fmtDateTime(s.scanned_at)])
                    )}>📊 Xuất Excel</button>
                </div>
                
                <div style={{ marginBottom: '20px' }}>
                    <h3 style={{ fontSize: '15px', marginBottom: '8px', color: '#f97316' }}>● Lịch sử Check-in ({basketballLogs.length} lượt)</h3>
                    {basketballLogs.length > 0 ? (
                        <div style={{ overflowX: 'auto', overflowY: 'auto', maxHeight: '65vh' }}>
                            <table className="data-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                                <thead>
                                    <tr>
                                        <th style={thS}>#</th><th style={thS}>Khóa học</th><th style={thS}>Học viên</th><th style={thS}>Mã thẻ</th><th style={thS}>Thời gian check-in</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {basketballLogs.map((l, i) => (
                                        <tr key={l.id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                                            <td style={tdS}>{i + 1}</td>
                                            <td style={tdS}>
                                                <span style={{ background: '#ffedd5', color: '#c2410c', padding: '2px 8px', borderRadius: '12px', fontSize: '11px', fontWeight: 600 }}>
                                                    {l.ticket?.type_name || 'Không rõ'}
                                                </span>
                                            </td>
                                            <td style={tdS}>{l.ticket?.customer_name || 'Khách lẻ'}</td>
                                            <td style={tdS}>{l.ticket?.card_code ? <code style={{ background: 'var(--bg-hover)', padding: '2px 6px', borderRadius: '4px', fontSize: '12px' }}>{maskCardCode(l.ticket?.card_code, isAdmin || false)}</code> : '—'}</td>
                                            <td style={tdS}>{fmtDateTime(l.scanned_at)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    ) : (
                        <div style={{ textAlign: 'center', padding: '32px', color: 'var(--text-secondary)' }}>Không có khách check-in bóng rổ.</div>
                    )}
                </div>
            </>
        );
    }

    function renderWarningsTab() {
        const tableHtml = `<table><thead><tr><th>STT</th><th>Khách</th>${showPhone ? '<th>SĐT</th>' : ''}<th>Mã thẻ</th><th>Loại</th><th>Lượt còn</th><th>Hết hạn</th><th>Cảnh báo</th></tr></thead><tbody>` +
            warningTickets.map((t, i) => {
                const warns: string[] = [];
                if (t.remaining_sessions !== null && t.remaining_sessions <= 3) warns.push(`Còn ${t.remaining_sessions} lượt`);
                if (t.valid_until && new Date(t.valid_until) <= new Date(Date.now() + 7 * 86400000)) warns.push('Sắp hết hạn');
                return `<tr><td>${i + 1}</td><td>${t.customer_name || '—'}</td>${showPhone ? `<td>${t.customer_phone || ''}</td>` : ''}<td>${maskCardCode(t.card_code, isAdmin || false) || ''}</td><td>${t.type_name}</td><td>${t.remaining_sessions ?? '∞'}</td><td>${fmtDate(t.valid_until)}</td><td style="color:red;font-weight:700">${warns.join(', ')}</td></tr>`;
            }).join('') + `</tbody></table>`;

        return (
            <>
                <div style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}>
                    <button className="btn btn-secondary" onClick={() => handlePrintReport('Cảnh báo Khách sắp hết hạn / hết lượt', tableHtml)}>🖨️ In A4</button>
                    <button className="btn btn-secondary" onClick={() => exportExcel('canh_bao_khach',
                        showPhone ? ['STT', 'Khách', 'SĐT', 'Mã thẻ', 'Loại', 'Lượt còn', 'Hết hạn'] : ['STT', 'Khách', 'Mã thẻ', 'Loại', 'Lượt còn', 'Hết hạn'],
                        warningTickets.map((t, i) => showPhone
                            ? [String(i + 1), t.customer_name || '—', t.customer_phone || '', maskCardCode(t.card_code, isAdmin || false) || '', t.type_name, String(t.remaining_sessions ?? '∞'), fmtDate(t.valid_until)]
                            : [String(i + 1), t.customer_name || '—', maskCardCode(t.card_code, isAdmin || false) || '', t.type_name, String(t.remaining_sessions ?? '∞'), fmtDate(t.valid_until)])
                    )}>📊 Xuất Excel</button>
                </div>
                <div style={{ marginBottom: '12px', padding: '12px', background: '#fef3c7', borderRadius: '8px', color: '#92400e', fontSize: '13px' }}>
                    ⚠️ Hiển thị khách có thẻ sắp hết hạn (7 ngày) hoặc còn ≤ 3 lượt bơi.
                </div>
                {warningTickets.length === 0 ? (
                    <p style={{ color: 'var(--text-secondary)', textAlign: 'center', padding: '32px' }}>✅ Không có khách nào cần cảnh báo!</p>
                ) : (
                    <div style={{ overflowX: 'auto', overflowY: 'auto', maxHeight: '65vh' }}>
                        <table className="data-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                            <thead>
                                <tr>
                                    <th style={thS}>Khách</th>{showPhone && <th style={thS}>SĐT</th>}<th style={thS}>Mã thẻ</th><th style={thS}>Loại</th><th style={thS}>Lượt còn</th><th style={thS}>Hết hạn</th><th style={thS}>Cảnh báo</th>
                                </tr>
                            </thead>
                            <tbody>
                                {warningTickets.map(t => {
                                    const warns: string[] = [];
                                    if (t.remaining_sessions !== null && t.remaining_sessions <= 3) warns.push(`Còn ${t.remaining_sessions} lượt`);
                                    if (t.valid_until && new Date(t.valid_until) <= new Date(Date.now() + 7 * 86400000)) warns.push('Sắp hết hạn');
                                    return (
                                        <tr key={t.id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                                            <td style={tdS}><strong>{t.customer_name || '—'}</strong></td>
                                            {showPhone && <td style={tdS}>{t.customer_phone || '—'}</td>}
                                            <td style={tdS}><code style={{ background: 'var(--bg-hover)', padding: '2px 6px', borderRadius: '4px', fontSize: '12px' }}>{maskCardCode(t.card_code, isAdmin || false) || '—'}</code></td>
                                            <td style={tdS}>{t.type_name}</td>
                                            <td style={{ ...tdS, textAlign: 'center', color: (t.remaining_sessions !== null && t.remaining_sessions <= 3) ? '#ef4444' : '', fontWeight: 700 }}>
                                                {t.remaining_sessions ?? '∞'}
                                            </td>
                                            <td style={{ ...tdS, color: (t.valid_until && new Date(t.valid_until) <= new Date(Date.now() + 7 * 86400000)) ? '#ef4444' : '' }}>
                                                {fmtDate(t.valid_until)}
                                            </td>
                                            <td style={{ ...tdS, color: '#ef4444', fontWeight: 700, fontSize: '12px' }}>{warns.join(', ')}</td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </>
        );
    }

    function renderDailyPassesTab() {
        const { from, to } = getDateBounds();

        let filteredTickets = dailyTickets;
        if (dailyPassFilter === 'UNUSED') filteredTickets = filteredTickets.filter(t => t.status === 'UNUSED');
        if (dailyPassFilter === 'VERIFIED') filteredTickets = filteredTickets.filter(t => t.status !== 'UNUSED' && t.status !== 'EXPIRED' && t.status !== 'CANCELLED');
        if (dailyPassFilter === 'EXPIRED') filteredTickets = filteredTickets.filter(t => t.status === 'EXPIRED'); // New EXPIRED filter
        if (dailyPassFilter === 'CANCELLED') filteredTickets = filteredTickets.filter(t => t.status === 'CANCELLED');
        if (dailyPassSearch.trim()) {
            const q = dailyPassSearch.trim().toUpperCase();
            filteredTickets = filteredTickets.filter(t => t.id.substring(0, 8).toUpperCase().includes(q));
        }

        const totalSold = dailyTickets.length;
        const totalUsed = dailyTickets.filter(t => t.status !== 'UNUSED' && t.status !== 'EXPIRED' && t.status !== 'CANCELLED').length;
        const totalUnused = dailyTickets.filter(t => t.status === 'UNUSED').length;
        const totalExpired = dailyTickets.filter(t => t.status === 'EXPIRED').length;

        const fmtTime = (d: string | undefined) => d ? new Date(d).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' }) : '—';

        const tableHtml = `<table><thead><tr><th>STT</th><th>Mã vé</th><th>Loại vé</th><th>Trạng thái</th><th>Giá bán</th><th>Người bán</th><th>Giờ bán</th><th>Giờ soát vé</th></tr></thead><tbody>
            ${filteredTickets.map((t, i) => `<tr><td>${i + 1}</td><td><code style="background:#f1f5f9;padding:2px 6px;border-radius:4px;">${t.id.substring(0, 8).toUpperCase()}</code></td><td>${t.type_name}</td><td>${t.status === 'UNUSED' ? 'Chưa quét' : t.status === 'EXPIRED' ? 'Hết hạn' : 'Đã quét'}</td><td style="text-align:right">${fmt(t.price_paid)}</td><td>${t.sold_by_name}</td><td>${fmtDateTime(t.sold_at)}</td><td>${fmtTime(dailyScanMap[t.id])}</td></tr>`).join('')}
            <tr class="total-row"><td colspan="4">TỔNG CỘNG (${filteredTickets.length} vé)</td><td style="text-align:right">${fmt(filteredTickets.reduce((s, t) => s + t.price_paid, 0))}</td><td></td><td></td><td></td></tr></tbody></table>`;

        return (
            <>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px', marginBottom: '16px' }}>
                    {renderDateFilter()}
                    <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
                        <div style={{ position: 'relative' }}>
                            <input
                                className="input"
                                type="text"
                                placeholder="🔍 Tìm theo mã vé..."
                                value={dailyPassSearch}
                                onChange={e => setDailyPassSearch(e.target.value)}
                                style={{ width: '200px', padding: '6px 12px', fontSize: '13px', paddingRight: dailyPassSearch ? '30px' : '12px' }}
                            />
                            {dailyPassSearch && (
                                <button
                                    onClick={() => setDailyPassSearch('')}
                                    style={{ position: 'absolute', right: '6px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', fontSize: '14px', color: 'var(--text-secondary)', padding: '2px 4px', lineHeight: 1 }}
                                    title="Xóa tìm kiếm"
                                >✕</button>
                            )}
                        </div>
                        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                            <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-secondary)' }}>Trạng thái:</span>
                            <select className="input" style={{ width: '140px', padding: '6px 12px', fontSize: '13px' }} value={dailyPassFilter} onChange={(e: any) => setDailyPassFilter(e.target.value)}>
                                <option value="ALL">Tất cả vé</option>
                                <option value="UNUSED">Chưa quét cổng</option>
                                <option value="VERIFIED">Đã quét cổng</option>
                                <option value="EXPIRED">Hết hạn (Qua ngày)</option>
                                <option value="CANCELLED">Đã hủy</option>
                            </select>
                        </div>
                    </div>
                </div>

                <div style={{ display: 'flex', gap: '12px', marginBottom: '16px', flexWrap: 'wrap' }}>
                    <div style={{ flex: 1, minWidth: '140px', background: 'var(--bg-card)', border: '1px solid var(--border-color)', borderRadius: '12px', padding: '14px 16px' }}>
                        <div style={{ fontSize: '22px', fontWeight: 700, color: '#3b82f6' }}>{totalSold}</div>
                        <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Tổng vé bán ra</div>
                    </div>
                    <div style={{ flex: 1, minWidth: '140px', background: 'rgba(16, 185, 129, 0.1)', border: '1px solid rgba(16, 185, 129, 0.2)', borderRadius: '12px', padding: '14px 16px' }}>
                        <div style={{ fontSize: '22px', fontWeight: 700, color: '#10b981' }}>{totalUsed}</div>
                        <div style={{ fontSize: '12px', color: '#047857' }}>Khách đã vào cổng</div>
                    </div>
                    <div style={{ flex: 1, minWidth: '140px', background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.2)', borderRadius: '12px', padding: '14px 16px' }}>
                        <div style={{ fontSize: '22px', fontWeight: 700, color: '#ef4444' }}>{totalUnused}</div>
                        <div style={{ fontSize: '12px', color: '#b91c1c' }}>Khách chưa đến</div>
                    </div>
                    <div style={{ flex: 1, minWidth: '140px', background: 'rgba(100, 116, 139, 0.1)', border: '1px solid rgba(100, 116, 139, 0.2)', borderRadius: '12px', padding: '14px 16px' }}>
                        <div style={{ fontSize: '22px', fontWeight: 700, color: '#64748b' }}>{totalExpired}</div>
                        <div style={{ fontSize: '12px', color: '#475569' }}>Vé hết hạn</div>
                    </div>
                </div>

                <div style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}>
                    <button className="btn btn-secondary" onClick={() => handlePrintReport(`Danh sách Vé Lẻ (${dailyPassFilter === 'ALL' ? 'Tất cả' : dailyPassFilter === 'UNUSED' ? 'Chưa quét' : 'Đã quét'}) — ${from} → ${to}`, tableHtml)}>🖨️ In A4</button>
                    <button className="btn btn-secondary" onClick={() => exportExcel(`ve_le_${from}_${to}`, ['STT', 'Mã vé', 'Loại vé', 'Trạng thái', 'H/T Thanh toán', 'Giá bán', 'Người bán', 'Thời gian', 'Giờ soát vé'],
                        filteredTickets.map((t, i) => [
                            String(i + 1), t.id.substring(0, 8).toUpperCase(), t.type_name,
                            t.status === 'UNUSED' ? 'Chưa quét' : t.status === 'EXPIRED' ? 'Hết hạn' : 'Đã quét',
                            formatPaymentMethod(t.payment_method),
                            String(t.price_paid), t.sold_by_name || '', fmtDateTime(t.sold_at),
                            dailyScanMap[t.id] ? fmtDateTime(dailyScanMap[t.id]) : '—'
                        ])
                    )}>📊 Xuất Excel</button>
                </div>

                <div style={{ overflowX: 'auto', overflowY: 'auto', maxHeight: '65vh' }}>
                    <table className="data-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                        <thead>
                            <tr>
                                <th style={thS}>#</th><th style={thS}>Mã vé</th><th style={thS}>Loại vé</th><th style={thS}>Trạng thái</th><th style={thS}>Thanh toán</th><th style={thS}>Giá bán</th><th style={thS}>Người bán</th><th style={thS}>Giờ bán</th><th style={thS}>Giờ soát vé</th>
                                {isAdmin && <th style={thS}>Thao tác</th>}
                            </tr>
                        </thead>
                        <tbody>
                            {filteredTickets.length === 0 ? (
                                <tr><td colSpan={9} style={{ textAlign: 'center', padding: '32px', color: 'var(--text-secondary)' }}>Không có khách ở mục này.</td></tr>
                            ) : filteredTickets.map((t, i) => (
                                <tr key={t.id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                                    <td style={tdS}>{i + 1}</td>
                                    <td style={tdS}><code style={{ background: 'var(--bg-hover)', padding: '2px 6px', borderRadius: '4px', fontSize: '12px' }}>{t.id.substring(0, 8).toUpperCase()}</code></td>
                                    <td style={tdS}>{t.type_name}</td>
                                    <td style={tdS}>
                                        <span style={{
                                            background: t.status === 'UNUSED' ? 'rgba(239, 68, 68, 0.1)' : t.status === 'EXPIRED' ? '#f1f5f9' : t.status === 'CANCELLED' ? '#fee2e2' : 'rgba(16, 185, 129, 0.1)',
                                            color: t.status === 'UNUSED' ? '#ef4444' : t.status === 'EXPIRED' ? '#64748b' : t.status === 'CANCELLED' ? '#b91c1c' : '#10b981',
                                            padding: '2px 8px', borderRadius: '12px', fontSize: '11px', fontWeight: 600
                                        }}>
                                            {t.status === 'UNUSED' ? '🔴 Chưa dùng' : t.status === 'EXPIRED' ? '⚫ Hết hạn' : t.status === 'CANCELLED' ? '🚫 Đã hủy' : '🟢 Đã quét cổng'}
                                        </span>
                                    </td>
                                    <td style={tdS}>{formatPaymentMethod(t.payment_method, true)}</td>
                                    <td style={{ ...tdS, textAlign: 'right', fontWeight: 600 }}>{fmt(t.price_paid)}</td>
                                    <td style={tdS}>{t.sold_by_name}</td>
                                    <td style={tdS}>{fmtDateTime(t.sold_at)}</td>
                                    <td style={{ ...tdS, fontWeight: dailyScanMap[t.id] ? 600 : 400, color: dailyScanMap[t.id] ? '#059669' : 'var(--text-secondary)' }}>{dailyScanMap[t.id] ? fmtDateTime(dailyScanMap[t.id]) : '—'}</td>
                                    {isAdmin && (
                                        <td style={tdS}>
                                            {t.status !== 'CANCELLED' && t.price_paid === 0 && (t.source === 'CHECKIN' || t.type_name === 'Vé Lượt (Từ Thẻ)' || t.type_name === 'Vé Lượt Trả Trước' || (t.type_name && t.type_name.includes('Lượt')) || (t.type_name && t.type_name.includes('Học Bơi')) || (t.type_name && (t.type_name.includes('VÃNG LAI') || t.type_name.includes('VÃNG')))) && (
                                                <button
                                                    className="btn btn-outline btn-sm"
                                                    style={{ color: '#ef4444', borderColor: '#fca5a5' }}
                                                    onClick={() => {
                                                        setTicketToCancel(t);
                                                        setCancelReason('');
                                                    }}
                                                >
                                                    🚫 Hủy
                                                </button>
                                            )}
                                        </td>
                                    )}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </>
        );
    }

    function renderMySalesTab() {
        const { from, to } = getDateBounds();
        // Lọc bỏ mọi thứ không phải là MONTHLY và MULTI (Tức là chỉ hiển thị Vé nhiều buổi hoặc Vé tháng đã bán)
        const mySalesTickets = tickets.filter(t => (t.category === 'MONTHLY' || t.category === 'MULTI') && t.sold_by_id === profile?.id);

        const myRevenue = mySalesTickets.reduce((s, t) => s + t.price_paid, 0);
        const myCash = mySalesTickets.filter(t => t.payment_method === 'CASH').reduce((s, t) => s + t.price_paid, 0);
        const myTransfer = mySalesTickets.filter(t => t.payment_method === 'TRANSFER').reduce((s, t) => s + t.price_paid, 0);
        const myTransferCompany = mySalesTickets.filter(t => t.payment_method === 'TRANSFER_COMPANY').reduce((s, t) => s + t.price_paid, 0);
        const myCard = mySalesTickets.filter(t => t.payment_method === 'CARD').reduce((s, t) => s + t.price_paid, 0);

        const tableHtml = `
            <div style="display:flex; justify-content:space-around; margin-bottom: 20px; font-weight: bold; background: #f8fafc; padding: 10px; border: 1px solid #ddd; border-radius: 8px;">
                <span>Tổng Gói: ${mySalesTickets.length}</span>
                <span style="color:#10b981">Tổng Thu: ${fmt(myRevenue)}</span>
                <span style="color:#64748b">Tiền mặt: ${fmt(myCash)}</span>
                <span style="color:#f59e0b">Chuyển khoản: ${fmt(myTransfer)}</span>
                <span style="color:#0284c7">CK Công ty: ${fmt(myTransferCompany)}</span>
                <span style="color:#8b5cf6">Quẹt thẻ: ${fmt(myCard)}</span>
            </div>
            <table><thead><tr><th>STT</th><th>Loại vé</th><th>Khách hàng</th><th>Mã thẻ</th><th>H/T Thanh toán</th><th>Giá bán</th><th>Thời gian</th></tr></thead><tbody>
            ${mySalesTickets.map((t, i) => {
            const paymentStr = formatPaymentMethod(t.payment_method);
            const displayType = t.category === 'LESSON' ? `[Học Bơi] ${t.type_name}` : t.category === 'MULTI' ? `[Nhiều buổi] ${t.type_name}` : t.category === 'MONTHLY' ? `[Vé tháng] ${t.type_name}` : t.type_name;
            return `<tr><td>${i + 1}</td><td>${displayType}</td><td>${t.customer_name || 'Khách lẻ'}</td><td>${maskCardCode(t.card_code, isAdmin || false) || ''}</td><td>${paymentStr}</td><td style="text-align:right">${fmt(t.price_paid)}</td><td>${fmtDateTime(t.sold_at)}</td></tr>`;
        }).join('')}
            <tr class="total-row"><td colspan="5">TỔNG CỘNG (${mySalesTickets.length} vé)</td><td style="text-align:right">${fmt(myRevenue)}</td><td></td></tr></tbody></table>`;

        return (
            <>
                {renderDateFilter()}
                <div style={{ display: 'flex', gap: '12px', marginBottom: '16px', flexWrap: 'wrap' }}>
                    <div style={{ flex: 1, minWidth: '140px', background: 'var(--bg-card)', border: '1px solid var(--border-color)', borderRadius: '12px', padding: '14px 16px' }}>
                        <div style={{ fontSize: '22px', fontWeight: 700, color: '#10b981' }}>{fmt(myRevenue)}</div>
                        <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Doanh thu của tôi</div>
                    </div>
                    <div style={{ flex: 1, minWidth: '140px', background: 'var(--bg-card)', border: '1px solid var(--border-color)', borderRadius: '12px', padding: '14px 16px' }}>
                        <div style={{ fontSize: '22px', fontWeight: 700, color: '#3b82f6' }}>{mySalesTickets.length} vé</div>
                        <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Số vé đã bán</div>
                    </div>
                </div>
                <div style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}>
                    <button className="btn btn-secondary" onClick={() => handlePrintReport(`Báo cáo Vé Dài Hạn Đã Bán (${profile?.full_name}) — ${from} → ${to}`, tableHtml)}>🖨️ In A4</button>
                    <button className="btn btn-secondary" onClick={() => exportExcel(`ve_dai_han_da_ban_${from}_${to}`, ['STT', 'Loại vé', 'Khách hàng', 'Mã thẻ', 'H/T Thanh toán', 'Giá bán', 'Thời gian'],
                        mySalesTickets.map((t, i) => {
                            const displayType = t.category === 'LESSON' ? `[Học Bơi] ${t.type_name}` : t.category === 'MULTI' ? `[Nhiều buổi] ${t.type_name}` : t.category === 'MONTHLY' ? `[Vé tháng] ${t.type_name}` : t.type_name;
                            return [
                                String(i + 1), displayType, t.customer_name || 'Khách lẻ', maskCardCode(t.card_code, isAdmin || false) || '',
                                formatPaymentMethod(t.payment_method),
                                String(t.price_paid), fmtDateTime(t.sold_at)
                            ]
                        })
                    )}>📊 Xuất Excel</button>
                </div>
                <TicketTable data={mySalesTickets} isAdmin={isAdmin} bizInfo={bizInfo} />
            </>
        );
    }

    // --- LESSON PACKAGES TAB ---
    function renderLessonPackagesTab() {
        const lessonTickets = tickets.filter(t => t.category === 'LESSON');

        function getLessonStatus(t: TicketRow): { label: string; color: string; bg: string } {
            if (t.status === 'EXPIRED' || (t.remaining_sessions !== null && t.remaining_sessions <= 0))
                return { label: 'Hoàn thành', color: '#64748b', bg: '#f1f5f9' };
            if (t.valid_until && new Date(t.valid_until) < new Date())
                return { label: 'Hết hạn', color: '#dc2626', bg: '#fef2f2' };
            if (!t.valid_from)
                return { label: 'Chưa KH', color: '#f59e0b', bg: '#fffbeb' };
            return { label: 'Đang học', color: '#10b981', bg: '#ecfdf5' };
        }

        const classLabel = (ct: string | null, sc?: number | null) => {
            if (ct === 'GROUP') return '👥 Nhóm';
            if (sc != null && sc > 0) return `🧑‍🏫 1:${sc}`;
            if (ct === 'ONE_ON_ONE') return '🧑‍🏫 1:1';
            if (ct === 'ONE_ON_TWO') return '🧑‍🏫 1:2';
            if (ct === 'PRIVATE') return '🧑‍🏫 Riêng';
            return '—';
        };

        const tableRef = `<table id="lesson-table"><thead><tr><th>#</th><th>Khách hàng</th>${showPhone ? '<th>SĐT</th>' : ''}<th>Mã thẻ</th><th>Gói</th><th>Loại lớp</th><th>Buổi còn</th><th>Hiệu lực</th><th>Giá</th><th>Trạng thái</th><th>Ngày ĐK</th></tr></thead><tbody>${lessonTickets.map((t, i) => { const st = getLessonStatus(t); const cl = t.lesson_class_type === 'GROUP' ? 'Nhóm' : (t as any).student_count > 0 ? `1:${(t as any).student_count}` : t.lesson_class_type === 'ONE_ON_ONE' ? '1:1' : t.lesson_class_type === 'ONE_ON_TWO' ? '1:2' : 'Riêng'; return `<tr><td>${i + 1}</td><td>${t.customer_name || 'N/A'}</td>${showPhone ? `<td>${t.customer_phone || ''}</td>` : ''}<td>${maskCardCode(t.card_code, isAdmin || false) || ''}</td><td>${t.type_name}</td><td>${cl}</td><td>${t.remaining_sessions ?? ''}/${t.total_sessions ?? ''}</td><td>${t.valid_from ? fmtDate(t.valid_from) + ' → ' + fmtDate(t.valid_until) : 'Chưa KH'}</td><td>${fmt(t.price_paid)}</td><td>${st.label}</td><td>${fmtDateTime(t.sold_at)}</td></tr>`; }).join('')}</tbody></table>`;

        return (
            <div style={{ animation: 'fadeIn 0.3s ease' }}>
                {renderDateFilter()}
                <div className="dashboard-content-card" style={{ marginTop: '16px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '8px' }}>
                        <h2 style={{ margin: 0, fontSize: '16px' }}>📚 Gói Khóa Học Bơi ({lessonTickets.length} gói)</h2>
                        <div style={{ display: 'flex', gap: '8px' }}>
                            <button className="btn btn-ghost btn-sm" onClick={() => handlePrintReport('📚 Gói Khóa Học Bơi', tableRef)}>🖨️ In A4</button>
                            <button className="btn btn-ghost btn-sm" onClick={() => exportExcel(
                                'goi_hoc_boi',
                                showPhone
                                    ? ['#', 'Khách', 'SĐT', 'Mã thẻ', 'Gói', 'Loại lớp', 'Buổi còn', 'Hiệu lực', 'Giá', 'Trạng thái', 'Ngày ĐK']
                                    : ['#', 'Khách', 'Mã thẻ', 'Gói', 'Loại lớp', 'Buổi còn', 'Hiệu lực', 'Giá', 'Trạng thái', 'Ngày ĐK'],
                                lessonTickets.map((t, i) => {
                                    const st = getLessonStatus(t);
                                    return showPhone
                                        ? [
                                            String(i + 1), t.customer_name || '', t.customer_phone || '', maskCardCode(t.card_code, isAdmin || false) || '',
                                            t.type_name, classLabel(t.lesson_class_type, (t as any).student_count),
                                            `${t.remaining_sessions ?? ''}/${t.total_sessions ?? ''}`,
                                            t.valid_from ? `${fmtDate(t.valid_from)} → ${fmtDate(t.valid_until)}` : 'Chưa KH',
                                            fmt(t.price_paid), st.label, fmtDateTime(t.sold_at)
                                        ]
                                        : [
                                            String(i + 1), t.customer_name || '', maskCardCode(t.card_code, isAdmin || false) || '',
                                            t.type_name, classLabel(t.lesson_class_type, (t as any).student_count),
                                            `${t.remaining_sessions ?? ''}/${t.total_sessions ?? ''}`,
                                            t.valid_from ? `${fmtDate(t.valid_from)} → ${fmtDate(t.valid_until)}` : 'Chưa KH',
                                            fmt(t.price_paid), st.label, fmtDateTime(t.sold_at)
                                        ];
                                })
                            )}>📥 Excel</button>
                        </div>
                    </div>

                    <div style={{ overflowX: 'auto', overflowY: 'auto', maxHeight: '65vh' }}>
                        <table className="data-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                            <thead>
                                <tr>
                                    <th style={thS}>#</th>
                                    <th style={thS}>Khách hàng</th>
                                    {showPhone && <th style={thS}>SĐT</th>}
                                    <th style={thS}>Mã thẻ</th>
                                    <th style={thS}>Gói</th>
                                    <th style={thS}>Loại lớp</th>
                                    <th style={thS}>Buổi</th>
                                    <th style={thS}>Hiệu lực</th>
                                    <th style={thS}>Giá</th>
                                    <th style={thS}>Trạng thái</th>
                                    <th style={thS}>Ngày ĐK</th>
                                </tr>
                            </thead>
                            <tbody>
                                {lessonTickets.length === 0 ? (
                                    <tr><td colSpan={showPhone ? 11 : 10} style={{ textAlign: 'center', padding: '32px', color: 'var(--text-secondary)' }}>Chưa có gói khóa học nào trong khoảng thời gian này.</td></tr>
                                ) : lessonTickets.map((t, i) => {
                                    const st = getLessonStatus(t);
                                    return (
                                        <tr key={t.id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                                            <td style={tdS}>{i + 1}</td>
                                            <td style={tdS}><strong>{t.customer_name || 'N/A'}</strong></td>
                                            {showPhone && <td style={tdS}>{t.customer_phone || '—'}</td>}
                                            <td style={tdS}>{t.card_code ? <code style={{ background: 'var(--bg-hover)', padding: '2px 6px', borderRadius: '4px', fontSize: '12px' }}>{t.card_code}</code> : '—'}</td>
                                            <td style={tdS}>{t.type_name}</td>
                                            <td style={tdS}><span style={{ fontSize: '12px' }}>{classLabel(t.lesson_class_type, (t as any).student_count)}</span></td>
                                            <td style={tdS}>
                                                <span style={{ fontWeight: 600 }}>{t.remaining_sessions ?? '—'}</span>
                                                <span style={{ color: '#94a3b8' }}> / {t.total_sessions ?? '—'}</span>
                                            </td>
                                            <td style={tdS}>
                                                {t.valid_from ? `${fmtDate(t.valid_from)} → ${fmtDate(t.valid_until)}` : <span style={{ color: '#f59e0b', fontWeight: 500 }}>Chưa kích hoạt</span>}
                                            </td>
                                            <td style={{ ...tdS, textAlign: 'right', fontWeight: 600 }}>{fmt(t.price_paid)}</td>
                                            <td style={tdS}>
                                                <span style={{ background: st.bg, color: st.color, padding: '2px 10px', borderRadius: '12px', fontSize: '11px', fontWeight: 600 }}>
                                                    {st.label}
                                                </span>
                                            </td>
                                            <td style={tdS}>{fmtDateTime(t.sold_at)}</td>
                                        </tr>
                                    );
                                })}
                                {lessonTickets.length > 0 && (
                                    <tr style={{ background: 'var(--bg-hover)', fontWeight: 700 }}>
                                        <td colSpan={showPhone ? 8 : 7} style={{ ...tdS, textAlign: 'right' }}>TỔNG CỘNG ({lessonTickets.length} gói)</td>
                                        <td style={{ ...tdS, textAlign: 'right', color: '#10b981', fontSize: '15px' }}>{fmt(lessonTickets.reduce((s, t) => s + t.price_paid, 0))}</td>
                                        <td colSpan={2} style={tdS}></td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>
        );
    }

    const tabs: { key: ReportTab; label: string; icon: string; adminOnly?: boolean; visible?: boolean }[] = [
        { key: 'REVENUE', label: 'Doanh thu', icon: '💰', visible: canViewRevenue },
        { key: 'SESSIONS', label: 'Lượt khách (Scan)', icon: '🏊', adminOnly: true },
        { key: 'DAILY_PASSES', label: 'Vé hôm nay', icon: '🎫', adminOnly: true },
        { key: 'LESSON_PACKAGES', label: 'Gói Học Bơi', icon: '📚', adminOnly: true },
        { key: 'WARNINGS', label: 'Cảnh báo', icon: '⚠️', adminOnly: true },
        { key: 'MY_SALES', label: 'Vé Dài Hạn Đã Bán', icon: '🛒' },
        { key: 'BASKETBALL', label: 'Check-in Bóng Rổ', icon: '🏀', adminOnly: true },
    ];

    return (
        <div className="page-container">
            <PageHeader
                title="Báo Cáo Hoạt Động"
                subtitle="Xem doanh thu, lượt khách qua cổng và cảnh báo thẻ"
                actions={
                    <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
                        {canViewBusiness && (
                            <Link to="/business-report" className="btn btn-primary btn-sm">
                                📈 Báo Cáo KQKD & Excel
                            </Link>
                        )}
                        <SegmentedTabs
                            size="sm"
                            tabs={tabs.filter(t => (!t.adminOnly || isAdmin) && (t.visible ?? true)).map(t => ({ key: t.key, label: t.label, icon: t.icon }))}
                            activeKey={activeTab}
                            onChange={(k) => setActiveTab(k as ReportTab)}
                        />
                    </div>
                }
            />

            {loading && <div style={{ textAlign: 'center', padding: '20px', color: 'var(--text-secondary)' }}>Đang tải dữ liệu...</div>}

            {!loading && activeTab === 'REVENUE' && canViewRevenue && renderRevenueTab()}
            {!loading && activeTab === 'SESSIONS' && renderSessionsTab()}
            {!loading && activeTab === 'DAILY_PASSES' && renderDailyPassesTab()}
            {!loading && activeTab === 'LESSON_PACKAGES' && renderLessonPackagesTab()}
            {!loading && activeTab === 'BASKETBALL' && renderBasketballTab()}
            {!loading && activeTab === 'WARNINGS' && renderWarningsTab()}
            {!loading && activeTab === 'MY_SALES' && renderMySalesTab()}

            {/* MODAL HỦY VÉ */}
            {ticketToCancel && (
                <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}
                    onClick={() => setTicketToCancel(null)}>
                    <div style={{ background: 'var(--bg-card)', borderRadius: '16px', padding: '24px', maxWidth: '400px', width: '90%', boxShadow: 'var(--shadow-lg)' }}
                        onClick={e => e.stopPropagation()}>
                        <h2 style={{ fontSize: '18px', marginBottom: '8px', color: '#ef4444' }}>⚠️ Xác nhận Hủy Vé</h2>
                        <p style={{ color: 'var(--text-secondary)', marginBottom: '16px', fontSize: '14px' }}>
                            Thao tác này sẽ hủy vé lượt hiện tại và <strong>cộng trả lại 1 buổi</strong> cho gói bơi gốc của vị khách này (nếu có).
                        </p>

                        <div className="ui-callout" style={{ marginBottom: '16px' }}>
                            <div style={{ marginBottom: '4px' }}><strong>Mã vé:</strong> <code style={{ background: 'var(--bg-card)', padding: '2px 6px', borderRadius: '4px' }}>{ticketToCancel.id.substring(0, 8).toUpperCase()}</code></div>
                            <div style={{ marginBottom: '4px' }}><strong>Khách:</strong> {ticketToCancel.customer_name || 'Khách lẻ'}</div>
                            <div><strong>Bán lúc:</strong> {fmtDateTime(ticketToCancel.sold_at)}</div>
                        </div>

                        <form onSubmit={handleCancelTicket}>
                            <div className="form-group" style={{ marginBottom: '24px' }}>
                                <label style={{ display: 'block', marginBottom: '8px', fontWeight: 600 }}>Lý do hủy (bắt buộc) <span style={{ color: 'red' }}>*</span></label>
                                <textarea
                                    className="input"
                                    required
                                    rows={3}
                                    placeholder="Điền nguyên nhân hủy vé..."
                                    value={cancelReason}
                                    onChange={e => setCancelReason(e.target.value)}
                                    style={{ width: '100%', resize: 'none' }}
                                    autoFocus
                                />
                            </div>

                            <div style={{ display: 'flex', gap: '12px' }}>
                                <button type="button" className="btn btn-ghost" style={{ flex: 1 }} onClick={() => setTicketToCancel(null)}>Đóng</button>
                                <button type="submit" className="btn btn-primary" style={{ flex: 1, background: '#ef4444' }} disabled={cancelling}>
                                    {cancelling ? 'Đang xử lý...' : 'Xác nhận Hủy'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}

