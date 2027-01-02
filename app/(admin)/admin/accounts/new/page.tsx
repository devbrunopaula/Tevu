import CreateAccountForm from '@/components/admin/create-account-form';
import { requirePlatformPermission } from '@/lib/admin/session';
import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

export default async function CreateAccountPage() {
    try {
        await requirePlatformPermission('accounts.create');
    } catch {
        redirect('/admin/accounts');
    }
    return <CreateAccountForm />;
}
