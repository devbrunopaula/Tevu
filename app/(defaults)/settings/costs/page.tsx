import { CostProfilePanel } from '@/components/settings/cost-profile/cost-profile-panel';
import { requireAccess } from '@/lib/auth/session';
import { Metadata } from 'next';

export const metadata: Metadata = {
    title: 'Cost Per Mile',
};

const CostProfilePage = async () => {
    const access = await requireAccess('/settings/costs');
    const tenantId = access.tenant?.id;
    if (!tenantId) {
        return (
            <div className="flex min-w-0 flex-col pb-28 xl:pb-32">
                <div className="panel">
                    <p className="text-white-dark">Choose a workspace to edit cost settings.</p>
                </div>
            </div>
        );
    }

    return (
        <div className="flex min-w-0 flex-col pb-28 xl:pb-32">
            <CostProfilePanel tenantId={tenantId} />
        </div>
    );
};

export default CostProfilePage;
