import InventoryMovementReport from '../components/InventoryMovementReport';
import { PageHeader } from '../components/ui';

export default function InventoryReportPage() {
    return (
        <div className="page-container">
            <PageHeader
                title="Báo Cáo Xuất - Nhập - Tồn Kho"
                subtitle="Theo dõi tồn đầu kỳ, nhập kho, xuất bán POS, xuất kiểm kê và giá trị tồn cuối kỳ"
            />
            <InventoryMovementReport />
        </div>
    );
}
