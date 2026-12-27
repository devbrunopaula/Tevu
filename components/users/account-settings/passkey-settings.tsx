'use client';

import IconFaceId from '@/components/icon/icon-face-id';
import { useTranslation } from '@/components/i18n/use-translation';
import { SecurityCardHeader, securityCardClassName } from '@/components/users/account-settings/security-card-header';
import { listSavedPasskeys, passkeyClientMessage, passkeysSupported, registerPasskey, removePasskey, type PasskeyRecord } from '@/lib/auth/passkey-client';
import { formatPasskeyDate } from '@/lib/auth/passkey-name';
import { useEffect, useState } from 'react';

function DeviceIcon({ name }: { name: string }) {
    const phone = /iPhone|iPad|Android/i.test(name);
    return (
        <span className="mt-0.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary" aria-hidden="true">
            {phone ? (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                    <rect x="7" y="3" width="10" height="18" rx="2" stroke="currentColor" strokeWidth="1.7" />
                    <path d="M11 18h2" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                </svg>
            ) : (
                <IconFaceId className="h-5 w-5" />
            )}
        </span>
    );
}

export function PasskeySettings({ variant = 'section' }: { variant?: 'section' | 'card' }) {
    const { t, locale } = useTranslation();
    const [supported, setSupported] = useState<boolean | null>(null);
    const [passkeys, setPasskeys] = useState<PasskeyRecord[] | null>(null);
    const [busy, setBusy] = useState(false);
    const [removingId, setRemovingId] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;
        setSupported(passkeysSupported());
        const load = async () => {
            try {
                const saved = await listSavedPasskeys();
                if (!cancelled) {
                    setPasskeys(saved);
                }
            } catch (caught) {
                if (!cancelled) {
                    setPasskeys([]);
                    setError(passkeyClientMessage(caught));
                }
            }
        };
        void load();
        return () => {
            cancelled = true;
        };
    }, []);

    const setup = async () => {
        if (busy || supported === false) {
            return;
        }
        setBusy(true);
        setNotice(null);
        setError(null);
        try {
            const saved = await registerPasskey();
            setPasskeys((current) => [saved, ...(current ?? []).filter((item) => item.id !== saved.id)]);
            setNotice('passkey_registered');
        } catch (caught) {
            setError(passkeyClientMessage(caught, 'passkey_register_failed'));
        } finally {
            setBusy(false);
        }
    };

    const remove = async (id: string) => {
        if (removingId) {
            return;
        }
        setRemovingId(id);
        setNotice(null);
        setError(null);
        try {
            await removePasskey(id);
            setPasskeys((current) => (current ?? []).filter((item) => item.id !== id));
            setNotice('passkey_removed');
        } catch (caught) {
            setError(passkeyClientMessage(caught, 'passkey_remove_failed'));
        } finally {
            setRemovingId(null);
        }
    };

    const setupButton = (
        <button
            type="button"
            className={`btn btn-primary inline-flex items-center justify-center gap-2 ${variant === 'section' ? 'mt-4 w-full sm:w-auto' : 'w-full sm:w-auto'}`}
            onClick={() => void setup()}
            disabled={busy || supported === false}
            aria-busy={busy}
        >
            {busy ? (
                <>
                    <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" aria-hidden />
                    <span>{t('passkey_setting_up')}</span>
                </>
            ) : (
                t('passkey_setup')
            )}
        </button>
    );

    const body = (
        <>
            {variant === 'section' ? (
                <>
                    <h6 id="passkey-heading" className="text-xs font-bold uppercase tracking-wide text-white-dark">
                        {t('passkey_section')}
                    </h6>
                    <p className="mt-2 text-white-dark">{t('passkey_helper')}</p>
                </>
            ) : (
                <SecurityCardHeader
                    eyebrowKey="security_passkeys_eyebrow"
                    titleKey="passkey_section"
                    descriptionKey="passkey_helper"
                    action={setupButton}
                />
            )}
            {variant === 'section' && supported === false ? <p className="mt-3 text-sm text-white-dark">{t('passkey_unsupported')}</p> : null}
            {variant === 'section' ? setupButton : null}
            {variant === 'card' && supported === false ? <p className="mb-3 text-sm text-white-dark">{t('passkey_unsupported')}</p> : null}
            {notice ? (
                <p role="status" className="mt-3 text-sm text-success">
                    {t(notice)}
                </p>
            ) : null}
            {error ? (
                <p role="alert" className="mt-3 text-sm text-danger">
                    {t(error)}
                </p>
            ) : null}
            <div className="mt-5">
                <p className="font-semibold text-black dark:text-white-light">{t('passkey_saved_title')}</p>
                {passkeys && passkeys.length === 0 ? <p className="mt-3 text-sm text-white-dark">{t('passkey_empty')}</p> : null}
                {passkeys && passkeys.length > 0 ? (
                    <ul className="mt-2">
                        {passkeys.map((passkey) => (
                            <li key={passkey.id} className="flex flex-col gap-3 border-t border-[#ebedf2] py-4 first:border-t-0 dark:border-[#1b2e4b] sm:flex-row sm:items-center sm:justify-between">
                                <div className="flex items-start gap-3">
                                    <DeviceIcon name={passkey.friendlyName} />
                                    <div>
                                        <p className="font-semibold text-black dark:text-white-light">{passkey.friendlyName}</p>
                                        <p className="text-xs text-white-dark">
                                            {t('passkey_added')} {formatPasskeyDate(passkey.createdAt, locale)}
                                        </p>
                                        <p className="text-xs text-white-dark">
                                            {t('passkey_last_used')} {passkey.lastUsedAt ? formatPasskeyDate(passkey.lastUsedAt, locale) : t('passkey_not_used')}
                                        </p>
                                    </div>
                                </div>
                                <button type="button" className="btn btn-outline-danger w-full sm:w-auto" onClick={() => void remove(passkey.id)} disabled={removingId === passkey.id}>
                                    {removingId === passkey.id ? t('passkey_removing') : t('passkey_remove')}
                                </button>
                            </li>
                        ))}
                    </ul>
                ) : null}
            </div>
        </>
    );

    if (variant === 'card') {
        return (
            <section className={securityCardClassName()} aria-labelledby="passkey-heading">
                {body}
            </section>
        );
    }

    return (
        <section className="mt-2 border-t border-[#ebedf2] pt-5 dark:border-[#1b2e4b]" aria-labelledby="passkey-heading">
            {body}
        </section>
    );
}