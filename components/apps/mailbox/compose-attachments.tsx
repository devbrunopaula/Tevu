'use client';

import IconGallery from '@/components/icon/icon-gallery';
import IconPaperclip from '@/components/icon/icon-paperclip';
import IconRefresh from '@/components/icon/icon-refresh';
import IconTxtFile from '@/components/icon/icon-txt-file';
import IconX from '@/components/icon/icon-x';
import IconZipFile from '@/components/icon/icon-zip-file';
import type { ComposeAttachmentChipKind } from '@/lib/mailbox/compose-attachment-ui';
import { composeAttachmentCountLabel } from '@/lib/mailbox/compose-attachment-ui';
import type { PendingComposeAttachment } from '@/lib/mailbox/compose-submit';
import type { ChangeEvent, RefObject } from 'react';

const CHIP_ICON_BOX = 'flex h-8 w-8 shrink-0 items-center justify-center rounded-md';

function ComposeAttachmentChipIcon({ kind }: { kind: ComposeAttachmentChipKind }) {
    if (kind === 'image') {
        return (
            <div className={`${CHIP_ICON_BOX} bg-primary/10 text-primary`}>
                <IconGallery className="h-4 w-4" />
            </div>
        );
    }
    if (kind === 'pdf') {
        return (
            <div className={`${CHIP_ICON_BOX} bg-danger/10 text-danger`}>
                <span className="text-[10px] font-bold leading-none">PDF</span>
            </div>
        );
    }
    if (kind === 'spreadsheet') {
        return (
            <div className={`${CHIP_ICON_BOX} bg-success/10 text-success`}>
                <IconTxtFile className="h-4 w-4" />
            </div>
        );
    }
    if (kind === 'zip') {
        return (
            <div className={`${CHIP_ICON_BOX} bg-warning/10 text-warning`}>
                <IconZipFile className="h-4 w-4" />
            </div>
        );
    }
    return (
        <div className={`${CHIP_ICON_BOX} bg-white-dark/10 text-white-dark`}>
            <IconTxtFile className="h-4 w-4" />
        </div>
    );
}

export type MailboxComposeAttachmentSharedProps = {
    pendingAttachments: PendingComposeAttachment[];
    fileInputRef: RefObject<HTMLInputElement>;
    attachDisabled: boolean;
    onPickFiles: (files: File[]) => void;
    onRemove: (row: PendingComposeAttachment) => void;
    resolveChipKind: (row: PendingComposeAttachment) => ComposeAttachmentChipKind;
};

export function MailboxComposeAttachmentList({ pendingAttachments, onRemove, resolveChipKind }: MailboxComposeAttachmentSharedProps) {
    const count = pendingAttachments.length;
    const hasAttachments = count > 0;

    return (
        <section className="space-y-3" data-mailbox-compose-attachments="">
            <h4 className="text-sm font-semibold text-white-dark">Attachments</h4>
            {!hasAttachments ? <p className="text-sm text-white-dark">No attachments yet.</p> : null}
            {hasAttachments ? (
                <ul className="flex flex-wrap gap-2" data-mailbox-compose-attachment-chips="">
                    {pendingAttachments.map((attachment) => {
                        const kind = resolveChipKind(attachment);
                        const progress = attachment.uploadProgress ?? (attachment.uploading ? 0 : 100);
                        return (
                            <li
                                key={attachment.clientId}
                                className="relative flex min-w-0 max-w-full basis-full items-center gap-2 rounded-full border border-white-light bg-white-light/30 px-2 py-1.5 pb-2 sm:max-w-[calc(50%-0.25rem)] sm:basis-[calc(50%-0.25rem)] lg:max-w-none lg:basis-auto dark:border-[#1b2e4b] dark:bg-[#1b2e4b]/40"
                                data-mailbox-compose-attachment-chip=""
                                data-uploading={attachment.uploading ? 'true' : 'false'}
                            >
                                {attachment.uploading ? (
                                    <IconRefresh className="h-4 w-4 shrink-0 animate-spin text-primary" aria-hidden />
                                ) : attachment.uploaded ? (
                                    <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-success text-white" aria-hidden>
                                        <svg className="h-2.5 w-2.5" viewBox="0 0 12 12" fill="none">
                                            <path d="M2 6.5l2.5 2.5L10 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                                        </svg>
                                    </span>
                                ) : (
                                    <ComposeAttachmentChipIcon kind={kind} />
                                )}
                                <span className="min-w-0 flex-1">
                                    <p className="truncate text-sm font-medium">{attachment.name}</p>
                                    <p className="text-xs text-white-dark">
                                        {attachment.uploading
                                            ? progress > 0
                                                ? `Uploading… ${progress}%`
                                                : 'Uploading…'
                                            : attachment.size}
                                    </p>
                                </span>
                                <button
                                    type="button"
                                    className="btn btn-sm border-0 bg-transparent p-1 text-white-dark hover:text-danger disabled:opacity-40"
                                    aria-label={`Remove ${attachment.name}`}
                                    disabled={attachment.uploading}
                                    onClick={() => onRemove(attachment)}
                                >
                                    <IconX className="h-4 w-4" />
                                </button>
                                {attachment.uploading ? (
                                    <div
                                        className="absolute inset-x-2 bottom-0 h-0.5 overflow-hidden rounded-full bg-white-light dark:bg-[#1b2e4b]"
                                        role="progressbar"
                                        aria-valuenow={progress}
                                        aria-valuemin={0}
                                        aria-valuemax={100}
                                    >
                                        <div className="h-full bg-primary transition-[width] duration-200" style={{ width: `${Math.max(progress, 8)}%` }} />
                                    </div>
                                ) : null}
                            </li>
                        );
                    })}
                </ul>
            ) : null}
        </section>
    );
}

export type MailboxComposeAttachFooterProps = MailboxComposeAttachmentSharedProps & {
    sendBlocked: boolean;
};

export function MailboxComposeAttachFooter({
    pendingAttachments,
    fileInputRef,
    attachDisabled,
    sendBlocked,
    onPickFiles,
}: MailboxComposeAttachFooterProps) {
    const count = pendingAttachments.length;

    const triggerPick = () => {
        if (!attachDisabled) {
            fileInputRef.current?.click();
        }
    };

    const onFileChange = (event: ChangeEvent<HTMLInputElement>) => {
        const list = event.target.files;
        if (list?.length) {
            onPickFiles(Array.from(list));
        }
        event.target.value = '';
    };

    return (
        <div className="mailbox-compose-attach-toolbar flex min-w-0 flex-1 flex-col gap-2 overflow-visible sm:flex-row sm:items-center" data-mailbox-compose-attach-footer="">
            <input
                ref={fileInputRef}
                type="file"
                className="hidden"
                data-mailbox-compose-file-input=""
                multiple
                accept="image/*,.heic,.heif,.zip,.pdf,.xls,.xlsx,.txt,.doc,.docx"
                disabled={attachDisabled}
                onChange={onFileChange}
            />
            <button
                type="button"
                className="btn btn-outline-primary relative overflow-visible"
                data-mailbox-compose-attach-button=""
                disabled={attachDisabled}
                onClick={triggerPick}
            >
                <IconPaperclip className="h-4 w-4 ltr:mr-2 rtl:ml-2" />
                Attach
                {count > 0 ? (
                    <span
                        className="absolute -top-1.5 flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold leading-none text-white ltr:-right-1.5 rtl:-left-1.5"
                        data-mailbox-compose-attach-count=""
                    >
                        {composeAttachmentCountLabel(count)}
                    </span>
                ) : null}
            </button>
            <p className="text-xs text-white-dark">Up to 20 MB per file</p>
            {sendBlocked ? (
                <p className="text-xs text-white-dark sm:ltr:ml-auto" data-mailbox-compose-send-paused="">
                    Send is paused until uploads finish.
                </p>
            ) : null}
        </div>
    );
}

export default function MailboxComposeAttachments(props: MailboxComposeAttachFooterProps) {
    return (
        <>
            <MailboxComposeAttachmentList {...props} />
            <MailboxComposeAttachFooter {...props} />
        </>
    );
}