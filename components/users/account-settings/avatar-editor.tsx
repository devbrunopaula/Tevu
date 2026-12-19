'use client';

import AccountAvatar from '@/components/account/account-avatar';
import IconPencil from '@/components/icon/icon-pencil';
import { contentTypeFromFileName } from '@/lib/account/settings';
import { uploadAccountAvatar } from '@/lib/account/client-settings';
import { useRef, useState } from 'react';

const ACCEPT = 'image/jpeg,image/png,image/webp';

export default function AvatarEditor({ name, avatarUrl, avatarPath, onUploaded }: { name: string; avatarUrl: string | null; avatarPath: string | null; onUploaded: (next: { path: string; avatarUrl: string }) => void }) {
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
                <button type="button" className="h-full w-full overflow-hidden rounded-full disabled:opacity-70" onClick={openPicker} disabled={uploading} aria-label="Upload profile photo">
                    <AccountAvatar name={name} src={preview} className="h-full w-full rounded-full text-xl" />
                </button>
                <button
                    type="button"
                    className="absolute bottom-0 right-0 grid h-8 w-8 place-content-center rounded-full bg-primary text-white shadow disabled:opacity-70 ltr:translate-x-0.5 rtl:-translate-x-0.5"
                    onClick={openPicker}
                    disabled={uploading}
                    aria-label="Edit profile photo"
                >
                    <IconPencil className="h-4 w-4" />
                </button>
            </div>
            <p className="mt-2 text-xs text-white-dark">Click photo or pencil to upload</p>
            {uploading ? <p className="mt-1 text-xs text-primary">Uploading photo…</p> : null}
            {error ? <p className="mt-1 text-xs text-danger">{error}</p> : null}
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
