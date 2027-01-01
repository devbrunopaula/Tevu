'use client';

import { useTranslation } from '@/components/i18n/use-translation';
import { currentPushSubscription, disablePushNotifications, enablePushNotificationsFromUserGesture, readPushConfigured } from '@/lib/push/browser';
import { useEffect, useState } from 'react';

type PushStatus = 'checking' | 'unsupported' | 'unconfigured' | 'denied' | 'off' | 'on';

export function PushNotificationControl() {
    const { t } = useTranslation();
    const [status, setStatus] = useState<PushStatus>('checking');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        let cancelled = false;
        const load = async () => {
            try {
                if (typeof window === 'undefined' || !('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
                    if (!cancelled) {
                        setStatus('unsupported');
                    }
                    return;
                }
                const configured = await readPushConfigured();
                if (cancelled) {
                    return;
                }
                if (!configured) {
                    setStatus('unconfigured');
                    return;
                }
                if (Notification.permission === 'denied') {
                    setStatus('denied');
                    return;
                }
                const subscription = Notification.permission === 'granted' ? await currentPushSubscription() : null;
                if (!cancelled) {
                    setStatus(subscription ? 'on' : 'off');
                }
            } catch {
                if (!cancelled) {
                    setStatus('off');
                }
            }
        };
        void load();
        return () => {
            cancelled = true;
        };
    }, []);

    const enable = () => {
        setBusy(true);
        setError('');
        enablePushNotificationsFromUserGesture((result) => {
            setBusy(false);
            if (result.ok) {
                setStatus('on');
                return;
            }
            if (result.reason === 'denied') {
                setStatus('denied');
                return;
            }
            if (result.reason === 'unsupported') {
                setStatus('unsupported');
                return;
            }
            if (result.reason === 'unconfigured') {
                setStatus('unconfigured');
                return;
            }
            setError(t('push_error'));
        });
    };

    const disable = async () => {
        setBusy(true);
        setError('');
        const result = await disablePushNotifications();
        setBusy(false);
        if (result.ok) {
            setStatus('off');
            return;
        }
        setError(t('push_error'));
    };

    const description =
        status === 'on'
            ? t('push_enabled')
            : status === 'unconfigured'
              ? t('push_not_configured')
              : status === 'unsupported'
                ? t('push_unavailable')
                : status === 'denied'
                  ? t('push_denied')
                  : t('push_notifications_description');

    return (
        <div className="flex flex-col gap-3 border-b border-[#ebedf2] py-4 dark:border-[#1b2e4b] sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
                <p className="font-semibold text-black dark:text-white-light">{t('push_notifications')}</p>
                <p className="text-white-dark">{description}</p>
                {error ? (
                    <p className="text-sm text-danger" role="status">
                        {error}
                    </p>
                ) : null}
            </div>
            {status === 'on' ? (
                <button type="button" className="btn btn-outline-primary w-full sm:w-auto" disabled={busy} onClick={() => void disable()}>
                    {busy ? t('push_working') : t('push_disable')}
                </button>
            ) : (
                <button
                    type="button"
                    className="btn btn-primary w-full sm:w-auto"
                    disabled={busy || status === 'checking' || status === 'unsupported' || status === 'unconfigured' || status === 'denied'}
                    onClick={enable}
                >
                    {busy ? t('push_working') : t('push_enable')}
                </button>
            )}
        </div>
    );
}
