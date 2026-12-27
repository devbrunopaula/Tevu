'use client';

import { useTranslation } from '@/components/i18n/use-translation';
import { enablePushNotifications, isStandaloneDisplay, PUSH_PROMPT_DISMISS_KEY, readPushConfigured } from '@/lib/push/browser';
import { useEffect, useState } from 'react';

function dismissed(): boolean {
    try {
        return window.localStorage.getItem(PUSH_PROMPT_DISMISS_KEY) === '1';
    } catch {
        return false;
    }
}

function dismiss() {
    try {
        window.localStorage.setItem(PUSH_PROMPT_DISMISS_KEY, '1');
    } catch {
        // A private window can reject storage. Hiding the prompt for this visit is enough.
    }
}

export function StandalonePushPrompt() {
    const { t } = useTranslation();
    const [visible, setVisible] = useState(false);
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        let cancelled = false;
        const check = async () => {
            try {
                if (!isStandaloneDisplay() || dismissed()) {
                    return;
                }
                if (typeof Notification === 'undefined' || Notification.permission !== 'default') {
                    return;
                }
                if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
                    return;
                }
                const configured = await readPushConfigured();
                if (!cancelled && configured) {
                    setVisible(true);
                }
            } catch {
                // The prompt is optional. Account settings still has the same control.
            }
        };
        void check();
        return () => {
            cancelled = true;
        };
    }, []);

    if (!visible) {
        return null;
    }

    return (
        <div className="safe-area-fixed-bottom fixed inset-x-0 bottom-4 z-40 mx-auto w-[min(24rem,calc(100%-2rem))] rounded-md border border-[#ebedf2] bg-white p-4 shadow-lg dark:border-[#1b2e4b] dark:bg-black">
            <p className="font-semibold text-black dark:text-white-light">{t('push_prompt_title')}</p>
            <p className="mt-1 text-sm text-white-dark">{t('push_prompt_body')}</p>
            <div className="mt-3 flex gap-2">
                <button
                    type="button"
                    className="btn btn-primary"
                    disabled={busy}
                    onClick={() => {
                        setBusy(true);
                        void enablePushNotifications().finally(() => {
                            dismiss();
                            setVisible(false);
                            setBusy(false);
                        });
                    }}
                >
                    {busy ? t('push_working') : t('push_enable')}
                </button>
                <button
                    type="button"
                    className="btn btn-outline-primary"
                    onClick={() => {
                        dismiss();
                        setVisible(false);
                    }}
                >
                    {t('push_prompt_later')}
                </button>
            </div>
        </div>
    );
}
