import SystemControls from '@/components/layout/SystemControls';
import { PageHeader } from '@/components/ui/design-system';

export default function AdminTogglesPage() {
  return <div className="admin-page">
    <PageHeader title="System toggles" />
    <div className="max-w-3xl"><SystemControls /></div>
  </div>;
}
