import { AdminLayout } from './AdminLayout';
import { ReportsSummary } from './AdminDashboardPage';
import { CommissionReport } from './CommissionReport';

/** `/admin/reports` (FEAT-041): demand by society and payment totals; FEAT-056: what we earn from delivered jobs. */
export function AdminReportsPage() {
  return (
    <AdminLayout title="Reports" subtitle="Demand by society, money collected and outstanding, and your commission">
      <ReportsSummary />
      <CommissionReport />
    </AdminLayout>
  );
}
