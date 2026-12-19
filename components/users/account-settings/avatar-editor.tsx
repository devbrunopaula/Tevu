'use client';

import AccountAvatar from '@/components/account/account-avatar';
import OnlineStatusDot from '@/components/presence/online-dot';
import IconPencil from '@/components/icon/icon-pencil';
import { useTranslation } from '@/components/i18n/use-translation';
import { translateKnown } from '@/lib/i18n/known-copy';
import { contentTypeFromFileName } from '@/lib/account/settings';
import { removeAccountAvatar, uploadAccountAvatar } from '@/lib/account/client-settings';
import { useEffect, useRef, useState } from 'react';

const ACCEPT = 'image/jpeg,image/png,image/webp';

export default function AvatarEditor({
    name,
    avatarUrl,
    avatarPath,
    userId = null,
    onUploaded,
}: {
    name: string;
    avatarUrl: string | null;
    avatarPath: string | null;
    userId?: string | null;
    onUploaded: (next: { path: string | null; avatarUrl: string | null }) => void;
}) {
    const { t } = useTranslation();
    const inputRef = useRef<HTMLInputElement>(null);
    const [preview, setPreview] = useState(avatarUrl);
    const [path, setPath] = useState(avatarPath);
    const [busy, setBusy] = useState<'upload' | 'remove' | null>(null);
    const [error, setError] = useState('');

    useEffect(() => {
        setPreview(avatarUrl);
    }, [avatarUrl]);

    const openPicker = () => {
        if (!busy) {
            inputRef.current?.click();
        }
    };

    const onFile = async (file: File | undefined) => {
        if (!file) {
            return;
        }
        setError('');
        const contentType = file.type || contentTypeFromFileName(file.name) || '';
        if (!contentType) {
            setError('Choose a JPEG, PNG, or WebP image.');
            return;
        }
        setBusy('upload');
        const result = await uploadAccountAvatar(new File([file], file.name, { type: contentType }), path);
        setBusy(null);
        if (!result.ok) {
            setError(result.error);
            return;
        }
        setPreview(result.avatarUrl);
        setPath(result.path);
        onUploaded({ path: result.path, avatarUrl: result.avatarUrl });
    };

    const onRemove = async () => {
        if (busy || !preview) {
            return;
        }
        setError('');
        setBusy('remove');
        const result = await removeAccountAvatar(path);
        setBusy(null);
        if (!result.ok) {
            setError(result.error);
            return;
        }
        setPreview(null);
        setPath(null);
        onUploaded({ path: null, avatarUrl: null });
    };

    return (
        <div className="mx-auto w-fit text-center">
            <div className="relative mx-auto h-20 w-20 md:h-32 md:w-32">
                <button type="button" className="h-full w-full overflow-hidden rounded-full disabled:opacity-70" onClick={openPicker} disabled={busy !== null} aria-label={t('upload_profile_photo')}>
                    <AccountAvatar name={name} src={preview} className="h-full w-full rounded-full text-xl" />
                </button>
                <OnlineStatusDot userId={userId} side="start" size="md" />
                <button
                    type="button"
                    className="absolute bottom-0 right-0 grid h-8 w-8 place-content-center rounded-full bg-primary text-white shadow disabled:opacity-70 ltr:translate-x-0.5 rtl:-translate-x-0.5"
                    onClick={openPicker}
                    disabled={busy !== null}
                    aria-label={t('edit_profile_photo')}
                >
                    <IconPencil className="h-4 w-4" />
                </button>
            </div>
            <p className="mt-2 text-xs text-white-dark">{t('click_photo_to_upload')}</p>
            {preview ? (
                <button type="button" className="mt-2 text-xs font-semibold text-danger disabled:opacity-70" onClick={() => void onRemove()} disabled={busy !== null}>
                    {t('remove_profile_photo')}
                </button>
            ) : null}
            {busy === 'upload' ? <p className="mt-1 text-xs text-primary">{t('uploading_photo')}</p> : null}
            {busy === 'remove' ? <p className="mt-1 text-xs text-primary">{t('removing_photo')}</p> : null}
            {error ? <p className="mt-1 text-xs text-danger">{translateKnown(t, error)}</p> : null}
            <input
                ref={inputRef}
                type="file"
                accept={ACCEPT}
                className="hidden"
                onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = '';
                    void onFile(file);
                }}
            />
        </div>
    );
}
