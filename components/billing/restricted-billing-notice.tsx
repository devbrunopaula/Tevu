import IconLock from '@/components/icon/icon-lock';

export function RestrictedBillingNotice() {
    return (
        <div className="rounded-[10px] border border-[#e0e6ed] bg-[#f8f9fc] p-4 dark:border-[#191e3a] dark:bg-[#0e1726]">
            <div className="flex items-start gap-2.5">
                <IconLock className="mt-0.5 h-5 w-5 shrink-0 text-[#515365]" />
                <div>
                    <p className="text-sm font-bold text-[#0e1726] dark:text-white-light">Billing is managed by your Account Owner</p>
                    <p className="mt-1 text-[13px] text-[#515365] dark:text-white-dark">
                        Only the Account Owner and users with billing permission can view or change subscription and payment details. Contact your Account Owner if you need access.
                    </p>
                </div>
            </div>
        </div>
    );
}
