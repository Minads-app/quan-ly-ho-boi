/* eslint-disable @typescript-eslint/no-explicit-any */
import ExcelJS from 'exceljs';
import { supabase } from '../lib/supabase';
import { fetchAllSupabaseRows, getMonthsInRange } from './financialService';
import { toVNDateStr } from './businessReportService';
import { getLastDayOfMonthLocal } from './helpers';

export type DailyMatrixMetric = 'REVENUE' | 'QUANTITY' | 'BOTH';

export interface DailyMatrixExportOptions {
    fromMonth: string; // YYYY-MM
    toMonth: string;   // YYYY-MM
    metric: DailyMatrixMetric;
    bizName?: string;
}

export interface DailyMatrixExportResult {
    fileName: string;
    monthCount: number;
    ticketCount: number;
    totalRevenue: number;
    otherTicketTypes: string[];
}

type SwimmingRowKey =
    | 'DAILY'
    | 'COMBO_10'
    | 'COMBO_30'
    | 'LESSON_1_1'
    | 'LESSON_1_2'
    | 'LESSON_1_4'
    | 'LESSON_GROUP'
    | 'OTHER';

const STANDARD_SWIMMING_ROWS: { key: Exclude<SwimmingRowKey, 'OTHER'>; label: string }[] = [
    { key: 'DAILY', label: 'Vé bơi lượt (vãng lai)' },
    { key: 'COMBO_10', label: 'Vé combo 10 buổi' },
    { key: 'COMBO_30', label: 'Vé tháng combo 30 buổi' },
    { key: 'LESSON_1_1', label: 'Khóa bơi 1:1' },
    { key: 'LESSON_1_2', label: 'Khóa bơi 1:2' },
    { key: 'LESSON_1_4', label: 'Khóa bơi 1:4' },
    { key: 'LESSON_GROUP', label: 'Khóa bơi nhóm' },
];

const WEEKDAY_LABELS = [
    'Chủ Nhật',
    'Thứ Hai',
    'Thứ Ba',
    'Thứ Tư',
    'Thứ Năm',
    'Thứ Sáu',
    'Thứ Bảy',
];

// Bảng màu khớp mẫu hình ảnh
const COLORS = {
    GREEN_HEADER: 'FF00FF00',     // Hàng thứ (xanh lá tươi)
    YELLOW_GROUP: 'FFFFFF00',     // Thanh nhóm BƠI (vàng tươi)
    WEEKDAY_DATE: 'FFC9DAF8',     // Ô ngày T2-T6 (xanh dương nhạt)
    WEEKEND_BG: 'FFFFF2CC',       // Ô ngày + cột T7/CN (vàng kem)
    TOTAL_COL_HEADER: 'FFD9EAD3', // Tiêu đề cột Tổng tháng (xanh nhạt dịu)
    TOTAL_COL_BG: 'FFF3F6F4',     // Nền cột Tổng tháng
    TOTAL_ROW_BG: 'FFE2EFDA',     // Hàng Tổng cộng
    TITLE_TEXT: 'FF1E293B',       // Chữ tiêu đề chính
    SUBTITLE_TEXT: 'FF475569',    // Chữ phụ
    BORDER: 'FF94A3B8',           // Viền xám dịu
    BORDER_DARK: 'FF000000',      // Viền đen nhấn cho header
};

const THIN_BORDER: Partial<ExcelJS.Borders> = {
    top: { style: 'thin', color: { argb: COLORS.BORDER } },
    left: { style: 'thin', color: { argb: COLORS.BORDER } },
    bottom: { style: 'thin', color: { argb: COLORS.BORDER } },
    right: { style: 'thin', color: { argb: COLORS.BORDER } },
};

const HEADER_BORDER: Partial<ExcelJS.Borders> = {
    top: { style: 'thin', color: { argb: COLORS.BORDER_DARK } },
    left: { style: 'thin', color: { argb: COLORS.BORDER_DARK } },
    bottom: { style: 'thin', color: { argb: COLORS.BORDER_DARK } },
    right: { style: 'thin', color: { argb: COLORS.BORDER_DARK } },
};

function colIndexToLetter(colIdx: number): string {
    let n = colIdx;
    let letter = '';
    while (n > 0) {
        const rem = (n - 1) % 26;
        letter = String.fromCharCode(65 + rem) + letter;
        n = Math.floor((n - 1) / 26);
    }
    return letter;
}

function classifySwimmingTicket(tt: any): SwimmingRowKey {
    const category = String(tt?.category || '').toUpperCase();
    const name = String(tt?.name || '').trim();
    const classType = String(tt?.lesson_class_type || '').toUpperCase();
    const studentCount = Number(tt?.student_count) || 0;
    const sessionCount = Number(tt?.session_count) || 0;

    if (category === 'DAILY') {
        return 'DAILY';
    }

    if (category === 'LESSON') {
        if (
            studentCount === 1 ||
            classType === 'ONE_ON_ONE' ||
            /1\s*[:x/-]\s*1\b|1\s*kèm\s*1\b|\bkèm\s*1\b/i.test(name)
        ) {
            return 'LESSON_1_1';
        }
        if (
            studentCount === 2 ||
            classType === 'ONE_ON_TWO' ||
            /1\s*[:x/-]\s*2\b|1\s*kèm\s*2\b|\bkèm\s*2\b/i.test(name)
        ) {
            return 'LESSON_1_2';
        }
        if (
            studentCount === 4 ||
            /1\s*[:x/-]\s*4\b|1\s*kèm\s*4\b|\bkèm\s*4\b/i.test(name)
        ) {
            return 'LESSON_1_4';
        }
        if (classType === 'GROUP' || /nhóm|group/i.test(name)) {
            return 'LESSON_GROUP';
        }
        return 'OTHER';
    }

    if (category === 'MONTHLY') {
        if (sessionCount === 10 || /\b10\s*buổi\b|\bcombo\s*10\b/i.test(name)) {
            return 'COMBO_10';
        }
        return 'COMBO_30';
    }

    if (category === 'MULTI') {
        if (sessionCount === 30 || /\b30\s*buổi\b|vé\s*tháng/i.test(name)) {
            return 'COMBO_30';
        }
        if (sessionCount === 10 || /\b10\s*buổi\b|\bcombo\s*10\b/i.test(name)) {
            return 'COMBO_10';
        }
        return 'OTHER';
    }

    return 'OTHER';
}

interface DayMetricCell {
    revenue: number;
    quantity: number;
}

type MonthBucket = Record<SwimmingRowKey, Record<number, DayMetricCell>>;

function createEmptyMonthBucket(): MonthBucket {
    return {
        DAILY: {},
        COMBO_10: {},
        COMBO_30: {},
        LESSON_1_1: {},
        LESSON_1_2: {},
        LESSON_1_4: {},
        LESSON_GROUP: {},
        OTHER: {},
    };
}

function getWeekdayIndex(year: number, month: number, day: number): number {
    // 0 = Chủ Nhật, 1 = Thứ Hai, ..., 6 = Thứ Bảy
    return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

function isWeekendDay(year: number, month: number, day: number): boolean {
    const wd = getWeekdayIndex(year, month, day);
    return wd === 0 || wd === 6;
}

function renderMatrixBlock(params: {
    ws: ExcelJS.Worksheet;
    startRow: number;
    year: number;
    month: number;
    daysInMonth: number;
    bucket: MonthBucket;
    rows: { key: SwimmingRowKey; label: string }[];
    sectionTitle: string;
    metricField: 'revenue' | 'quantity';
    showSectionTitle: boolean;
}): number {
    const {
        ws,
        startRow,
        year,
        month,
        daysInMonth,
        bucket,
        rows,
        sectionTitle,
        metricField,
        showSectionTitle,
    } = params;

    let rowIdx = startRow;
    const totalColIdx = daysInMonth + 2; // Col 1 = label, Col 2..daysInMonth+1 = days, Col totalColIdx = TỔNG THÁNG
    const firstDayColLetter = colIndexToLetter(2);
    const lastDayColLetter = colIndexToLetter(daysInMonth + 1);

    if (showSectionTitle) {
        const titleCell = ws.getCell(rowIdx, 1);
        titleCell.value = sectionTitle;
        titleCell.font = { name: 'Arial', size: 11, bold: true, color: { argb: COLORS.TITLE_TEXT } };
        titleCell.alignment = { vertical: 'middle', horizontal: 'left' };
        ws.mergeCells(rowIdx, 1, rowIdx, totalColIdx);
        ws.getRow(rowIdx).height = 22;
        rowIdx += 1;
    }

    // Hàng THỨ (nền xanh lá tươi như hình, bắt đầu từ ngày 1, không căn theo tuần)
    const weekdayRow = ws.getRow(rowIdx);
    weekdayRow.height = 21;
    const wdCorner = weekdayRow.getCell(1);
    wdCorner.value = '';
    wdCorner.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.GREEN_HEADER } };
    wdCorner.border = HEADER_BORDER;

    for (let d = 1; d <= daysInMonth; d++) {
        const c = weekdayRow.getCell(d + 1);
        const wd = getWeekdayIndex(year, month, d);
        c.value = WEEKDAY_LABELS[wd];
        c.font = { name: 'Arial', size: 10, bold: true, color: { argb: COLORS.BORDER_DARK } };
        c.alignment = { vertical: 'middle', horizontal: 'center' };
        c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.GREEN_HEADER } };
        c.border = HEADER_BORDER;
    }

    const wdTotal = weekdayRow.getCell(totalColIdx);
    wdTotal.value = 'TỔNG THÁNG';
    wdTotal.font = { name: 'Arial', size: 10, bold: true, color: { argb: COLORS.BORDER_DARK } };
    wdTotal.alignment = { vertical: 'middle', horizontal: 'center' };
    wdTotal.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.TOTAL_COL_HEADER } };
    wdTotal.border = HEADER_BORDER;
    ws.mergeCells(rowIdx, totalColIdx, rowIdx + 1, totalColIdx);

    rowIdx += 1;

    // Hàng BƠI (vàng tươi) + ô ngày (1/m, 2/m... xanh dương nhạt cho ngày thường, vàng kem cho T7/CN)
    const dateRow = ws.getRow(rowIdx);
    dateRow.height = 21;
    const groupCell = dateRow.getCell(1);
    groupCell.value = 'BƠI';
    groupCell.font = { name: 'Arial', size: 11, bold: true, color: { argb: COLORS.BORDER_DARK } };
    groupCell.alignment = { vertical: 'middle', horizontal: 'center' };
    groupCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.YELLOW_GROUP } };
    groupCell.border = HEADER_BORDER;

    for (let d = 1; d <= daysInMonth; d++) {
        const c = dateRow.getCell(d + 1);
        const weekend = isWeekendDay(year, month, d);
        c.value = `${d}/${month}`;
        c.font = { name: 'Arial', size: 10, italic: true, bold: weekend, color: { argb: COLORS.BORDER_DARK } };
        c.alignment = { vertical: 'middle', horizontal: 'center' };
        c.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: weekend ? COLORS.WEEKEND_BG : COLORS.WEEKDAY_DATE },
        };
        c.border = HEADER_BORDER;
    }

    // Đảm bảo ô phía dưới của cột TỔNG THÁNG (đã merge) có viền đầy đủ
    const totalDateCell = dateRow.getCell(totalColIdx);
    totalDateCell.border = HEADER_BORDER;

    rowIdx += 1;
    const firstDataRow = rowIdx;

    // Các dòng dịch vụ bơi
    for (const rDef of rows) {
        const dataRow = ws.getRow(rowIdx);
        dataRow.height = 20;

        const labelCell = dataRow.getCell(1);
        labelCell.value = rDef.label;
        labelCell.font = { name: 'Arial', size: 10, italic: true, color: { argb: COLORS.BORDER_DARK } };
        labelCell.alignment = { vertical: 'middle', horizontal: 'right', indent: 1 };
        labelCell.border = THIN_BORDER;

        let rowSum = 0;
        for (let d = 1; d <= daysInMonth; d++) {
            const c = dataRow.getCell(d + 1);
            const weekend = isWeekendDay(year, month, d);
            const cellData = bucket[rDef.key]?.[d];
            const val = cellData ? cellData[metricField] : 0;
            rowSum += val;

            c.value = val > 0 ? val : null;
            c.numFmt = '#,##0';
            c.font = { name: 'Arial', size: 10, color: { argb: COLORS.BORDER_DARK } };
            c.alignment = { vertical: 'middle', horizontal: 'right' };
            if (weekend) {
                c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.WEEKEND_BG } };
            }
            c.border = THIN_BORDER;
        }

        const totalCell = dataRow.getCell(totalColIdx);
        totalCell.value = {
            formula: `SUM(${firstDayColLetter}${rowIdx}:${lastDayColLetter}${rowIdx})`,
            result: rowSum,
        };
        totalCell.numFmt = '#,##0';
        totalCell.font = { name: 'Arial', size: 10, bold: true, color: { argb: COLORS.BORDER_DARK } };
        totalCell.alignment = { vertical: 'middle', horizontal: 'right' };
        totalCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.TOTAL_COL_BG } };
        totalCell.border = THIN_BORDER;

        rowIdx += 1;
    }

    const lastDataRow = rowIdx - 1;

    // Hàng Tổng cộng theo ngày
    const totalRow = ws.getRow(rowIdx);
    totalRow.height = 22;

    const totalLabel = totalRow.getCell(1);
    totalLabel.value =
        metricField === 'revenue' ? 'Tổng doanh thu (VNĐ)' : 'Tổng số lượng (vé/gói)';
    totalLabel.font = { name: 'Arial', size: 10, bold: true, color: { argb: COLORS.BORDER_DARK } };
    totalLabel.alignment = { vertical: 'middle', horizontal: 'right', indent: 1 };
    totalLabel.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.TOTAL_ROW_BG } };
    totalLabel.border = HEADER_BORDER;

    let grandTotal = 0;
    for (let d = 1; d <= daysInMonth; d++) {
        const colLetter = colIndexToLetter(d + 1);
        const daySum = rows.reduce((sum, rDef) => {
            const cellData = bucket[rDef.key]?.[d];
            return sum + (cellData ? cellData[metricField] : 0);
        }, 0);
        grandTotal += daySum;

        const c = totalRow.getCell(d + 1);
        c.value = {
            formula: `SUM(${colLetter}${firstDataRow}:${colLetter}${lastDataRow})`,
            result: daySum,
        };
        c.numFmt = '#,##0';
        c.font = { name: 'Arial', size: 10, bold: true, color: { argb: COLORS.BORDER_DARK } };
        c.alignment = { vertical: 'middle', horizontal: 'right' };
        c.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: isWeekendDay(year, month, d) ? COLORS.WEEKEND_BG : COLORS.TOTAL_ROW_BG },
        };
        c.border = HEADER_BORDER;
    }

    const grandTotalColLetter = colIndexToLetter(totalColIdx);
    const grandCell = totalRow.getCell(totalColIdx);
    grandCell.value = {
        formula: `SUM(${grandTotalColLetter}${firstDataRow}:${grandTotalColLetter}${lastDataRow})`,
        result: grandTotal,
    };
    grandCell.numFmt = '#,##0';
    grandCell.font = { name: 'Arial', size: 10, bold: true, color: { argb: COLORS.BORDER_DARK } };
    grandCell.alignment = { vertical: 'middle', horizontal: 'right' };
    grandCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.TOTAL_ROW_BG } };
    grandCell.border = HEADER_BORDER;

    return rowIdx + 1;
}

export async function exportDailySwimmingMatrixExcel(
    opts: DailyMatrixExportOptions
): Promise<DailyMatrixExportResult> {
    const safeFrom = opts.fromMonth <= opts.toMonth ? opts.fromMonth : opts.toMonth;
    const safeTo = opts.fromMonth <= opts.toMonth ? opts.toMonth : opts.fromMonth;
    const months = getMonthsInRange(safeFrom, safeTo);

    if (months.length === 0) {
        throw new Error('Khoảng tháng xuất không hợp lệ.');
    }

    const [toYear, toMonthNum] = safeTo.split('-').map(Number);
    const fromDate = `${safeFrom}-01`;
    const toDate = getLastDayOfMonthLocal(toYear, toMonthNum);
    const fromIso = `${fromDate}T00:00:00+07:00`;
    const toIso = `${toDate}T23:59:59.999+07:00`;

    // Chỉ truy vấn tickets + metadata ticket_types để tải nhanh cả năm
    const res = await fetchAllSupabaseRows<any>((fromIdx, toIdx) =>
        supabase
            .from('tickets')
            .select(`
                id, price_paid, sold_at, status,
                ticket_types!inner(
                    id, name, category, price, sport_type,
                    lesson_class_type, student_count, session_count, duration_months, validity_days
                )
            `)
            .gt('price_paid', 0)
            .neq('status', 'CANCELLED')
            .gte('sold_at', fromIso)
            .lte('sold_at', toIso)
            .order('sold_at', { ascending: true })
            .order('id', { ascending: true })
            .range(fromIdx, toIdx)
    );

    if (res.error) {
        throw new Error(`Lỗi tải dữ liệu vé bơi: ${res.error.message || 'Không xác định'}`);
    }

    const buckets: Record<string, MonthBucket> = {};
    for (const mKey of months) {
        buckets[mKey] = createEmptyMonthBucket();
    }

    const otherTypeNames = new Set<string>();
    let ticketCount = 0;
    let totalRevenue = 0;

    for (const row of (res.data || []) as any[]) {
        const tt = Array.isArray(row.ticket_types) ? row.ticket_types[0] : row.ticket_types;
        if (!tt) continue;
        // Chỉ lấy dịch vụ BƠI (bỏ Bóng rổ, không có Cầu lông)
        if (String(tt.sport_type || '').toUpperCase() === 'BASKETBALL') continue;

        const dateStr = toVNDateStr(row.sold_at);
        if (!dateStr) continue;
        const mKey = dateStr.slice(0, 7);
        const dayNum = Number(dateStr.slice(8, 10));
        if (!buckets[mKey] || !dayNum) continue;

        const pricePaid = Number(row.price_paid) || 0;
        const rowKey = classifySwimmingTicket(tt);
        if (rowKey === 'OTHER') {
            otherTypeNames.add(String(tt.name || 'Không rõ tên'));
        }

        if (!buckets[mKey][rowKey][dayNum]) {
            buckets[mKey][rowKey][dayNum] = { revenue: 0, quantity: 0 };
        }
        buckets[mKey][rowKey][dayNum].revenue += pricePaid;
        buckets[mKey][rowKey][dayNum].quantity += 1;

        ticketCount += 1;
        totalRevenue += pricePaid;
    }

    const rowsToRender: { key: SwimmingRowKey; label: string }[] = [
        ...STANDARD_SWIMMING_ROWS,
        ...(otherTypeNames.size > 0
            ? [{ key: 'OTHER' as const, label: 'Dịch vụ bơi khác' }]
            : []),
    ];

    const metricLabel =
        opts.metric === 'REVENUE'
            ? 'Doanh thu thực thu (VNĐ)'
            : opts.metric === 'QUANTITY'
              ? 'Số lượng vé/gói bán ra'
              : 'Doanh thu thực thu (VNĐ) & Số lượng vé/gói bán ra';

    const wb = new ExcelJS.Workbook();
    wb.creator = opts.bizName || 'Phần Mềm Vé Bơi';
    wb.created = new Date();

    const exportedAtStr = new Date().toLocaleString('vi-VN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });

    for (const mKey of months) {
        const [year, month] = mKey.split('-').map(Number);
        const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
        const sheetName = `T${String(month).padStart(2, '0')}-${year}`;
        const totalColIdx = daysInMonth + 2;

        const freezeRow = opts.metric === 'BOTH' ? 6 : 5;
        const ws = wb.addWorksheet(sheetName, {
            views: [
                {
                    state: 'frozen',
                    xSplit: 1,
                    ySplit: freezeRow,
                    activeCell: `B${freezeRow + 1}`,
                },
            ],
            pageSetup: {
                orientation: 'landscape',
                paperSize: 9, // A4
                fitToPage: true,
                fitToWidth: 1,
                fitToHeight: 0,
            },
        });

        // Độ rộng cột
        ws.getColumn(1).width = 28;
        for (let d = 1; d <= daysInMonth; d++) {
            ws.getColumn(d + 1).width = opts.metric === 'QUANTITY' ? 10.5 : 13.5;
        }
        ws.getColumn(totalColIdx).width = 16;

        // Khối tiêu đề đầu sheet
        const titleRow = ws.getRow(1);
        titleRow.height = 26;
        ws.mergeCells(1, 1, 1, totalColIdx);
        const titleCell = titleRow.getCell(1);
        titleCell.value = `BÁO CÁO CHI TIẾT DỊCH VỤ BƠI THEO NGÀY — THÁNG ${String(month).padStart(2, '0')}/${year}`;
        titleCell.font = { name: 'Arial', size: 14, bold: true, color: { argb: COLORS.TITLE_TEXT } };
        titleCell.alignment = { vertical: 'middle', horizontal: 'left' };

        const subRow = ws.getRow(2);
        subRow.height = 18;
        ws.mergeCells(2, 1, 2, totalColIdx);
        const subCell = subRow.getCell(1);
        subCell.value = `${opts.bizName ? `${opts.bizName} · ` : ''}Chỉ tiêu: ${metricLabel} · Xuất lúc: ${exportedAtStr}`;
        subCell.font = { name: 'Arial', size: 10, italic: true, color: { argb: COLORS.SUBTITLE_TEXT } };
        subCell.alignment = { vertical: 'middle', horizontal: 'left' };

        ws.getRow(3).height = 8;

        let nextRow = 4;
        if (opts.metric === 'REVENUE' || opts.metric === 'BOTH') {
            nextRow = renderMatrixBlock({
                ws,
                startRow: nextRow,
                year,
                month,
                daysInMonth,
                bucket: buckets[mKey],
                rows: rowsToRender,
                sectionTitle: 'I. DOANH THU THỰC THU (VNĐ)',
                metricField: 'revenue',
                showSectionTitle: opts.metric === 'BOTH',
            });
        }

        if (opts.metric === 'BOTH') {
            ws.getRow(nextRow).height = 12;
            nextRow += 1;
        }

        if (opts.metric === 'QUANTITY' || opts.metric === 'BOTH') {
            nextRow = renderMatrixBlock({
                ws,
                startRow: nextRow,
                year,
                month,
                daysInMonth,
                bucket: buckets[mKey],
                rows: rowsToRender,
                sectionTitle: 'II. SỐ LƯỢNG VÉ / GÓI BÁN RA (LƯỢT / GÓI)',
                metricField: 'quantity',
                showSectionTitle: opts.metric === 'BOTH',
            });
        }

        if (otherTypeNames.size > 0) {
            ws.getRow(nextRow).height = 8;
            nextRow += 1;
            ws.mergeCells(nextRow, 1, nextRow, totalColIdx);
            const noteCell = ws.getCell(nextRow, 1);
            noteCell.value = `Ghi chú — "Dịch vụ bơi khác" gồm các loại vé: ${Array.from(otherTypeNames).join(', ')}`;
            noteCell.font = { name: 'Arial', size: 9, italic: true, color: { argb: COLORS.SUBTITLE_TEXT } };
            noteCell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
        }
    }

    const suffix =
        opts.metric === 'REVENUE'
            ? 'Doanh_Thu'
            : opts.metric === 'QUANTITY'
              ? 'So_Luong'
              : 'Doanh_Thu_Va_So_Luong';
    const fileName = `Bao_Cao_Boi_Theo_Ngay_${safeFrom}_den_${safeTo}_${suffix}.xlsx`;

    const buffer = await wb.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    return {
        fileName,
        monthCount: months.length,
        ticketCount,
        totalRevenue,
        otherTicketTypes: Array.from(otherTypeNames),
    };
}
