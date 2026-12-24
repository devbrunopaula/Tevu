'use client';

import { useTranslation } from '@/components/i18n/use-translation';
import { PasswordInput } from '@/components/users/account-settings/password-input';
import { SecurityCardHeader, securityCardClassName } from '@/components/users/account-settings/security-card-header';
import { passwordMeetsRules, passwordRuleState, type PasswordRuleId } from '@/lib/auth/password-rules';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { formatAuthError } from '@/components/auth/auth-field';
import IconCircleCheck from '@/components/icon/icon-circle-check';
import { toast } from '@/lib/ui/toast';
import { FormEvent, useState } from 'react';

const RULE_KEYS: Record<PasswordRuleId, string> = {
    minLength: 'security_password_rule_length',
    caseAndNumber: 'security_password_rule_case_number',
    special: 'security_password_rule_special',
};

const networkMessage = formatAuthError('Failed to fetch');

export function ChangePasswordCard({ email }: { email: string }) {
    const { t } = useTranslation();
    const [currentPassword, setCurrentPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [pending, setPending] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [success, setSuccess] = useState(false);

    const rules = passwordRuleState(newPassword);

    const localize = (message: string) => {
        const formatted = formatAuthError(message);
        return formatted === networkMessage ? t('network_error') : formatted;
    };

    const submit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setError(null);
        setSuccess(false);

        const supabase = createBrowserSupabaseClient();
        if (!supabase) {
            setError(t('supabase_not_configured'));
            return;
        }
        if (!currentPassword || !newPassword || !confirmPassword) {
            setError(t('security_password_fill_all'));
            return;
        }
        if (newPassword !== confirmPassword) {
            setError(t('security_password_mismatch'));
            return;
        }
        if (!passwordMeetsRules(newPassword)) {
            setError(t('security_password_rules_unmet'));
            return;
        }

        setPending(true);
        const { error: verifyError } = await supabase.auth.signInWithPassword({
            email: email.trim(),
            password: currentPassword,
        });
        if (verifyError) {
            setPending(false);
            setError(t('security_password_current_invalid'));
            return;
        }

        const { error: updateError } = await supabase.auth.updateUser({ password: newPassword });
        setPending(false);
        if (updateError) {
            setError(localize(updateError.message));
            return;
        }

        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
        setSuccess(true);
        toast.success('Password updated');
    };

    return (
        <form className={`${securityCardClassName()} flex flex-col`} onSubmit={(event) => void submit(event)} noValidate>
            <SecurityCardHeader eyebrowKey="security_change_password_eyebrow" titleKey="security_change_password_title" descriptionKey="security_change_password_description" />
            <div className="space-y-5">
                <PasswordInput
                    id="current-password"
                    label={t('security_current_password')}
                    placeholder={t('security_current_password_placeholder')}
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={setCurrentPassword}
                    disabled={pending}
                />
                <PasswordInput
                    id="new-password"
                    label={t('new_password')}
                    placeholder={t('security_new_password_placeholder')}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={setNewPassword}
                    disabled={pending}
                />
                <PasswordInput
                    id="confirm-password"
                    label={t('security_confirm_password')}
                    placeholder={t('security_confirm_password_placeholder')}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={setConfirmPassword}
                    disabled={pending}
                />
            </div>
            <div className="mt-5 rounded-md border border-[#e0e6ed] bg-[#f9fafb] p-4 dark:border-[#1b2e4b] dark:bg-[#0e1726]">
                <p className="mb-3 text-sm font-bold text-black dark:text-white-light">{t('security_password_rules_heading')}</p>
                <ul className="space-y-2">
                    {(Object.keys(RULE_KEYS) as PasswordRuleId[]).map((ruleId) => {
                        const met = rules[ruleId];
                        return (
                            <li key={ruleId} className="flex items-center gap-2 text-sm">
                                <IconCircleCheck className={`h-[18px] w-[18px] shrink-0 ${met ? 'text-success' : 'text-[#888ea8] opacity-50'}`} />
                                <span className={met ? 'text-black dark:text-white-light' : 'text-[#888ea8]'}>{t(RULE_KEYS[ruleId])}</span>
                            </li>
                        );
                    })}
                </ul>
            </div>
            {error ? (
                <p role="alert" className="mt-4 text-sm text-danger">
                    {error}
                </p>
            ) : null}
            {success ? (
                <p role="status" className="mt-4 text-sm text-success">
                    {t('password_updated')}
                </p>
            ) : null}
            <div className="mt-6 flex justify-end">
                <button type="submit" className="btn btn-primary w-full sm:w-auto" disabled={pending} aria-busy={pending}>
                    {pending ? t('updating_password') : t('update_password')}
                </button>
            </div>
        </form>
    );
}