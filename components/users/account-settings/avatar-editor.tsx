'use client';

import AccountAvatar from '@/components/account/account-avatar';
import OnlineStatusDot from '@/components/presence/online-dot';
import IconPencil from '@/components/icon/icon-pencil';
import { useTranslation } from '@/components/i18n/use-translation';
import { translateKnown } from '@/lib/i18n/known-copy';
import { contentTypeFromFileName } from '@/lib/account/settings';
import { uploadAccountAvatar } from '@/lib/account/client-settings';
import { useRef, useState } from 'react';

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
    onUploaded: (next: { path: string; avatarUrl: string }) => void;
}) {
    const { t } = useTranslation();
    const inputRef = useRef<HTMLInputElement>(null);
    const [preview, setPreview] = useState(avatarUrl);
    const [path, setPath] = useState(avatarPath);
    const [uploading, setUploading] = useState(false);
    const [error, setError] = useState('');

    const openPicker = () => {
        if (!uploading) {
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
        setUploading(true);
        const result = await uploadAccountAvatar(new File([file], file.name, { type: contentType }), path);
        setUploading(false);
        if (!result.ok) {
            setError(result.error);
            return;
        }
        setPreview(result.avatarUrl);
        setPath(result.path);
        onUploaded({ path: result.path, avatarUrl: result.avatarUrl });
    };

    return (
        <div className="mx-auto w-fit text-center">
            <div className="relative mx-auto h-20 w-20 md:h-32 md:w-32">
                <button type="button" className="h-full w-full overflow-hidden rounded-full disabled:opacity-70" onClick={openPicker} disabled={uploading} aria-label={t('upload_profile_photo')}>
                    <AccountAvatar name={name} src={preview} className="h-full w-full rounded-full text-xl" />
                </button>
                <OnlineStatusDot userId={userId} side="start" size="md" />
                <button
                    type="button"
                    className="absolute bottom-0 right-0 grid h-8 w-8 place-content-center rounded-full bg-primary text-white shadow disabled:opacity-70 ltr:translate-x-0.5 rtl:-translate-x-0.5"
                    onClick={openPicker}
                    disabled={uploading}
                    aria-label={t('edit_profile_photo')}
                >
                    <IconPencil className="h-4 w-4" />
                </button>
            </div>
            <p className="mt-2 text-xs text-white-dark">{t('click_photo_to_upload')}</p>
            {uploading ? <p className="mt-1 text-xs text-primary">{t('uploading_photo')}</p> : null}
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
