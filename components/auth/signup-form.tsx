'use client';

import { AuthAlert, AuthField, AuthPasswordField, AuthSubmit, formatAuthError } from '@/components/auth/auth-field';
import LegalDocumentModal, { type LegalDocument } from '@/components/auth/legal-document-modal';
import { useTranslation } from '@/components/i18n/use-translation';
import { isValidEmailFormat } from '@/lib/auth/email-format';
import { emailConfirmationCallbackUrl } from '@/lib/auth/confirm-email-auto-redirect';
import { SIGNUP_EMAIL_SESSION_KEY } from '@/lib/auth/verified-email';
import { formatUsPhoneInput, isCompleteUsPhone, usPhoneDigitsForStorage } from '@/lib/auth/us-phone';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';

const networkMessage = formatAuthError('Failed to fetch');

const SignupForm = () => {
    const router = useRouter();
    const { t } = useTranslation();
    const [firstName, setFirstName] = useState('');
    const [lastName, setLastName] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [phone, setPhone] = useState('');
    const [termsAccepted, setTermsAccepted] = useState(false);
    const [legalDocument, setLegalDocument] = useState<LegalDocument | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [emailError, setEmailError] = useState<string | null>(null);
    const [phoneError, setPhoneError] = useState<string | null>(null);
    const [termsError, setTermsError] = useState<string | null>(null);
    const [pending, setPending] = useState(false);
    const supabase = createBrowserSupabaseClient();

    const localize = (message: string) => {
        const formatted = formatAuthError(message);
        return formatted === networkMessage ? t('network_error') : formatted;
    };

    const validateEmail = (value: string) => {
        if (!value.trim()) {
            return t('enter_your_email');
        }
        if (!isValidEmailFormat(value)) {
            return t('signup_email_invalid');
        }
        return null;
    };

    const validatePhone = (value: string) => {
        if (!value.trim()) {
            return t('signup_phone_required');
        }
        if (!isCompleteUsPhone(value)) {
            return t('signup_phone_invalid');
        }
        return null;
    };

    const submitForm = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (!supabase) {
            setError(t('supabase_not_configured'));
            return;
        }

        const trimmedFirst = firstName.trim();
        const trimmedLast = lastName.trim();
        const trimmedEmail = email.trim();
        const nextEmailError = validateEmail(trimmedEmail);
        const nextPhoneError = validatePhone(phone);

        setEmailError(nextEmailError);
        setPhoneError(nextPhoneError);
        setTermsError(termsAccepted ? null : t('signup_terms_required'));

        if (!trimmedFirst || !trimmedLast) {
            setError(t('signup_name_required'));
            return;
        }
        if (nextEmailError || nextPhoneError) {
            setError(null);
            return;
        }
        if (!password) {
            setError(t('enter_email_and_password'));
            return;
        }
        if (password.length < 8) {
            setError(t('password_min_length'));
            return;
        }
        if (!termsAccepted) {
            setError(null);
            return;
        }

        setPending(true);
        setError(null);
        const origin = window.location.origin;
        const fullName = `${trimmedFirst} ${trimmedLast}`.trim();
        const phoneDigits = usPhoneDigitsForStorage(phone);
        const { data, error: signUpError } = await supabase.auth.signUp({
            email: trimmedEmail,
            password,
            options: {
                data: {
                    first_name: trimmedFirst,
                    last_name: trimmedLast,
                    full_name: fullName,
                    phone: phoneDigits,
                },
                emailRedirectTo: emailConfirmationCallbackUrl(origin),
            },
        });
        setPending(false);

        if (signUpError) {
            setError(localize(signUpError.message));
            return;
        }

        if (data.user?.identities?.length === 0) {
            setError('An account with this email already exists. Please sign in.');
            return;
        }

        if (data.session && data.user?.email_confirmed_at) {
            router.push('/onboarding');
            router.refresh();
            return;
        }

        try {
            sessionStorage.setItem(SIGNUP_EMAIL_SESSION_KEY, trimmedEmail);
        } catch {
            // sessionStorage may be unavailable; query param still carries email.
        }
        router.push(`/auth/signup/confirm-email?email=${encodeURIComponent(trimmedEmail)}`);
    };

    return (
        <>
            <form className="space-y-3 dark:text-white md:space-y-3.5" onSubmit={submitForm} noValidate>
                {!supabase ? <AuthAlert tone="error">{t('supabase_env_missing')}</AuthAlert> : null}
                {error ? <AuthAlert tone="error">{error}</AuthAlert> : null}
                <div className="grid grid-cols-2 gap-3">
                    <AuthField
                        id="first-name"
                        label={t('first_name')}
                        type="text"
                        placeholder={t('enter_first_name')}
                        autoComplete="given-name"
                        icon="user"
                        value={firstName}
                        onChange={setFirstName}
                        disabled={pending}
                    />
                    <AuthField
                        id="last-name"
                        label={t('last_name')}
                        type="text"
                        placeholder={t('enter_last_name')}
                        autoComplete="family-name"
                        icon="user"
                        value={lastName}
                        onChange={setLastName}
                        disabled={pending}
                    />
                </div>
                <AuthField
                    id="email"
                    label={t('email')}
                    type="email"
                    placeholder={t('enter_email')}
                    autoComplete="email"
                    icon="mail"
                    value={email}
                    error={emailError}
                    onBlur={() => setEmailError(email.trim() ? validateEmail(email) : null)}
                    onChange={(value) => {
                        setEmail(value);
                        if (emailError) {
                            setEmailError(null);
                        }
                    }}
                    disabled={pending}
                />
                <AuthPasswordField
                    id="password"
                    label={t('create_password')}
                    placeholder={t('enter_password')}
                    autoComplete="new-password"
                    value={password}
                    onChange={setPassword}
                    disabled={pending}
                />
                <AuthField
                    id="phone"
                    label={t('phone_number')}
                    type="tel"
                    placeholder={t('signup_phone_placeholder')}
                    autoComplete="tel"
                    icon="phone"
                    value={phone}
                    error={phoneError}
                    onBlur={() => setPhoneError(phone.trim() ? validatePhone(phone) : null)}
                    onChange={(value) => {
                        setPhone(formatUsPhoneInput(value));
                        if (phoneError) {
                            setPhoneError(null);
                        }
                    }}
                    disabled={pending}
                />
                <TermsCheckbox
                    accepted={termsAccepted}
                    termsError={termsError}
                    onAcceptedChange={(value) => {
                        setTermsAccepted(value);
                        if (value) {
                            setTermsError(null);
                        }
                    }}
                    onOpenLegal={setLegalDocument}
                    t={t}
                />
                <AuthSubmit label={t('create_account')} pendingLabel={t('creating_account')} pending={pending} />
            </form>
            <LegalDocumentModal document={legalDocument} onClose={() => setLegalDocument(null)} />
        </>
    );
};

function TermsCheckbox({
    accepted,
    termsError,
    onAcceptedChange,
    onOpenLegal,
    t,
}: {
    accepted: boolean;
    termsError: string | null;
    onAcceptedChange: (value: boolean) => void;
    onOpenLegal: (doc: LegalDocument) => void;
    t: (key: string) => string;
}) {
    return (
        <div>
            <label className="flex cursor-pointer items-start gap-3">
                <input type="checkbox" className="form-checkbox mt-0.5" checked={accepted} onChange={(event) => onAcceptedChange(event.target.checked)} />
                <span className="text-sm text-white-dark">
                    {t('signup_terms_prefix')}{' '}
                    <button type="button" className="font-semibold text-primary underline" onClick={() => onOpenLegal('terms')}>
                        {t('terms_of_service')}
                    </button>{' '}
                    {t('signup_terms_and')}{' '}
                    <button type="button" className="font-semibold text-primary underline" onClick={() => onOpenLegal('privacy')}>
                        {t('privacy_policy')}
                    </button>
                </span>
            </label>
            {termsError ? (
                <p role="alert" className="mt-1 text-sm font-semibold text-danger">
                    {termsError}
                </p>
            ) : null}
        </div>
    );
}

export default SignupForm;