/* eslint-disable @typescript-eslint/no-explicit-any */
import * as XLSX from 'xlsx';
import type { ComputedBusinessReport } from './businessReportService';
import { formatPaymentMethod, maskCardCode } from './helpers';
import type { UserRole } from '../types';

function formatDeltaPct(curr: number, prev: number | undefined): string {
    if (prev === undefined) return '—';
    if (prev === 0) return curr === 0 ? '0%' : '+100%';
    const pct = ((curr - prev) / Math.abs(prev)) * 100;
    return `${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%`;
}

function autoFitCols(rows: any[][], minWidth = 10, maxWidth = 46) {
    const colCount = rows.reduce((max, r) => Math.max(max, r.length), 0);
    const widths: { wch: number }[] = [];
    for (let c = 0; c < colCount; c++) {
        let maxLen = minWidth;
        for (const row of rows) {
            const val = row[c];
            if (val !== null && val !== undefined) {
                const len = String(val).length;
                if (len > maxLen) maxLen = len;
            }
        }
        widths.push({ wch: Math.min(maxLen + 3, maxWidth) });
    }
    return widths;
}

export function exportBusinessReportExcel(params: {
    report: ComputedBusinessReport;
    prevReport: ComputedBusinessReport | null;
    bizName: string;
    userRole?: UserRole | string | null;
    canViewPhone?: boolean;
}) {
    const { report, prevReport, bizName, userRole, canViewPhone = true } = params;
    const showExp = report.canViewExpenses;
    const wb = XLSX.utils.book_new();

    // =========================================================================
    // SHEET 1: 01_Tong_Quan_KQKD (hoặc 01_Tong_Hop_Doanh_Thu nếu ẩn chi phí)
    // =========================================================================
    const headerCols = prevReport
        ? ['CHỈ TIÊU', 'PHÂN LOẠI', 'KỲ NÀY (VNĐ)', 'TỶ TRỌNG / CHI TIẾT', 'KỲ TRƯỚC (VNĐ)', 'SO SÁNH (%)']
        : ['CHỈ TIÊU', 'PHÂN LOẠI', 'SỐ TIỀN (VNĐ)', 'TỶ TRỌNG / CHI TIẾT'];

    const s1Rows: any[][] = [
        [showExp ? 'BÁO CÁO TỔNG QUAN KẾT QUẢ HOẠT ĐỘNG KINH DOANH (P&L)' : 'BÁO CÁO TỔNG HỢP DOANH THU & HOẠT ĐỘNG'],
        [`Đơn vị: ${bizName}`],
        [`Kỳ báo cáo: ${report.bounds.label} (${report.bounds.from} → ${report.bounds.to})`],
        prevReport ? [`Kỳ so sánh: ${prevReport.bounds.label} (${prevReport.bounds.from} → ${prevReport.bounds.to})`] : [],
        [],
        headerCols,
    ];

    const pushRow = (label: string, group: string, currVal: number, note: string, prevVal?: number) => {
        if (prevReport) {
            s1Rows.push([label, group, currVal, note, prevVal ?? 0, formatDeltaPct(currVal, prevVal)]);
        } else {
            s1Rows.push([label, group, currVal, note]);
        }
    };

    const pctOfIncome = (val: number) =>
        report.totalIncome > 0 ? `${((val / report.totalIncome) * 100).toFixed(1)}% Tổng thu` : '0%';

    pushRow('I. DOANH THU BÁN HÀNG & DỊCH VỤ (GỘP)', 'Doanh thu gộp', report.grossSalesTotal, 'Trước giảm trừ KM', prevReport?.grossSalesTotal);
    pushRow('  1.1. Vé bơi lẻ (Vé lượt)', 'Bán vé', report.revDailyPool, `${report.countDailyPool} vé`, prevReport?.revDailyPool);
    pushRow('  1.2. Gói bơi (Vé tháng & Nhiều buổi)', 'Gói bơi', report.revMultiMonthlyPool, `${report.countMultiMonthlyPool} gói`, prevReport?.revMultiMonthlyPool);
    pushRow('  1.3. Khóa học bơi (Nhóm & Kèm)', 'Đào tạo bơi', report.revLessonPool, `${report.countLessonPool} gói`, prevReport?.revLessonPool);
    pushRow('  1.4. Đào tạo & Vé Bóng rổ', 'Bóng rổ', report.revBasketball, `${report.countBasketball} gói/vé`, prevReport?.revBasketball);
    pushRow('  1.5. Bán lẻ sản phẩm tại quầy (POS)', 'Bán lẻ POS', report.revRetail, `${report.countRetailQty} món`, prevReport?.revRetail);
    pushRow('II. CÁC KHOẢN GIẢM TRỪ DOANH THU', 'Giảm trừ', -report.promoDiscountTotal, `Vé hủy đối chiếu: ${report.cancelledTicketsCount} vé (${report.cancelledTicketsValue.toLocaleString('vi-VN')}đ)`, prevReport ? -prevReport.promoDiscountTotal : undefined);
    pushRow('III. DOANH THU THUẦN BÁN HÀNG (I - II)', 'Doanh thu thuần', report.netSalesTotal, pctOfIncome(report.netSalesTotal), prevReport?.netSalesTotal);
    pushRow('IV. THU NHẬP HOẠT ĐỘNG KHÁC', 'Thu khác', report.totalOtherIncome, pctOfIncome(report.totalOtherIncome), prevReport?.totalOtherIncome);
    for (const [catName, val] of Object.entries(report.otherIncomeByCat)) {
        pushRow(`  • ${catName}`, 'Thu khác', val, '', prevReport?.otherIncomeByCat[catName]);
    }
    pushRow('TỔNG DOANH THU & THU NHẬP THUẦN (A = III + IV)', 'TỔNG THU', report.totalIncome, '100%', prevReport?.totalIncome);

    if (showExp) {
        s1Rows.push([]);
        pushRow('V. GIÁ VỐN & CHI PHÍ BIẾN ĐỔI (BIẾN PHÍ)', 'Biến phí', report.totalVariableCost, pctOfIncome(report.totalVariableCost), prevReport?.totalVariableCost);
        if (report.autoRetailCogs > 0) {
            pushRow('  • Giá vốn hàng bán lẻ POS (Tự động theo SL bán)', 'Giá vốn POS', report.autoRetailCogs, '', prevReport?.autoRetailCogs);
        }
        if (report.autoCoachTotal > 0) {
            pushRow('  • Thù lao & Hoa hồng HLV (Tự động từ chấm công)', 'Lương HLV', report.autoCoachTotal, '', prevReport?.autoCoachTotal);
        }
        if (report.shiftExpensesTotal > 0) {
            pushRow('  • Phiếu chi tiền mặt tại quầy lễ tân', 'Chi tại quầy', report.shiftExpensesTotal, `${report.shiftExpenseDetails.length} phiếu`, prevReport?.shiftExpensesTotal);
        }
        for (const [catName, val] of Object.entries(report.variableByCat)) {
            pushRow(`  • ${catName}`, 'Biến phí kế toán', val, '', prevReport?.variableByCat[catName]);
        }

        pushRow('VI. LỢI NHUẬN GỘP / SỐ DƯ ĐẢM PHÍ (B = A - V)', 'LỢI NHUẬN GỘP', report.grossProfit, `Biên LN gộp: ${report.grossMarginPct.toFixed(1)}%`, prevReport?.grossProfit);
        s1Rows.push([]);
        pushRow('VII. CHI PHÍ CỐ ĐỊNH (ĐỊNH PHÍ)', 'Định phí', report.totalFixedCost, pctOfIncome(report.totalFixedCost), prevReport?.totalFixedCost);
        for (const [catName, val] of Object.entries(report.fixedByCat)) {
            pushRow(`  • ${catName}`, 'Định phí', val, '', prevReport?.fixedByCat[catName]);
        }
        pushRow('TỔNG CHI PHÍ HOẠT ĐỘNG (C = V + VII)', 'TỔNG CHI', report.totalExpenses, pctOfIncome(report.totalExpenses), prevReport?.totalExpenses);
        s1Rows.push([]);
        pushRow('VIII. LỢI NHUẬN TRƯỚC THUẾ (EBT = A - C)', report.ebt >= 0 ? 'LÃI TRƯỚC THUẾ' : 'LỖ TRƯỚC THUẾ', report.ebt, `Biên EBT: ${report.ebtMarginPct.toFixed(1)}%`, prevReport?.ebt);
        const taxBasisLabel = report.taxConfig.basis === 'REVENUE' ? 'Thuế khoán (% Tổng thu)' : 'Thuế TNDN (% LN trước thuế)';
        pushRow(`IX. THUẾ ƯỚC TÍNH (${report.taxConfig.ratePct}% — ${taxBasisLabel})`, 'Thuế ước tính', report.estimatedTax, `${report.taxConfig.ratePct}%`, prevReport?.estimatedTax);
        pushRow('X. LỢI NHUẬN RÒNG SAU THUẾ (EAT = VIII - IX)', report.eat >= 0 ? 'LÃI RÒNG' : 'LỖ RÒNG', report.eat, `Tỷ suất LN sau thuế: ${report.eatMarginPct.toFixed(1)}%`, prevReport?.eat);

        s1Rows.push([]);
        s1Rows.push(['CHỈ SỐ ĐIỀU HÀNH & HÒA VỐN', 'GIÁ TRỊ', 'GHI CHÚ']);
        s1Rows.push(['Doanh thu hòa vốn ước tính (Break-even)', report.breakEvenRevenue ?? 0, report.breakEvenRevenue === null ? 'Chưa đủ dữ liệu biên LN gộp dương' : `Đạt ${report.breakEvenProgressPct?.toFixed(1) ?? 0}% điểm hòa vốn`]);
        s1Rows.push(['Tổng lượt khách check-in qua cổng', report.totalCheckins, `Bóng rổ: ${report.basketballCheckins} lượt`]);
        s1Rows.push(['Doanh thu bình quân / lượt khách', report.avgRevenuePerCheckin, 'VNĐ / lượt']);
        s1Rows.push(['Biến phí bình quân / lượt khách', report.avgVariableCostPerCheckin, 'VNĐ / lượt']);
    } else {
        s1Rows.push([]);
        s1Rows.push(['CHỈ SỐ VẬN HÀNH', 'GIÁ TRỊ', 'GHI CHÚ']);
        s1Rows.push(['Tổng lượt khách check-in qua cổng', report.totalCheckins, `Bóng rổ: ${report.basketballCheckins} lượt`]);
        s1Rows.push(['Doanh thu bình quân / lượt khách', report.avgRevenuePerCheckin, 'VNĐ / lượt']);
    }

    const ws1 = XLSX.utils.aoa_to_sheet(s1Rows);
    ws1['!cols'] = autoFitCols(s1Rows);
    XLSX.utils.book_append_sheet(wb, ws1, showExp ? '01_Tong_Quan_KQKD' : '01_Tong_Hop_Doanh_Thu');

    // =========================================================================
    // SHEET 2: 02_KQKD_Theo_Ky (Ma trận ngang theo Tháng hoặc Ngày)
    // =========================================================================
    const matrixCols = report.matrixPoints.map(p => p.label);
    const s2Header = ['CHỈ TIÊU', ...matrixCols, 'TỔNG CỘNG', 'TRUNG BÌNH'];
    const buildMatrixRow = (label: string, getter: (p: typeof report.matrixPoints[number]) => number) => {
        const vals = report.matrixPoints.map(getter);
        const total = vals.reduce((s, v) => s + v, 0);
        const avg = vals.length > 0 ? Math.round(total / vals.length) : 0;
        return [label, ...vals, total, avg];
    };

    const s2Rows: any[][] = [
        [showExp ? `MA TRẬN KẾT QUẢ KINH DOANH THEO ${report.useMonthlyGranularity ? 'THÁNG' : 'NGÀY'}` : `DOANH THU THEO ${report.useMonthlyGranularity ? 'THÁNG' : 'NGÀY'}`],
        [`Kỳ báo cáo: ${report.bounds.label}`],
        [],
        s2Header,
        buildMatrixRow('Doanh thu gộp bán hàng', p => p.grossSales),
        buildMatrixRow('Giảm trừ khuyến mãi', p => -p.promoDiscount),
        buildMatrixRow('Doanh thu thuần bán hàng', p => p.netSales),
        buildMatrixRow('Thu nhập khác', p => p.otherIncome),
        buildMatrixRow('TỔNG DOANH THU & THU NHẬP', p => p.totalIncome),
    ];

    if (showExp) {
        s2Rows.push(
            buildMatrixRow('Giá vốn POS (tự động)', p => p.autoCogs),
            buildMatrixRow('Lương HLV (tự động)', p => p.coachPayroll),
            buildMatrixRow('Phiếu chi tại quầy', p => p.shiftExpenses),
            buildMatrixRow('Biến phí kế toán khác', p => p.manualVariableCost),
            buildMatrixRow('TỔNG BIẾN PHÍ', p => p.totalVariableCost),
            buildMatrixRow('LỢI NHUẬN GỘP', p => p.grossProfit),
            buildMatrixRow('ĐỊNH PHÍ', p => p.fixedCost),
            buildMatrixRow('TỔNG CHI PHÍ', p => p.totalExpenses),
            buildMatrixRow('LỢI NHUẬN TRƯỚC THUẾ (EBT)', p => p.ebt),
            buildMatrixRow(`THUẾ ƯỚC TÍNH (${report.taxConfig.ratePct}%)`, p => p.estimatedTax),
            buildMatrixRow('LỢI NHUẬN SAU THUẾ (EAT)', p => p.eat),
        );
    }

    const ws2 = XLSX.utils.aoa_to_sheet(s2Rows);
    ws2['!cols'] = autoFitCols(s2Rows, 11, 36);
    XLSX.utils.book_append_sheet(wb, ws2, showExp ? '02_KQKD_Theo_Ky' : '02_Doanh_Thu_Theo_Ky');

    // =========================================================================
    // SHEET 3: 03_Doanh_Thu_Dich_Vu
    // =========================================================================
    const s3Rows: any[][] = [
        ['BẢNG 1: DOANH THU THEO TỪNG LOẠI VÉ & GÓI DỊCH VỤ'],
        ['STT', 'Nhóm dịch vụ', 'Tên loại vé / gói', 'Số lượng bán', 'Doanh thu gộp (VNĐ)', 'Giảm giá KM (VNĐ)', 'Doanh thu thuần (VNĐ)'],
        ...report.serviceBreakdown.map((sv, i) => [
            i + 1,
            sv.group,
            sv.name,
            sv.quantity,
            sv.grossAmount,
            sv.discountAmount,
            sv.netAmount,
        ]),
        [],
        ['BẢNG 2: DOANH THU BÁN LẺ SẢN PHẨM QUẦY POS'],
        showExp
            ? ['STT', 'Sản phẩm', 'Đơn vị', 'Số lượng', 'Doanh thu (VNĐ)', 'Giá vốn (VNĐ)', 'Lãi gộp (VNĐ)', 'Biên lãi gộp (%)']
            : ['STT', 'Sản phẩm', 'Đơn vị', 'Số lượng', 'Doanh thu (VNĐ)'],
        ...report.productBreakdown.map((pr, i) =>
            showExp
                ? [i + 1, pr.productName, pr.unit, pr.quantity, pr.revenue, pr.cogsTotal, pr.grossProfit, `${pr.grossMarginPct.toFixed(1)}%`]
                : [i + 1, pr.productName, pr.unit, pr.quantity, pr.revenue]
        ),
        [],
        ['BẢNG 3: DOANH SỐ THEO NHÂN VIÊN BÁN HÀNG'],
        ['STT', 'Nhân viên', 'Số vé/gói', 'Doanh thu vé (VNĐ)', 'Đơn POS', 'Doanh thu POS (VNĐ)', 'Tổng doanh thu (VNĐ)'],
        ...report.staffSales.map((st, i) => [
            i + 1,
            st.staffName,
            st.ticketCount,
            st.ticketRevenue,
            st.retailOrdersCount,
            st.retailRevenue,
            st.totalRevenue,
        ]),
    ];

    const ws3 = XLSX.utils.aoa_to_sheet(s3Rows);
    ws3['!cols'] = autoFitCols(s3Rows);
    XLSX.utils.book_append_sheet(wb, ws3, '03_Doanh_Thu_Dich_Vu');

    // =========================================================================
    // SHEET 4: 04_Chi_Tiet_Don_Ve
    // =========================================================================
    const s4Rows: any[][] = [
        ['CHI TIẾT VÉ & GÓI DỊCH VỤ ĐÃ BÁN'],
        canViewPhone
            ? ['STT', 'Ngày bán', 'Nhóm', 'Tên vé / Gói', 'Khách hàng', 'SĐT', 'Mã thẻ', 'Giá gốc', 'Giảm giá', 'Thực thu', 'Thanh toán', 'Người bán']
            : ['STT', 'Ngày bán', 'Nhóm', 'Tên vé / Gói', 'Khách hàng', 'Mã thẻ', 'Giá gốc', 'Giảm giá', 'Thực thu', 'Thanh toán', 'Người bán'],
        ...report.ticketDetails.map((t, i) =>
            canViewPhone
                ? [
                    i + 1,
                    t.dateStr,
                    t.sportType === 'BASKETBALL' ? 'Bóng rổ' : t.category,
                    t.typeName,
                    t.customerName,
                    t.customerPhone,
                    maskCardCode(t.cardCode, userRole) || '',
                    t.grossAmount,
                    t.discountAmount,
                    t.pricePaid,
                    formatPaymentMethod(t.paymentMethod),
                    t.soldByName,
                ]
                : [
                    i + 1,
                    t.dateStr,
                    t.sportType === 'BASKETBALL' ? 'Bóng rổ' : t.category,
                    t.typeName,
                    t.customerName,
                    maskCardCode(t.cardCode, userRole) || '',
                    t.grossAmount,
                    t.discountAmount,
                    t.pricePaid,
                    formatPaymentMethod(t.paymentMethod),
                    t.soldByName,
                ]
        ),
        [],
        ['CHI TIẾT BÁN LẺ SẢN PHẨM POS'],
        ['STT', 'Ngày bán', 'Mã đơn', 'Sản phẩm', 'ĐVT', 'SL', 'Đơn giá', 'Thành tiền', 'Thanh toán', 'Người bán'],
        ...report.retailDetails.map((r, i) => [
            i + 1,
            r.dateStr,
            r.orderId.substring(0, 8).toUpperCase(),
            r.productName,
            r.unit,
            r.quantity,
            r.unitPrice,
            r.subtotal,
            formatPaymentMethod(r.paymentMethod),
            r.soldByName,
        ]),
    ];

    const ws4 = XLSX.utils.aoa_to_sheet(s4Rows);
    ws4['!cols'] = autoFitCols(s4Rows);
    XLSX.utils.book_append_sheet(wb, ws4, '04_Chi_Tiet_Don_Ve');

    // =========================================================================
    // SHEET 5 & 6 (CHỈ XUẤT KHI CÓ QUYỀN XEM CHI PHÍ)
    // =========================================================================
    if (showExp) {
        const s5Rows: any[][] = [
            ['SỔ CHI PHÍ TỔNG HỢP (ĐỊNH PHÍ + BIẾN PHÍ KẾ TOÁN + PHIẾU CHI QUẦY)'],
            ['STT', 'Ngày', 'Kỳ KQKD', 'Nguồn', 'Nhóm chi phí', 'Danh mục', 'Nội dung chi tiết', 'H/T Thanh toán', 'Số tiền (VNĐ)', 'Người lập'],
        ];
        let idx = 1;
        for (const tx of report.expenseTransactions) {
            s5Rows.push([
                idx++,
                tx.transaction_date,
                tx.accounting_month,
                'Kế toán Admin',
                tx.cost_type === 'FIXED' ? 'Định phí' : 'Biến phí',
                tx.category_name,
                tx.description,
                formatPaymentMethod(tx.payment_method),
                tx.amount,
                tx.created_by_name || 'Admin',
            ]);
        }
        for (const se of report.shiftExpenseDetails) {
            s5Rows.push([
                idx++,
                se.dateStr,
                se.dateStr.slice(0, 7),
                'Phiếu chi quầy',
                'Biến phí',
                'Phiếu chi tiền mặt tại quầy',
                se.reason,
                'Tiền mặt',
                se.amount,
                se.createdByName,
            ]);
        }

        const ws5 = XLSX.utils.aoa_to_sheet(s5Rows);
        ws5['!cols'] = autoFitCols(s5Rows);
        XLSX.utils.book_append_sheet(wb, ws5, '05_So_Chi_Phi_Tong_Hop');

        const s6Rows: any[][] = [
            ['BẢNG 1: TỔNG HỢP THÙ LAO HUẤN LUYỆN VIÊN'],
            ['STT', 'Huấn luyện viên', 'Số buổi nhóm', 'Thù lao nhóm (VNĐ)', 'Số buổi kèm', 'Thù lao kèm (VNĐ)', 'Tổng thù lao (VNĐ)'],
            ...report.coachPayrolls.map((c, i) => [
                i + 1,
                c.coachName,
                c.groupSessions,
                c.groupAmount,
                c.privateSessions,
                c.privateAmount,
                c.totalAmount,
            ]),
            [],
            ['BẢNG 2: CHI TIẾT TỪNG BUỔI DẠY TRONG KỲ'],
            ['STT', 'Ngày', 'HLV', 'Hình thức', 'Lớp / Gói', 'Học viên', 'Thù lao (VNĐ)', 'Ghi chú'],
            ...report.coachSessionDetails.map((d, i) => [
                i + 1,
                d.date,
                d.coachName,
                d.sessionType === 'GROUP' ? 'Lớp nhóm' : 'Lớp kèm (Check-in)',
                d.className,
                d.customerName,
                d.amount,
                d.note,
            ]),
        ];

        const ws6 = XLSX.utils.aoa_to_sheet(s6Rows);
        ws6['!cols'] = autoFitCols(s6Rows);
        XLSX.utils.book_append_sheet(wb, ws6, '06_Chi_Tiet_Luong_HLV');
    }

    // =========================================================================
    // SHEET CUỐI: 07_Dong_Tien_Va_Goi_Ton (hoặc 05_Dong_Tien_Thu_Va_Goi_Ton)
    // =========================================================================
    const sLastRows: any[][] = [
        [showExp ? 'BẢNG 1: ĐỐI SOÁT DÒNG TIỀN THEO PHƯƠNG THỨC THANH TOÁN' : 'BẢNG 1: TỔNG HỢP THU THEO PHƯƠNG THỨC THANH TOÁN'],
        showExp
            ? ['Kênh thanh toán', 'Thu bán vé', 'Thu POS', 'Thu khác', 'Tổng thu (VNĐ)', 'Chi kế toán', 'Chi tại quầy', 'Tổng chi (VNĐ)', 'Dòng tiền ròng (VNĐ)']
            : ['Kênh thanh toán', 'Thu bán vé', 'Thu POS', 'Thu khác', 'Tổng thu (VNĐ)'],
        ...report.paymentChannels.map(ch =>
            showExp
                ? [ch.label, ch.ticketRevenue, ch.retailRevenue, ch.otherIncome, ch.totalInflow, ch.accountingExpenseOutflow, ch.shiftExpenseOutflow, ch.totalOutflow, ch.netCashflow]
                : [ch.label, ch.ticketRevenue, ch.retailRevenue, ch.otherIncome, ch.totalInflow]
        ),
        [],
        ['BẢNG 2: GÓI TRẢ TRƯỚC ĐANG LƯU HÀNH (NGHĨA VỤ CHƯA THỰC HIỆN HIỆN TẠI)'],
        ['Loại gói', 'Số gói đang hiệu lực', 'Tổng số buổi còn lại', 'Giá trị trả trước ước tính (VNĐ)'],
        ...report.deferredPackages.byCategory.map(c => [
            c.label,
            c.packageCount,
            c.remainingSessions,
            c.estimatedValue,
        ]),
        [
            'TỔNG CỘNG GÓI TỒN',
            report.deferredPackages.totalActivePackages,
            report.deferredPackages.totalRemainingSessions,
            report.deferredPackages.estimatedDeferredValue,
        ],
    ];

    const wsLast = XLSX.utils.aoa_to_sheet(sLastRows);
    wsLast['!cols'] = autoFitCols(sLastRows);
    XLSX.utils.book_append_sheet(wb, wsLast, showExp ? '07_Dong_Tien_Va_Goi_Ton' : '05_Dong_Tien_Thu_Va_Goi_Ton');

    const safeFrom = report.bounds.from;
    const safeTo = report.bounds.to;
    XLSX.writeFile(wb, `Bao_Cao_KQKD_${safeFrom}_${safeTo}.xlsx`);
}
