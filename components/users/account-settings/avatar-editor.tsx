'use client';

import AccountAvatar from '@/components/account/account-avatar';
import AvatarUploadHalo from '@/components/users/account-settings/avatar-upload-halo';
import IconPencil from '@/components/icon/icon-pencil';
import { useTranslation } from '@/components/i18n/use-translation';
import { translateKnown } from '@/lib/i18n/known-copy';
import { contentTypeFromFileName } from '@/lib/account/settings';
import { AVATAR_UPLOAD_COMPLETE_HOLD_MS, AVATAR_UPLOAD_HALO_FADE_MS, dismissAvatarUploadProgressToast, showAvatarUploadProgressToast, showAvatarUploadSuccessToast } from '@/lib/account/avatar-upload-toast';
import { toast } from '@/lib/ui/toast';
import { easedInflightProgress } from '@/lib/account/avatar-upload-progress';
import { removeAccountAvatar, uploadAccountAvatar } from '@/lib/account/client-settings';
import { useEffect, useRef, useState } from 'react';

const ACCEPT = 'image/jpeg,image/png,image/webp';

function waitMs(ms: number): Promise<void> {
    return new Promise((resolve) => {
        window.setTimeout(resolve, ms);
    });
}

export default function AvatarEditor({
    name,
    avatarUrl,
    avatarPath,
    userId: _userId = null,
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
    const progressFrameRef = useRef<number | null>(null);
    const uploadStartedAtRef = useRef<number | null>(null);
    const [preview, setPreview] = useState(avatarUrl);
    const [path, setPath] = useState(avatarPath);
    const [busy, setBusy] = useState<'upload' | 'remove' | null>(null);
    const [error, setError] = useState('');
    const [uploadProgress, setUploadProgress] = useState(0);
    const [haloVisible, setHaloVisible] = useState(false);
    const [haloFading, setHaloFading] = useState(false);

    useEffect(() => {
        setPreview(avatarUrl);
    }, [avatarUrl]);

    useEffect(() => {
        return () => {
            if (progressFrameRef.current !== null) {
                cancelAnimationFrame(progressFrameRef.current);
            }
            dismissAvatarUploadProgressToast();
        };
    }, []);

    const stopInflightProgress = () => {
        if (progressFrameRef.current !== null) {
            cancelAnimationFrame(progressFrameRef.current);
            progressFrameRef.current = null;
        }
        uploadStartedAtRef.current = null;
    };

    const startInflightProgress = () => {
        stopInflightProgress();
        uploadStartedAtRef.current = performance.now();
        const tick = (now: number) => {
            const started = uploadStartedAtRef.current;
            if (started === null) {
                return;
            }
            setUploadProgress(easedInflightProgress(now - started));
            progressFrameRef.current = requestAnimationFrame(tick);
        };
        progressFrameRef.current = requestAnimationFrame(tick);
    };

    const resetUploadRing = () => {
        stopInflightProgress();
        setUploadProgress(0);
        setHaloVisible(false);
        setHaloFading(false);
    };

    const finishSuccessfulUpload = async () => {
        stopInflightProgress();
        setUploadProgress(100);
        setHaloVisible(true);
        setHaloFading(false);
        await waitMs(AVATAR_UPLOAD_COMPLETE_HOLD_MS);
        setHaloFading(true);
        await waitMs(AVATAR_UPLOAD_HALO_FADE_MS);
        dismissAvatarUploadProgressToast();
        showAvatarUploadSuccessToast();
        toast.success('Avatar updated');
        resetUploadRing();
        setBusy(null);
    };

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
        setHaloVisible(true);
        setHaloFading(false);
        setUploadProgress(0);
        showAvatarUploadProgressToast();
        startInflightProgress();

        const result = await uploadAccountAvatar(new File([file], file.name, { type: contentType }), path);
        if (!result.ok) {
            dismissAvatarUploadProgressToast();
            resetUploadRing();
            setBusy(null);
            setError(result.error);
            toast.error(result.error);
            return;
        }
        setPreview(result.avatarUrl);
        setPath(result.path);
        onUploaded({ path: result.path, avatarUrl: result.avatarUrl });
        await finishSuccessfulUpload();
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
            toast.error(result.error);
            return;
        }
        toast.success('Avatar removed');
        setPreview(null);
        setPath(null);
        onUploaded({ path: null, avatarUrl: null });
    };

    const uploading = busy === 'upload';

    return (
        <div className="mx-auto w-fit text-center">
            <div className="relative mx-auto h-20 w-20 md:h-32 md:w-32">
                <button type="button" className="h-full w-full overflow-hidden rounded-full disabled:opacity-70" onClick={openPicker} disabled={busy !== null} aria-label={t('upload_profile_photo')}>
                    <AccountAvatar name={name} src={preview} className="h-full w-full rounded-full text-xl" />
                </button>
                {haloVisible ? <AvatarUploadHalo progress={uploadProgress} fading={haloFading} /> : null}
                <button
                    type="button"
                    className={`absolute bottom-0 right-0 grid h-8 w-8 place-content-center rounded-full bg-primary text-white shadow ltr:translate-x-0.5 rtl:-translate-x-0.5 disabled:opacity-70 ${uploading ? 'opacity-50' : ''}`}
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