import { requireAccess } from '@/lib/auth/session';
import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

export default async function MaintenancePage() {
    await requireAccess('/maintenance');
    redirect('/equipment');
}
