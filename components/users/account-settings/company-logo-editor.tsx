'use client';

import IconPencil from '@/components/icon/icon-pencil';
import { companyInitials } from '@/lib/account/company-settings';
import { uploadCompanyLogo } from '@/lib/account/company-logo-client';
import { contentTypeFromFileName } from '@/lib/account/settings';
import { toast } from '@/lib/ui/toast';
import { useEffect, useRef, useState } from 'react';

const ACCEPT = 'image/jpeg,image/png,image/webp';

export function CompanyLogoEditor({
    tenantId,
    companyName,
    logoUrl,
    logoPath,
    onUploaded,
}: {
    tenantId: string;
    companyName: string;
    logoUrl: string | null;
    logoPath: string | null;
    onUploaded: (next: { path: string; logoUrl: string }) => void;
}) {
    const inputRef = useRef<HTMLInputElement>(null);
    const [preview, setPreview] = useState(logoUrl);
    const [path, setPath] = useState(logoPath);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        setPreview(logoUrl);
    }, [logoUrl]);

    useEffect(() => {
        setPath(logoPath);
    }, [logoPath]);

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
            setError('Choose an image to upload.');
            return;
        }
        setBusy(true);
        const result = await uploadCompanyLogo(tenantId, new File([file], file.name, { type: contentType }), path);
        setBusy(false);
        if (!result.ok) {
            setError(result.error);
            toast.error(result.error);
            return;
        }
        toast.success('Company logo updated');
        setPreview(result.logoUrl);
        setPath(result.path);
        onUploaded({ path: result.path, logoUrl: result.logoUrl });
    };

    return (
        <div className="mx-auto w-fit text-center" data-company-logo-editor>
            <p className="mb-2 text-sm font-semibold text-black dark:text-white-light">Company Logo</p>
            <div className="relative mx-auto h-24 w-24 md:h-28 md:w-28">
                <button
                    type="button"
                    className="h-full w-full overflow-hidden rounded-xl border border-white-light bg-white-light/30 disabled:opacity-70 dark:border-[#1b2e4b] dark:bg-dark/40"
                    onClick={openPicker}
                    disabled={busy}
                    aria-label="Upload company logo"
                >
                    {preview ? (
                        <img src={preview} alt="" className="h-full w-full object-cover" />
                    ) : (
                        <span className="grid h-full w-full place-content-center text-xl font-bold text-primary">{companyInitials(companyName)}</span>
                    )}
                </button>
                <button
                    type="button"
                    className="absolute bottom-0 right-0 grid h-8 w-8 place-content-center rounded-full border-[3px] border-white bg-primary text-white shadow ltr:translate-x-0.5 rtl:-translate-x-0.5 disabled:opacity-70"
                    onClick={openPicker}
                    disabled={busy}
                    aria-label="Edit company logo"
                >
                    <IconPencil className="h-4 w-4" />
                </button>
            </div>
            <p className="mt-2 text-xs text-white-dark">Click pencil to upload logo</p>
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