'use client';

import {
    MAIL_ATTACHMENTS_BUCKET,
    MAX_ATTACHMENT_BYTES,
    assertAttachment,
    isAllowedAttachmentMime,
    resolveAttachmentMimeType,
} from '@/lib/mailbox/content';
import type { ComposeDraftFields } from '@/lib/mailbox/compose-submit';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import {
    finalizeMailboxComposeAttachmentUpload,
    prepareMailboxComposeAttachmentUpload,
    type UploadedComposeAttachment,
} from '@/app/(defaults)/apps/mailbox/actions';

export function validateComposeAttachmentClient(file: File): string | null {
    if (!file.name.trim()) {
        return 'Choose a file to attach.';
    }
    const mimeType = resolveAttachmentMimeType(file.name, file.type);
    if (file.size <= 0 || file.size > MAX_ATTACHMENT_BYTES) {
        return 'File is larger than 20 MB.';
    }
    if (!isAllowedAttachmentMime(mimeType)) {
        return 'Unsupported file type.';
    }
    return null;
}

function isHeicAttachment(file: File, mimeType: string): boolean {
    if (mimeType === 'image/heic' || mimeType === 'image/heif') {
        return true;
    }
    return /\.hei[cf]$/i.test(file.name);
}

/** Safari and recent browsers can decode HEIC via createImageBitmap; output is uploaded as JPEG. */
export async function normalizeComposeAttachmentFile(file: File): Promise<{ ok: true; file: File } | { ok: false; error: string }> {
    const mimeType = resolveAttachmentMimeType(file.name, file.type);
    if (!isHeicAttachment(file, mimeType)) {
        return { ok: true, file };
    }
    if (typeof createImageBitmap !== 'function') {
        return {
            ok: false,
            error: 'This photo format is not supported in this browser. Save it as JPEG or use Settings → Camera → Formats → Most Compatible.',
        };
    }
    try {
        const bitmap = await createImageBitmap(file);
        const canvas = document.createElement('canvas');
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
            throw new Error('canvas');
        }
        ctx.drawImage(bitmap, 0, 0);
        bitmap.close();
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
        if (!blob) {
            throw new Error('blob');
        }
        const baseName = file.name.replace(/\.[^.]+$/, '') || 'photo';
        const jpeg = new File([blob], `${baseName}.jpg`, { type: 'image/jpeg', lastModified: file.lastModified });
        const sizeProblem = assertAttachment({ name: jpeg.name, type: jpeg.type, size: jpeg.size });
        if (sizeProblem) {
            return { ok: false, error: sizeProblem === 'Attachments must be 20 MB or smaller.' ? 'File is larger than 20 MB.' : sizeProblem };
        }
        return { ok: true, file: jpeg };
    } catch {
        return {
            ok: false,
            error: 'Could not read this iPhone photo. Save it as JPEG or use Settings → Camera → Formats → Most Compatible.',
        };
    }
}

export type ComposeAttachmentUploadOptions = {
    onProgress?: (percent: number) => void;
};

export async function putComposeAttachmentBytes(
    signedUrl: string,
    file: File,
    contentType: string,
    onProgress?: (percent: number) => void,
): Promise<void> {
    await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('PUT', signedUrl);
        xhr.setRequestHeader('Content-Type', contentType);
        if (onProgress) {
            xhr.upload.addEventListener('progress', (event) => {
                if (!event.lengthComputable || event.total <= 0) {
                    return;
                }
                onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
            });
        }
        xhr.addEventListener('load', () => {
            if (xhr.status >= 200 && xhr.status < 300) {
                onProgress?.(100);
                resolve();
                return;
            }
            reject(new Error(`upload ${xhr.status}`));
        });
        xhr.addEventListener('error', () => reject(new Error('upload failed')));
        xhr.send(file);
    });
}

export async function uploadComposeAttachmentViaSignedUrl(
    file: File,
    draftFields: ComposeDraftFields,
    options?: ComposeAttachmentUploadOptions,
): Promise<{ ok: true; mailId: string; attachment: UploadedComposeAttachment } | { ok: false; error: string }> {
    const clientProblem = validateComposeAttachmentClient(file);
    if (clientProblem) {
        return { ok: false, error: clientProblem };
    }
    const normalized = await normalizeComposeAttachmentFile(file);
    if (!normalized.ok) {
        return normalized;
    }
    const uploadFile = normalized.file;
    const mimeType = resolveAttachmentMimeType(uploadFile.name, uploadFile.type);
    const prepared = await prepareMailboxComposeAttachmentUpload({
        ...draftFields,
        fileName: uploadFile.name,
        mimeType,
        sizeBytes: uploadFile.size,
    });
    if (!prepared.ok) {
        return prepared;
    }
    const browser = createBrowserSupabaseClient();
    if (!browser) {
        return { ok: false, error: 'Could not store that attachment.' };
    }
    try {
        if (prepared.signedUrl) {
            await putComposeAttachmentBytes(prepared.signedUrl, uploadFile, mimeType, options?.onProgress);
        } else {
            const uploaded = await browser.storage.from(MAIL_ATTACHMENTS_BUCKET).uploadToSignedUrl(prepared.path, prepared.token, uploadFile, {
                contentType: mimeType,
            });
            if (uploaded.error) {
                return { ok: false, error: 'Could not store that attachment.' };
            }
            options?.onProgress?.(100);
        }
    } catch {
        return { ok: false, error: 'Could not store that attachment.' };
    }
    return finalizeMailboxComposeAttachmentUpload({
        mailId: prepared.mailId,
        storagePath: prepared.storagePath,
        fileName: uploadFile.name,
        mimeType,
        sizeBytes: uploadFile.size,
    });
}