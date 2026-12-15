import * as XLSX from 'xlsx';
import type {
    InventoryLogType,
    InventoryMovementReportData,
    InventoryMovementRow,
} from './inventoryReportService';

export interface ExportInventoryExcelOptions {
    bizName: string;
    showCost: boolean;
    rowsToExport?: InventoryMovementRow[];
}

function getLogTypeLabel(type: InventoryLogType, qty: number): string {
    if (type === 'IMPORT') return 'Nhập kho';
    if (type === 'SALE') return 'Xuất bán POS';
    return qty >= 0 ? 'Điều chỉnh tăng' : 'Xuất hủy / Kiểm kê';
}

/**
 * Xuất Báo cáo Xuất - Nhập - Tồn kho ra file Excel (.xlsx) gồm 2 sheet:
 * - 01_Tong_Hop_XNT: Tổng hợp Xuất - Nhập - Tồn theo từng sản phẩm / biến thể
 * - 02_Chi_Tiet_Phieu_Kho: Chi tiết từng giao dịch nhập/xuất phát sinh trong kỳ
 */
export function exportInventoryMovementExcel(
    data: InventoryMovementReportData,
    options: ExportInventoryExcelOptions
): void {
    const { bizName, showCost } = options;
    const rows = options.rowsToExport ?? data.rows;
    const wb = XLSX.utils.book_new();

    // ===================== SHEET 1: TỔNG HỢP XUẤT - NHẬP - TỒN =====================
    const sheet1AoA: (string | number)[][] = [
        ['BÁO CÁO XUẤT - NHẬP - TỒN KHO'],
        [`Đơn vị: ${bizName}`],
        [`Kỳ báo cáo: ${data.periodLabel} (${data.fromDate} → ${data.toDate})`],
        [`Ngày xuất: ${new Date().toLocaleString('vi-VN')}`],
        [],
    ];

    const headerRow: string[] = [
        'STT',
        'Mã SKU',
        'Tên sản phẩm',
        'ĐVT',
        'Trạng thái',
        'Tồn đầu kỳ',
        'Nhập kho',
        'Nhập kiểm kê',
        'Tổng nhập',
        'Xuất bán POS',
        'Xuất khác/Kiểm kê',
        'Tổng xuất',
        'Tồn cuối kỳ',
    ];

    if (showCost) {
        headerRow.push(
            'Đơn giá vốn',
            'GT Tồn đầu (Vốn)',
            'GT Nhập (Vốn)',
            'GT Xuất (Vốn)',
            'GT Tồn cuối (Vốn)'
        );
    }
    headerRow.push('Đơn giá bán', 'GT Tồn cuối (Giá bán)');
    sheet1AoA.push(headerRow);

    let sumOpeningQty = 0;
    let sumImportPurchase = 0;
    let sumImportAudit = 0;
    let sumTotalIn = 0;
    let sumExportSale = 0;
    let sumExportAdjust = 0;
    let sumTotalOut = 0;
    let sumClosingQty = 0;
    let sumOpeningCostVal = 0;
    let sumInCostVal = 0;
    let sumOutCostVal = 0;
    let sumClosingCostVal = 0;
    let sumClosingRetailVal = 0;

    rows.forEach((r, idx) => {
        sumOpeningQty += r.openingQty;
        sumImportPurchase += r.importPurchaseQty;
        sumImportAudit += r.importAuditQty;
        sumTotalIn += r.totalInQty;
        sumExportSale += r.exportSaleQty;
        sumExportAdjust += r.exportAdjustQty;
        sumTotalOut += r.totalOutQty;
        sumClosingQty += r.closingQty;
        sumOpeningCostVal += r.openingCostValue;
        sumInCostVal += r.totalInCostValue;
        sumOutCostVal += r.totalOutCostValue;
        sumClosingCostVal += r.closingCostValue;
        sumClosingRetailVal += r.closingRetailValue;

        const rowCells: (string | number)[] = [
            idx + 1,
            r.sku || '',
            r.name,
            r.unit,
            r.isActive ? 'Đang bán' : 'Ngừng bán',
            r.openingQty,
            r.importPurchaseQty,
            r.importAuditQty,
            r.totalInQty,
            r.exportSaleQty,
            r.exportAdjustQty,
            r.totalOutQty,
            r.closingQty,
        ];

        if (showCost) {
            rowCells.push(
                r.unitCost,
                r.openingCostValue,
                r.totalInCostValue,
                r.totalOutCostValue,
                r.closingCostValue
            );
        }
        rowCells.push(r.unitPrice, r.closingRetailValue);
        sheet1AoA.push(rowCells);
    });

    const totalRow: (string | number)[] = [
        '',
        '',
        'TỔNG CỘNG',
        '',
        `${rows.length} mặt hàng`,
        sumOpeningQty,
        sumImportPurchase,
        sumImportAudit,
        sumTotalIn,
        sumExportSale,
        sumExportAdjust,
        sumTotalOut,
        sumClosingQty,
    ];

    if (showCost) {
        totalRow.push(
            '',
            sumOpeningCostVal,
            sumInCostVal,
            sumOutCostVal,
            sumClosingCostVal
        );
    }
    totalRow.push('', sumClosingRetailVal);
    sheet1AoA.push(totalRow);

    const ws1 = XLSX.utils.aoa_to_sheet(sheet1AoA);
    ws1['!cols'] = [
        { wch: 6 },  // STT
        { wch: 14 }, // SKU
        { wch: 36 }, // Tên SP
        { wch: 10 }, // ĐVT
        { wch: 12 }, // Trạng thái
        { wch: 12 }, // Tồn đầu
        { wch: 12 }, // Nhập kho
        { wch: 13 }, // Nhập KK
        { wch: 12 }, // Tổng nhập
        { wch: 13 }, // Xuất POS
        { wch: 17 }, // Xuất khác
        { wch: 12 }, // Tổng xuất
        { wch: 12 }, // Tồn cuối
        ...(showCost
            ? [
                { wch: 14 },
                { wch: 17 },
                { wch: 16 },
                { wch: 16 },
                { wch: 17 },
            ]
            : []),
        { wch: 14 }, // Đơn giá bán
        { wch: 20 }, // GT Tồn cuối (Giá bán)
    ];
    XLSX.utils.book_append_sheet(wb, ws1, '01_Tong_Hop_XNT');

    // ===================== SHEET 2: CHI TIẾT PHIẾU KHO =====================
    const sheet2AoA: (string | number)[][] = [
        ['SỔ CHI TIẾT NHẬP - XUẤT KHO TRONG KỲ'],
        [`Đơn vị: ${bizName}`],
        [`Kỳ báo cáo: ${data.periodLabel} (${data.fromDate} → ${data.toDate})`],
        [],
        [
            'STT',
            'Thời gian',
            'Mã SKU',
            'Tên sản phẩm',
            'ĐVT',
            'Loại giao dịch',
            'Nhập (+)',
            'Xuất (-)',
            'Biến động (+/-)',
            'Người thực hiện',
            'Ghi chú',
        ],
    ];

    data.inPeriodLogs.forEach((log, idx) => {
        const qtyIn = log.quantity > 0 ? log.quantity : 0;
        const qtyOut = log.quantity < 0 ? Math.abs(log.quantity) : 0;
        sheet2AoA.push([
            idx + 1,
            new Date(log.createdAt).toLocaleString('vi-VN'),
            log.sku || '',
            log.productName,
            log.unit,
            getLogTypeLabel(log.type, log.quantity),
            qtyIn,
            qtyOut,
            log.quantity,
            log.createdByName,
            log.note || '',
        ]);
    });

    const ws2 = XLSX.utils.aoa_to_sheet(sheet2AoA);
    ws2['!cols'] = [
        { wch: 6 },
        { wch: 20 },
        { wch: 14 },
        { wch: 34 },
        { wch: 10 },
        { wch: 22 },
        { wch: 11 },
        { wch: 11 },
        { wch: 15 },
        { wch: 22 },
        { wch: 38 },
    ];
    XLSX.utils.book_append_sheet(wb, ws2, '02_Chi_Tiet_Phieu_Kho');

    XLSX.writeFile(wb, `Bao_Cao_Xuat_Nhap_Ton_${data.fromDate}_${data.toDate}.xlsx`);
}
