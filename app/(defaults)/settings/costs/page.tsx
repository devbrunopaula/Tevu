import { CostProfilePanel } from '@/components/settings/cost-profile/cost-profile-panel';
import { SettingsBreadcrumb } from '@/components/settings/settings-breadcrumb';
import { requireAccess } from '@/lib/auth/session';
import { Metadata } from 'next';

export const metadata: Metadata = {
    title: 'Cost Profile',
};

const CostProfilePage = async () => {
    const access = await requireAccess('/settings/costs');
    const tenantId = access.tenant?.id;
    if (!tenantId) {
        return (
            <div className="panel">
                <p className="text-white-dark">Choose a workspace to edit cost settings.</p>
            </div>
        );
    }

    return (
        <div className="flex min-w-0 flex-col">
            <SettingsBreadcrumb current="costs" />
            <CostProfilePanel tenantId={tenantId} />
        </div>
    );
};

export default CostProfilePage;