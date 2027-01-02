'use client';

import { createAccountAction } from '@/lib/admin/actions';
import { toast } from '@/lib/ui/toast';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';

export default function CreateAccountForm() {
    const router = useRouter();
    const [pending, setPending] = useState(false);

    async function onSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setPending(true);
        const result = await createAccountAction(new FormData(event.currentTarget));
        setPending(false);
        if (!result.ok) {
            toast.error(result.error);
            return;
        }
        toast.success(result.message || 'Account created.');
        router.push(result.id ? `/admin/accounts/${result.id}` : '/admin/accounts');
    }

    return (
        <div className="space-y-[10px]">
            <Link href="/admin/accounts" className="text-sm font-semibold text-primary">
                ← Back to Accounts
            </Link>
            <h1 className="text-2xl font-bold">Create account</h1>
            <form onSubmit={onSubmit} className="panel grid max-w-3xl gap-[10px]">
                <label className="text-sm">
                    Company name
                    <input name="name" required className="form-input mt-1" />
                </label>
                <label className="text-sm">
                    Workspace URL
                    <input name="slug" required className="form-input mt-1" />
                </label>
                <label className="text-sm">
                    Owner name
                    <input name="ownerName" className="form-input mt-1" />
                </label>
                <label className="text-sm">
                    Owner email
                    <input name="ownerEmail" type="email" required className="form-input mt-1" />
                </label>
                <label className="text-sm">
                    Operating mode
                    <select name="mode" className="form-select mt-1">
                        <option value="leased_on">Leased-on carrier</option>
                        <option value="own_authority">Own authority</option>
                    </select>
                </label>
                <label className="text-sm">
                    Plan
                    <select name="plan" className="form-select mt-1">
                        <option value="solo">Solo · $9.99</option>
                        <option value="fleet">Fleet · $39.99</option>
                        <option value="enterprise">Enterprise · $99</option>
                    </select>
                </label>
                <label className="text-sm">
                    Trial days
                    <input name="trialDays" type="number" defaultValue={14} className="form-input mt-1" />
                </label>
                <label className="text-sm">
                    Stripe test billing
                    <select name="startStripe" className="form-select mt-1" defaultValue="trial">
                        <option value="">Do not start Stripe billing</option>
                        <option value="trial">Start a trial</option>
                        <option value="paid">Start a paid subscription</option>
                    </select>
                </label>
                <button type="submit" className="btn btn-primary" disabled={pending}>
                    Create account & send invite
                </button>
            </form>
        </div>
    );
}
