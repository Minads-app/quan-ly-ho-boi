import * as XLSX from 'xlsx';
import type { RetailProduct } from '../types';
import { getTodayLocalVN } from './helpers';

export interface ExportProductCatalogOptions {
    bizName?: string;
    showCostPrice: boolean;
}

/**
 * Lấy nhãn ngắn gọn của biến thể (ưu tiên SKU, fallback tách phần sau " — ").
 */
function extractVariantLabel(variant: RetailProduct, parentName: string): string {
    const sku = variant.sku?.trim();
    if (sku) return sku;

    const prefix = `${parentName} — `;
    if (variant.name.startsWith(prefix)) {
        const stripped = variant.name.slice(prefix.length).trim();
        if (stripped) return stripped;
    }

    return variant.name;
}

interface DetailRowInput {
    categoryLabel: string;
    parentName: string;
    skuOrVariant: string;
    fullName: string;
    price: number;
    costPrice: number;
    unit: string;
    stock: number;
    statusLabel: string;
}

/**
 * Xuất Danh mục hàng hóa (bao gồm cả biến thể) ra file Excel (.xlsx) gồm 2 sheet:
 * - Danh_Muc_Chi_Tiet: từng sản phẩm đơn và từng biến thể (1 dòng/SKU, không cộng trùng tồn kho)
 * - Tong_Hop_San_Pham: tổng hợp theo sản phẩm gốc kèm số lượng & danh sách biến thể
 */
export function exportProductCatalogExcel(
    products: RetailProduct[],
    options: ExportProductCatalogOptions
): void {
    const { showCostPrice } = options;
    const cleanBizName = (options.bizName || '').replace(/^"|"$/g, '').trim() || 'Hệ Thống Vé Bơi';
    const exportTimestamp = new Date().toLocaleString('vi-VN');

    const parentProducts = products
        .filter((p) => !p.parent_id)
        .sort((a, b) => a.name.localeCompare(b.name, 'vi', { numeric: true }));

    const parentById = new Map<string, RetailProduct>();
    parentProducts.forEach((p) => parentById.set(p.id, p));

    const variantsByParent = new Map<string, RetailProduct[]>();
    const orphanVariants: RetailProduct[] = [];

    for (const p of products) {
        if (!p.parent_id) continue;
        if (!parentById.has(p.parent_id)) {
            orphanVariants.push(p);
            continue;
        }
        const list = variantsByParent.get(p.parent_id);
        if (list) {
            list.push(p);
        } else {
            variantsByParent.set(p.parent_id, [p]);
        }
    }

    for (const [parentId, list] of variantsByParent.entries()) {
        const parentName = parentById.get(parentId)?.name ?? '';
        list.sort((a, b) =>
            extractVariantLabel(a, parentName).localeCompare(
                extractVariantLabel(b, parentName),
                'vi',
                { numeric: true }
            )
        );
    }

    orphanVariants.sort((a, b) => a.name.localeCompare(b.name, 'vi', { numeric: true }));

    // ===================== CHUẨN BỊ DỮ LIỆU SHEET 1 =====================
    const detailInputs: DetailRowInput[] = [];
    let standaloneCount = 0;
    let variantCount = 0;
    let parentWithVariantsCount = 0;

    for (const parent of parentProducts) {
        const variants = variantsByParent.get(parent.id) ?? [];
        if (variants.length === 0) {
            standaloneCount += 1;
            detailInputs.push({
                categoryLabel: 'Sản phẩm đơn',
                parentName: parent.name,
                skuOrVariant: parent.sku || '',
                fullName: parent.name,
                price: Number(parent.price) || 0,
                costPrice: Number(parent.cost_price) || 0,
                unit: parent.unit || 'cái',
                stock: Number(parent.stock_quantity) || 0,
                statusLabel: parent.is_active ? 'Đang bán' : 'Đã ẩn',
            });
        } else {
            parentWithVariantsCount += 1;
            for (const v of variants) {
                variantCount += 1;
                detailInputs.push({
                    categoryLabel: 'Biến thể',
                    parentName: parent.name,
                    skuOrVariant: extractVariantLabel(v, parent.name),
                    fullName: v.name,
                    price: Number(v.price) || 0,
                    costPrice: Number(v.cost_price) || 0,
                    unit: v.unit || parent.unit || 'cái',
                    stock: Number(v.stock_quantity) || 0,
                    statusLabel: v.is_active
                        ? parent.is_active
                            ? 'Đang bán'
                            : 'Đã ẩn (SP gốc ẩn)'
                        : 'Đã ẩn',
                });
            }
        }
    }

    for (const v of orphanVariants) {
        variantCount += 1;
        detailInputs.push({
            categoryLabel: 'Biến thể',
            parentName: '',
            skuOrVariant: v.sku?.trim() || v.name,
            fullName: v.name,
            price: Number(v.price) || 0,
            costPrice: Number(v.cost_price) || 0,
            unit: v.unit || 'cái',
            stock: Number(v.stock_quantity) || 0,
            statusLabel: v.is_active ? 'Đang bán' : 'Đã ẩn',
        });
    }

    const sheet1AoA: (string | number)[][] = [
        ['DANH MỤC HÀNG HÓA (BAO GỒM BIẾN THỂ)'],
        [`Đơn vị: ${cleanBizName}`],
        [`Ngày xuất: ${exportTimestamp}`],
        [
            `Tổng số dòng: ${detailInputs.length} (${standaloneCount} sản phẩm đơn, ${variantCount} biến thể từ ${parentWithVariantsCount} sản phẩm gốc)`,
        ],
        [],
    ];

    const sheet1Headers: string[] = [
        'STT',
        'Phân loại',
        'Tên sản phẩm gốc',
        'Mã biến thể / SKU',
        'Tên hàng hóa đầy đủ',
        'Giá bán (VND)',
    ];
    if (showCostPrice) {
        sheet1Headers.push('Giá vốn (VND)');
    }
    sheet1Headers.push('Đơn vị', 'Tồn kho');
    if (showCostPrice) {
        sheet1Headers.push('GT Tồn kho (Vốn)');
    }
    sheet1Headers.push('GT Tồn kho (Giá bán)', 'Trạng thái');
    sheet1AoA.push(sheet1Headers);

    let sumDetailStock = 0;
    let sumDetailCostVal = 0;
    let sumDetailRetailVal = 0;

    detailInputs.forEach((item, idx) => {
        const costValue = item.stock * item.costPrice;
        const retailValue = item.stock * item.price;

        sumDetailStock += item.stock;
        sumDetailCostVal += costValue;
        sumDetailRetailVal += retailValue;

        const row: (string | number)[] = [
            idx + 1,
            item.categoryLabel,
            item.parentName,
            item.skuOrVariant,
            item.fullName,
            item.price,
        ];
        if (showCostPrice) {
            row.push(item.costPrice);
        }
        row.push(item.unit, item.stock);
        if (showCostPrice) {
            row.push(costValue);
        }
        row.push(retailValue, item.statusLabel);
        sheet1AoA.push(row);
    });

    const sheet1TotalRow: (string | number)[] = [
        '',
        '',
        'TỔNG CỘNG',
        '',
        `${detailInputs.length} mặt hàng`,
        '',
    ];
    if (showCostPrice) {
        sheet1TotalRow.push('');
    }
    sheet1TotalRow.push('', sumDetailStock);
    if (showCostPrice) {
        sheet1TotalRow.push(sumDetailCostVal);
    }
    sheet1TotalRow.push(sumDetailRetailVal, '');
    sheet1AoA.push(sheet1TotalRow);

    const wb = XLSX.utils.book_new();
    const ws1 = XLSX.utils.aoa_to_sheet(sheet1AoA);
    ws1['!cols'] = [
        { wch: 6 },  // STT
        { wch: 15 }, // Phân loại
        { wch: 30 }, // Tên sản phẩm gốc
        { wch: 20 }, // Mã biến thể / SKU
        { wch: 38 }, // Tên hàng hóa đầy đủ
        { wch: 15 }, // Giá bán (VND)
        ...(showCostPrice ? [{ wch: 15 }] : []), // Giá vốn (VND)
        { wch: 10 }, // Đơn vị
        { wch: 12 }, // Tồn kho
        ...(showCostPrice ? [{ wch: 18 }] : []), // GT Tồn kho (Vốn)
        { wch: 20 }, // GT Tồn kho (Giá bán)
        { wch: 20 }, // Trạng thái
    ];
    XLSX.utils.book_append_sheet(wb, ws1, 'Danh_Muc_Chi_Tiet');

    // ===================== SHEET 2: TỔNG HỢP SẢN PHẨM =====================
    const sheet2AoA: (string | number)[][] = [
        ['TỔNG HỢP DANH MỤC SẢN PHẨM'],
        [`Đơn vị: ${cleanBizName}`],
        [`Ngày xuất: ${exportTimestamp}`],
        [],
    ];

    const sheet2Headers: string[] = ['STT', 'Tên sản phẩm', 'Giá bán gốc (VND)'];
    if (showCostPrice) {
        sheet2Headers.push('Giá vốn gốc (VND)');
    }
    sheet2Headers.push('Đơn vị', 'Số biến thể', 'Danh sách biến thể', 'Tổng tồn kho', 'Trạng thái');
    sheet2AoA.push(sheet2Headers);

    let sumVariantCount = 0;
    let sumSummaryStock = 0;

    parentProducts.forEach((parent, idx) => {
        const variants = variantsByParent.get(parent.id) ?? [];
        const variantSummary = variants
            .map((v) => `${extractVariantLabel(v, parent.name)} (tồn ${Number(v.stock_quantity) || 0})`)
            .join(', ');
        const totalStock =
            variants.length > 0
                ? variants.reduce((sum, v) => sum + (Number(v.stock_quantity) || 0), 0)
                : Number(parent.stock_quantity) || 0;

        sumVariantCount += variants.length;
        sumSummaryStock += totalStock;

        const row: (string | number)[] = [
            idx + 1,
            parent.name,
            Number(parent.price) || 0,
        ];
        if (showCostPrice) {
            row.push(Number(parent.cost_price) || 0);
        }
        row.push(
            parent.unit || 'cái',
            variants.length,
            variantSummary,
            totalStock,
            parent.is_active ? 'Đang bán' : 'Đã ẩn'
        );
        sheet2AoA.push(row);
    });

    const sheet2TotalRow: (string | number)[] = [
        '',
        'TỔNG CỘNG',
        '',
    ];
    if (showCostPrice) {
        sheet2TotalRow.push('');
    }
    sheet2TotalRow.push(
        '',
        sumVariantCount,
        `${parentProducts.length} sản phẩm gốc`,
        sumSummaryStock,
        ''
    );
    sheet2AoA.push(sheet2TotalRow);

    const ws2 = XLSX.utils.aoa_to_sheet(sheet2AoA);
    ws2['!cols'] = [
        { wch: 6 },  // STT
        { wch: 32 }, // Tên sản phẩm
        { wch: 17 }, // Giá bán gốc (VND)
        ...(showCostPrice ? [{ wch: 17 }] : []), // Giá vốn gốc (VND)
        { wch: 10 }, // Đơn vị
        { wch: 12 }, // Số biến thể
        { wch: 48 }, // Danh sách biến thể
        { wch: 14 }, // Tổng tồn kho
        { wch: 14 }, // Trạng thái
    ];
    XLSX.utils.book_append_sheet(wb, ws2, 'Tong_Hop_San_Pham');

    XLSX.writeFile(wb, `Danh_Muc_Hang_Hoa_${getTodayLocalVN()}.xlsx`);
}
