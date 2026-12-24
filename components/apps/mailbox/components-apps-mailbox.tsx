'use client';
import Dropdown from '@/components/dropdown';
import IconArchive from '@/components/icon/icon-archive';
import IconArrowBackward from '@/components/icon/icon-arrow-backward';
import IconArrowForward from '@/components/icon/icon-arrow-forward';
import IconArrowLeft from '@/components/icon/icon-arrow-left';
import IconBookmark from '@/components/icon/icon-bookmark';
import IconCaretDown from '@/components/icon/icon-caret-down';
import IconChartSquare from '@/components/icon/icon-chart-square';
import IconDownload from '@/components/icon/icon-download';
import IconFile from '@/components/icon/icon-file';
import IconFolder from '@/components/icon/icon-folder';
import IconGallery from '@/components/icon/icon-gallery';
import IconHelpCircle from '@/components/icon/icon-help-circle';
import IconInfoHexagon from '@/components/icon/icon-info-hexagon';
import IconMail from '@/components/icon/icon-mail';
import IconMenu from '@/components/icon/icon-menu';
import IconMessage2 from '@/components/icon/icon-message2';
import IconMailDot from '@/components/icon/icon-mail-dot';
import IconMailOpen from '@/components/icon/icon-mail-open';
import IconPaperclip from '@/components/icon/icon-paperclip';
import IconPlus from '@/components/icon/icon-plus';
import IconPrinter from '@/components/icon/icon-printer';
import IconRefresh from '@/components/icon/icon-refresh';
import IconRestore from '@/components/icon/icon-restore';
import IconSearch from '@/components/icon/icon-search';
import IconSend from '@/components/icon/icon-send';
import IconSettings from '@/components/icon/icon-settings';
import IconStar from '@/components/icon/icon-star';
import IconTag from '@/components/icon/icon-tag';
import IconTrash from '@/components/icon/icon-trash';
import IconTrashLines from '@/components/icon/icon-trash-lines';
import IconTxtFile from '@/components/icon/icon-txt-file';
import IconUser from '@/components/icon/icon-user';
import IconUserPlus from '@/components/icon/icon-user-plus';
import IconUsers from '@/components/icon/icon-users';
import IconVideo from '@/components/icon/icon-video';
import IconWheel from '@/components/icon/icon-wheel';
import IconZipFile from '@/components/icon/icon-zip-file';
import { deleteMailbox, loadMailbox, removeMailboxComposeAttachment, sendMailbox, updateMailbox } from '@/app/(defaults)/apps/mailbox/actions';
import {
    composeAttachmentUploadingToast,
    composeAttachmentsUploadedToast,
    filterNewComposeFiles,
    formatComposeAttachmentSize,
    resolveComposeAttachmentChipKind,
} from '@/lib/mailbox/compose-attachment-ui';
import { uploadComposeAttachmentViaSignedUrl, validateComposeAttachmentClient } from '@/lib/mailbox/compose-attachment-upload';
import {
    attachmentPreviewFromFile,
    normalizeComposeFiles,
    resolveComposeRecipients,
    type PendingComposeAttachment,
} from '@/lib/mailbox/compose-submit';
import { MailboxRowsSkeleton } from '@/components/layouts/route-skeletons';
import { attachCommunicationRealtime } from '@/lib/communication/realtime';
import { blankMailCompose, draftMailCompose, forwardMailCompose, replyAllMailCompose, replyMailCompose } from '@/lib/mailbox/compose';
import { mailboxEmailsForIds, mailboxIdsFromEmails, type MailTeammate } from '@/lib/mailbox/directory';
import { isForwardedMailSubject, mailLabelDotClass } from '@/lib/mailbox/content';
import { MAIL_UNREAD_DOT_CLASS, applyMailboxReadState, inboxUnreadCount, mailRowClass, mailSenderClass, mailSubjectClass } from '@/lib/mailbox/rows';
import { mailboxDeepLinkId, shouldOpenMailboxDeepLink } from '@/lib/notifications/envelope-link';
import { isOpenedMailInTrash, openedMailHeaderAddresses, printOpenedMailboxMail } from '@/lib/mailbox/opened-message';
import { formatMailboxListTime, formatMailboxOpenedStamp, formatMailboxRelativeTime } from '@/lib/mailbox/time';
import { MailboxComposeAttachFooter, MailboxComposeAttachmentList } from '@/components/apps/mailbox/compose-attachments';
import MailboxRowContextMenu, { type MailboxRowContextMenuState } from '@/components/apps/mailbox/mailbox-row-context-menu';
import MailboxSwipeRow from '@/components/apps/mailbox/mailbox-swipe-row';
import MailRecipientPicker from '@/components/apps/mailbox/recipient-field';
import { isMailboxRowArchiveSwipeDisabled } from '@/lib/mailbox/row-swipe';
import OnlineStatusDot from '@/components/presence/online-dot';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { IRootState } from '@/store';
import { Disclosure } from '@headlessui/react';
import Tippy from '@tippyjs/react';
import dynamic from 'next/dynamic';
import { useRouter, useSearchParams } from 'next/navigation';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import Swal from 'sweetalert2';

const ReactQuill = dynamic(() => import('react-quill'), { ssr: false });

/** Below the app header (z-40); above mailbox list/compose within .mailbox-app. */
const MAILBOX_DROPDOWN_POPPER_CLASS = 'z-30';

const ComponentsAppsMailbox = () => {
    const [mailList, setMailList] = useState<any>([]);

    const defaultParams = {
        id: null,
        from: 'vristo@mail.com',
        to: '',
        cc: '',
        title: '',
        file: null,
        description: '',
        displayDescription: '',
    };

    const [isShowMailMenu, setIsShowMailMenu] = useState(false);
    const [isEdit, setIsEdit] = useState(false);
    const [selectedTab, setSelectedTab] = useState('inbox');
    const [filteredMailList, setFilteredMailList] = useState<any>(mailList.filter((d: any) => d.type === 'inbox'));
    const [ids, setIds] = useState<any>([]);
    const [searchText, setSearchText] = useState<any>('');
    const [selectedMail, setSelectedMail] = useState<any>(null);
    const [params, setParams] = useState<any>(JSON.parse(JSON.stringify(defaultParams)));
    const [pagedMails, setPagedMails] = useState<any>([]);
    const [directory, setDirectory] = useState<MailTeammate[]>([]);
    const [isRefreshing, setIsRefreshing] = useState(false);
    const [composeKey, setComposeKey] = useState(0);
    const [mailboxReady, setMailboxReady] = useState(false);
    const [pendingAttachments, setPendingAttachments] = useState<PendingComposeAttachment[]>([]);
    const [composeSubmitting, setComposeSubmitting] = useState<'save' | 'send' | null>(null);
    const composeFileInputRef = useRef<HTMLInputElement>(null);
    const composeUploadTracker = useRef({ inFlight: 0, successInBatch: 0, uploadToastActive: false });
    const [openSwipeRowId, setOpenSwipeRowId] = useState<string | null>(null);
    const [rowContextMenu, setRowContextMenu] = useState<MailboxRowContextMenuState | null>(null);

    const resetComposeAttachments = () => {
        setPendingAttachments([]);
        composeUploadTracker.current = { inFlight: 0, successInBatch: 0, uploadToastActive: false };
        if (composeFileInputRef.current) {
            composeFileInputRef.current.value = '';
        }
    };

    const isRtl = useSelector((state: IRootState) => state.themeConfig.rtlClass) === 'rtl';
    const router = useRouter();
    const searchParams = useSearchParams();
    const requestedMailId = mailboxDeepLinkId(searchParams.get('message'), searchParams.get('mail'));
    const openedMail = useRef<string | null>(null);
    const [viewer, setViewer] = useState({ userId: '', tenantId: '', email: '', name: '' });

    const [pager] = useState<any>({
        currentPage: 1,
        totalPages: 0,
        pageSize: 10,
        startIndex: 0,
        endIndex: 0,
    });

    const refreshMailbox = async () => {
        try {
            const next = await loadMailbox();
            if (!next) {
                return;
            }
            setViewer((current) => (current.userId === next.viewer.userId && current.tenantId === next.viewer.tenantId ? current : next.viewer));
            setMailList(next.mails);
            setDirectory(next.directory);
        } finally {
            setMailboxReady(true);
        }
    };

    useEffect(() => {
        void refreshMailbox();
        // The mailbox loads once, then Realtime asks for a refresh.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        if (!viewer.userId || !viewer.tenantId) {
            return;
        }
        return attachCommunicationRealtime({
            supabase: createBrowserSupabaseClient(),
            userId: viewer.userId,
            tenantId: viewer.tenantId,
            onChange: () => {
                void refreshMailbox();
            },
        });
    }, [viewer.userId, viewer.tenantId]);

    const seenMailList = useRef<any[] | null>(null);
    const seenFilter = useRef('');

    useEffect(() => {
        const filter = `${selectedTab}\0${searchText}`;
        const listChanged = seenMailList.current !== mailList;
        const filterChanged = seenFilter.current !== filter;
        if (listChanged || filterChanged) {
            const previous = seenMailList.current ?? [];
            seenMailList.current = mailList;
            seenFilter.current = filter;
            const sameRow =
                listChanged &&
                !filterChanged &&
                previous.length === mailList.length &&
                previous.every(
                    (row: any, index: number) =>
                        row.id === mailList[index]?.id &&
                        row.type === mailList[index]?.type &&
                        row.title === mailList[index]?.title &&
                        row.isStar === mailList[index]?.isStar &&
                        row.isImportant === mailList[index]?.isImportant &&
                        row.group === mailList[index]?.group,
                );
            const readOnly = sameRow && previous.some((row: any, index: number) => Boolean(row.isUnread) !== Boolean(mailList[index]?.isUnread));
            searchMails(!readOnly, readOnly);
        }
        if (!requestedMailId) {
            openedMail.current = null;
            return;
        }
        if (!shouldOpenMailboxDeepLink(requestedMailId, openedMail.current)) {
            return;
        }
        const matches = mailList.filter((row: any) => row.mailId === requestedMailId);
        const item = matches.find((row: any) => row.type === 'inbox') ?? matches[0];
        if (!item) {
            return;
        }
        openedMail.current = requestedMailId;
        selectMail(item);
        router.replace('/apps/mailbox', { scroll: false });
        // Vristo filters the list whenever the folder, search text, or rows change.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [selectedTab, searchText, mailList, requestedMailId]);

    const refreshMails = () => {
        setSearchText('');
        setIsRefreshing(true);
        void refreshMailbox().finally(() => setIsRefreshing(false));
    };

    const remember = (result: { ok: boolean; error?: string }, success: string) => {
        if (!result.ok) {
            showMessage(result.error || 'Could not update that message.', 'error');
            return;
        }
        showMessage(success);
        void refreshMailbox();
    };

    const setArchive = () => {
        if (ids.length) {
            const folder = selectedTab === 'archive' ? 'inbox' : 'archive';
            const selected = [...ids];
            void updateMailbox({ rowIds: selected, folder }).then((result) => {
                remember(result, selected.length + (folder === 'archive' ? ' Mail has been added to Archive.' : ' Mail has been removed from Archive.'));
            });
        }
    };

    const setSpam = () => {
        if (ids.length) {
            const folder = selectedTab === 'spam' ? 'inbox' : 'spam';
            const selected = [...ids];
            void updateMailbox({ rowIds: selected, folder }).then((result) => {
                remember(result, selected.length + (folder === 'spam' ? ' Mail has been added to Spam.' : ' Mail has been removed from Spam.'));
            });
        }
    };

    const setGroup = (group: any) => {
        if (ids.length) {
            const selected = [...ids];
            const mailIds = mailList.filter((d: any) => selected.includes(d.id)).map((d: any) => d.mailId);
            void updateMailbox({ mailIds, label: group }).then((result) => {
                clearSelection();
                remember(result, selected.length + ' Mail has been grouped as ' + group.toUpperCase());
            });
        }
    };

    const markRows = (rowIds: string[], isUnread: boolean) => {
        const apply = (current: any[]) => applyMailboxReadState(current, rowIds, isUnread);
        setMailList(apply);
        setFilteredMailList(apply);
        setPagedMails(apply);
        setSelectedMail((current: any) => (current && current.id && rowIds.includes(current.id) ? { ...current, isUnread } : current));
    };

    const setAction = (type: any) => {
        if (ids.length) {
            const totalSelected = ids.length;
            const selected = [...ids];
            const finish = (result: { ok: boolean; error?: string }, success: string) => {
                clearSelection();
                remember(result, success);
            };
            if (type === 'trash') {
                void updateMailbox({ rowIds: selected, folder: 'trash' }).then((result) => finish(result, totalSelected + ' Mail has been deleted.'));
            } else if (type === 'read') {
                markRows(selected, false);
                void updateMailbox({ rowIds: selected, isRead: true }).then((result) => finish(result, totalSelected + ' Mail has been marked as Read.'));
            } else if (type === 'unread') {
                markRows(selected, true);
                void updateMailbox({ rowIds: selected, isRead: false }).then((result) => finish(result, totalSelected + ' Mail has been marked as UnRead.'));
            } else if (type === 'important') {
                void updateMailbox({ rowIds: selected, isImportant: true }).then((result) => finish(result, totalSelected + ' Mail has been marked as Important.'));
            } else if (type === 'unimportant') {
                void updateMailbox({ rowIds: selected, isImportant: false }).then((result) => finish(result, totalSelected + ' Mail has been marked as UnImportant.'));
            } else if (type === 'star') {
                void updateMailbox({ rowIds: selected, isStarred: true }).then((result) => finish(result, totalSelected + ' Mail has been marked as Star.'));
            } else if (type === 'restore') {
                void updateMailbox({ rowIds: selected, folder: 'inbox' }).then((result) => finish(result, totalSelected + ' Mail Restored.'));
            } else if (type === 'delete') {
                void deleteMailbox({ rowIds: selected }).then((result) => finish(result, totalSelected + ' Mail Permanently Deleted.'));
            }
        }
    };

    const leaveOpenedMail = () => {
        setSelectedMail(null);
        if (!requestedMailId) {
            return;
        }
        openedMail.current = requestedMailId;
        router.replace('/apps/mailbox', { scroll: false });
    };

    const removeMailFromLists = (rowId: string) => {
        const apply = (current: any[]) => current.filter((d) => d.id !== rowId);
        setMailList(apply);
        setFilteredMailList(apply);
        setPagedMails(apply);
    };

    const closeOpenSwipeRow = useCallback(() => {
        setOpenSwipeRowId(null);
    }, []);

    useEffect(() => {
        closeOpenSwipeRow();
        setRowContextMenu(null);
    }, [selectedTab, closeOpenSwipeRow]);

    useEffect(() => {
        if (!openSwipeRowId) {
            return;
        }
        const onPointerDown = (event: PointerEvent) => {
            const target = event.target;
            if (!(target instanceof Element)) {
                return;
            }
            if (target.closest('[data-mailbox-swipe-row]')) {
                return;
            }
            closeOpenSwipeRow();
        };
        document.addEventListener('pointerdown', onPointerDown, true);
        return () => document.removeEventListener('pointerdown', onPointerDown, true);
    }, [closeOpenSwipeRow, openSwipeRowId]);

    const archiveMailRow = (rowId: string) => {
        const folder = selectedTab === 'archive' ? 'inbox' : 'archive';
        void updateMailbox({ rowIds: [rowId], folder }).then((result) => {
            if (!result.ok) {
                showMessage(result.error || 'Could not update that message.', 'error');
                return;
            }
            removeMailFromLists(rowId);
            showMessage(folder === 'archive' ? '1 Mail has been added to Archive.' : '1 Mail has been removed from Archive.');
        });
    };

    const trashMailRow = (rowId: string) => {
        void updateMailbox({ rowIds: [rowId], folder: 'trash' }).then((result) => {
            if (!result.ok) {
                showMessage(result.error || 'Could not update that message.', 'error');
                return;
            }
            removeMailFromLists(rowId);
            showMessage('1 Mail has been deleted.');
        });
    };

    const toggleReadMailRow = (rowId: string, markUnread: boolean) => {
        markRows([rowId], markUnread);
        void updateMailbox({ rowIds: [rowId], isRead: !markUnread }).then((result) => {
            if (!result.ok) {
                showMessage(result.error || 'Could not update that message.', 'error');
                void refreshMailbox();
            }
        });
    };

    const openRowContextMenu = (event: React.MouseEvent, mail: { id: string; isUnread?: boolean | null }) => {
        event.preventDefault();
        event.stopPropagation();
        setRowContextMenu({ rowId: mail.id, clientX: event.clientX, clientY: event.clientY, isUnread: Boolean(mail.isUnread) });
    };

    const onRowContextMenuKey = (event: React.KeyboardEvent, mail: { id: string; isUnread?: boolean | null }) => {
        if (event.key !== 'ContextMenu') {
            return;
        }
        event.preventDefault();
        const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
        setRowContextMenu({ rowId: mail.id, clientX: rect.left + 16, clientY: rect.top + 16, isUnread: Boolean(mail.isUnread) });
    };

    const desktopRowShowsArchive = !isMailboxRowArchiveSwipeDisabled(selectedTab) && selectedTab !== 'trash';

    const trashOpenedMail = () => {
        if (!selectedMail?.id) {
            return;
        }
        const rowId = selectedMail.id;
        void updateMailbox({ rowIds: [rowId], folder: 'trash' }).then((result) => {
            if (!result.ok) {
                showMessage(result.error || 'Could not update that message.', 'error');
                return;
            }
            removeMailFromLists(rowId);
            showMessage('1 Mail has been deleted.');
            leaveOpenedMail();
        });
    };

    const restoreOpenedMail = () => {
        if (!selectedMail?.id) {
            return;
        }
        const rowId = selectedMail.id;
        void updateMailbox({ rowIds: [rowId], folder: 'inbox' }).then((result) => {
            if (!result.ok) {
                showMessage(result.error || 'Could not update that message.', 'error');
                return;
            }
            removeMailFromLists(rowId);
            showMessage('1 Mail Restored.');
            leaveOpenedMail();
        });
    };

    const permanentlyDeleteOpenedMail = () => {
        if (!selectedMail?.id) {
            return;
        }
        const rowId = selectedMail.id;
        void deleteMailbox({ rowIds: [rowId] }).then((result) => {
            if (!result.ok) {
                showMessage(result.error || 'Could not update that message.', 'error');
                return;
            }
            removeMailFromLists(rowId);
            showMessage('1 Mail Permanently Deleted.');
            leaveOpenedMail();
        });
    };

    const printOpenedMail = () => {
        if (!selectedMail) {
            return;
        }
        const fromEmail = viewer.email || defaultParams.from;
        const { from, to } = openedMailHeaderAddresses(fromEmail, selectedMail);
        printOpenedMailboxMail(
            {
                title: selectedMail.title ?? '',
                description: selectedMail.description ?? '',
                attachments: selectedMail.attachments,
            },
            {
                from,
                to,
                dateLabel: formatMailboxOpenedStamp(selectedMail.date),
            },
        );
    };

    const selectMail = (item: any) => {
        if (item) {
            if (item.type !== 'draft') {
                const opened = item.isUnread ? { ...item, isUnread: false } : item;
                if (item.isUnread) {
                    markRows([item.id], false);
                    void updateMailbox({ rowIds: [item.id], isRead: true });
                }
                setSelectedMail(opened);
            } else {
                openMail('draft', item);
            }
        } else {
            setSelectedMail('');
        }
    };

    const setStar = (mailId: any) => {
        if (mailId) {
            const item = filteredMailList.find((d: any) => d.id === mailId);
            if (!item) {
                return;
            }
            const next = !item.isStar;
            item.isStar = next;
            void updateMailbox({ rowIds: [mailId], isStarred: next });
            setTimeout(() => {
                searchMails(false);
            });
        }
    };

    const setImportant = (mailId: any) => {
        if (mailId) {
            const item = filteredMailList.find((d: any) => d.id === mailId);
            if (!item) {
                return;
            }
            const next = !item.isImportant;
            item.isImportant = next;
            void updateMailbox({ rowIds: [mailId], isImportant: next });
            setTimeout(() => {
                searchMails(false);
            });
        }
    };

    const openMail = (type: string, item: any) => {
        const from = viewer.email || defaultParams.from;
        setIsShowMailMenu(false);
        if (type === 'add') {
            setParams(blankMailCompose(from));
        } else if (type === 'draft') {
            setParams(draftMailCompose(item, from, directory));
        } else if (type === 'reply') {
            setParams(replyMailCompose(item, from, directory));
        } else if (type === 'reply_all') {
            setParams(replyAllMailCompose(item, from, directory));
        } else if (type === 'forward') {
            setParams(forwardMailCompose(item, from, directory));
        } else {
            return;
        }
        setComposeKey((key) => key + 1);
        resetComposeAttachments();
        setIsEdit(true);
    };

    const searchMails = (isResetPage = true, keepSelection = false) => {
        if (isResetPage) {
            pager.currentPage = 1;
        }

        let res;
        if (selectedTab === 'important') {
            res = mailList.filter((d: any) => d.isImportant);
        } else if (selectedTab === 'star') {
            res = mailList.filter((d: any) => d.isStar);
        } else if (selectedTab === 'dispatch' || selectedTab === 'billing' || selectedTab === 'safety' || selectedTab === 'maintenance') {
            res = mailList.filter((d: any) => d.group === selectedTab);
        } else {
            res = mailList.filter((d: any) => d.type === selectedTab);
        }

        let filteredRes = res.filter(
            (d: any) =>
                (d.title && d.title.toLowerCase().includes(searchText)) ||
                (d.firstName && d.firstName.toLowerCase().includes(searchText)) ||
                (d.lastName && d.lastName.toLowerCase().includes(searchText)) ||
                (d.displayDescription && d.displayDescription.toLowerCase().includes(searchText)),
        );

        setFilteredMailList([
            ...res.filter(
                (d: any) =>
                    (d.title && d.title.toLowerCase().includes(searchText)) ||
                    (d.firstName && d.firstName.toLowerCase().includes(searchText)) ||
                    (d.lastName && d.lastName.toLowerCase().includes(searchText)) ||
                    (d.displayDescription && d.displayDescription.toLowerCase().includes(searchText)),
            ),
        ]);

        if (filteredRes.length) {
            pager.totalPages = pager.pageSize < 1 ? 1 : Math.ceil(filteredRes.length / pager.pageSize);
            if (pager.currentPage > pager.totalPages) {
                pager.currentPage = 1;
            }
            pager.startIndex = (pager.currentPage - 1) * pager.pageSize;
            pager.endIndex = Math.min(pager.startIndex + pager.pageSize - 1, filteredRes.length - 1);
            setPagedMails([...filteredRes.slice(pager.startIndex, pager.endIndex + 1)]);
        } else {
            setPagedMails([]);
            pager.startIndex = -1;
            pager.endIndex = -1;
        }
        if (!keepSelection) {
            clearSelection();
        }
    };

    const buildComposeFormData = (draft: boolean) => {
        const { toEmail, ccEmail } = resolveComposeRecipients(params, directory, viewer.userId);
        if (!toEmail.trim()) {
            showMessage('Select a recipient.', 'error');
            return null;
        }
        if (!params.title?.trim()) {
            showMessage('Title of email is required.', 'error');
            return null;
        }
        if (pendingAttachments.some((row) => row.uploading)) {
            showMessage('Wait for attachments to finish uploading.', 'error');
            return null;
        }
        const form = new FormData();
        form.set('to', toEmail);
        form.set('cc', ccEmail);
        form.set('subject', params.title);
        form.set('html', params.description || '');
        form.set('draft', draft ? '1' : '0');
        if (params.parentMailId) {
            form.set('parentMailId', params.parentMailId);
        }
        if (params.mailId) {
            form.set('draftMailId', params.mailId);
        }
        for (const file of normalizeComposeFiles(params.file)) {
            if (!pendingAttachments.some((row) => row.name === file.name && row.storagePath)) {
                form.append('file', file);
            }
        }
        return form;
    };

    const saveMail = (type: any) => {
        const draft = type === 'save' || type === 'save_reply' || type === 'save_forward';
        const form = buildComposeFormData(draft);
        if (!form) {
            return false;
        }
        setComposeSubmitting(type === 'send' ? 'send' : 'save');
        void sendMailbox(form)
            .then((result) => {
                if (!result?.ok) {
                    showMessage(result?.error ?? 'Could not update that message.', 'error');
                    return;
                }
                showMessage(draft ? 'Mail has been saved successfully to draft.' : 'Mail has been sent successfully.');
                setSelectedMail(null);
                setIsEdit(false);
                resetComposeAttachments();
                setParams(blankMailCompose(viewer.email || defaultParams.from));
                void refreshMailbox();
            })
            .catch((error: unknown) => {
                const message = error instanceof Error && error.message ? error.message : 'Could not send that message.';
                showMessage(message, 'error');
            })
            .finally(() => setComposeSubmitting(null));
        return true;
    };

    const finishComposeUploadBatch = () => {
        const tracker = composeUploadTracker.current;
        if (tracker.inFlight > 0) {
            return;
        }
        tracker.uploadToastActive = false;
        const uploadedCount = tracker.successInBatch;
        tracker.successInBatch = 0;
        if (uploadedCount > 0) {
            showComposeToast(composeAttachmentsUploadedToast(uploadedCount));
        }
    };

    const uploadComposeFiles = (files: File[]) => {
        const { toEmail, ccEmail } = resolveComposeRecipients(params, directory, viewer.userId);
        if (!toEmail.trim()) {
            showMessage('Select a recipient before attaching a file.', 'error');
            if (composeFileInputRef.current) {
                composeFileInputRef.current.value = '';
            }
            return;
        }
        if (!params.title?.trim()) {
            showMessage('Enter a subject before attaching a file.', 'error');
            if (composeFileInputRef.current) {
                composeFileInputRef.current.value = '';
            }
            return;
        }
        const existing = pendingAttachments.map((row) => ({ name: row.name, size: row.size }));
        const freshFiles = filterNewComposeFiles(files, existing, (file) => formatComposeAttachmentSize(file.size));
        if (!freshFiles.length) {
            return;
        }
        const draftFields = {
            to: toEmail,
            cc: ccEmail,
            subject: params.title,
            html: params.description || '',
            parentMailId: params.parentMailId,
            draftMailId: params.mailId,
        };
        for (const file of freshFiles) {
            const clientProblem = validateComposeAttachmentClient(file);
            if (clientProblem) {
                showMessage(clientProblem, 'error');
                continue;
            }
            const clientId = `pending:${crypto.randomUUID()}`;
            const preview = attachmentPreviewFromFile(file);
            composeUploadTracker.current.inFlight += 1;
            if (!composeUploadTracker.current.uploadToastActive) {
                composeUploadTracker.current.uploadToastActive = true;
                showComposeToast(composeAttachmentUploadingToast(), 'info');
            }
            setPendingAttachments((current) => [...current, { clientId, ...preview, uploading: true, uploadProgress: 0 }]);
            void uploadComposeAttachmentViaSignedUrl(file, draftFields, {
                onProgress: (percent) => {
                    setPendingAttachments((current) => current.map((row) => (row.clientId === clientId ? { ...row, uploadProgress: percent } : row)));
                },
            })
                .then((result) => {
                    if (!result?.ok) {
                        showMessage(result?.error ?? 'Could not store that attachment.', 'error');
                        setPendingAttachments((current) => current.filter((row) => row.clientId !== clientId));
                        return;
                    }
                    composeUploadTracker.current.successInBatch += 1;
                    setParams((current: any) => ({
                        ...current,
                        mailId: result.mailId,
                        type: 'draft',
                        file: null,
                    }));
                    setPendingAttachments((current) =>
                        current.map((row) =>
                            row.clientId === clientId
                                ? {
                                      ...row,
                                      uploading: false,
                                      uploaded: true,
                                      uploadProgress: 100,
                                      attachmentId: result.attachment.id,
                                      storagePath: result.attachment.storagePath,
                                      name: result.attachment.name,
                                      size: result.attachment.size,
                                      type: result.attachment.type,
                                  }
                                : row,
                        ),
                    );
                })
                .catch(() => {
                    showMessage('Could not store that attachment.', 'error');
                    setPendingAttachments((current) => current.filter((row) => row.clientId !== clientId));
                })
                .finally(() => {
                    composeUploadTracker.current.inFlight -= 1;
                    finishComposeUploadBatch();
                });
        }
    };

    const resolveComposeChipKind = (row: PendingComposeAttachment) => {
        if (row.type === 'image' || row.type === 'pdf' || row.type === 'spreadsheet' || row.type === 'zip' || row.type === 'file') {
            return row.type;
        }
        return resolveComposeAttachmentChipKind(row.name, row.type);
    };

    const removeComposeAttachment = (row: PendingComposeAttachment) => {
        const finish = () => {
            setPendingAttachments((current) => current.filter((item) => item.clientId !== row.clientId));
            if (composeFileInputRef.current) {
                composeFileInputRef.current.value = '';
            }
        };
        if (!row.storagePath || !params.mailId) {
            finish();
            return;
        }
        void removeMailboxComposeAttachment({ mailId: params.mailId, storagePath: row.storagePath }).then((result) => {
            if (!result?.ok) {
                showMessage(result?.error ?? 'Could not remove that attachment.', 'error');
                return;
            }
            finish();
        });
    };

    const clearSelection = () => {
        setIds([]);
    };

    const tabChanged = (tabType: any) => {
        setIsEdit(false);
        setIsShowMailMenu(false);
        setSelectedMail(null);
    };

    const changeValue = (event: React.ChangeEvent<HTMLInputElement>) => {
        const { value, id } = event.target;
        setParams((current: any) => ({ ...current, [id]: value }));
    };

    const showFolder = (tab: string) => {
        setSelectedTab(tab);
        tabChanged(tab);
    };

    const handleCheckboxChange = (id: any) => {
        if (ids.includes(id)) {
            setIds((value: any) => value.filter((d: any) => d !== id));
        } else {
            setIds([...ids, id]);
        }
    };

    const checkAllCheckbox = () => {
        if (filteredMailList.length && ids.length === filteredMailList.length) {
            return true;
        } else {
            return false;
        }
    };

    const closeMsgPopUp = () => {
        setIsEdit(false);
        resetComposeAttachments();
        setSelectedTab('inbox');
        searchMails();
    };

    const inboxUnread = inboxUnreadCount(mailList);

    const showMessage = (msg = '', type = 'success') => {
        const toast: any = Swal.mixin({
            toast: true,
            position: 'top',
            showConfirmButton: false,
            timer: 3000,
            customClass: { container: 'toast' },
        });
        toast.fire({
            icon: type,
            title: msg,
            padding: '10px 20px',
        });
    };

    const showComposeToast = (msg = '', type: 'success' | 'error' | 'info' = 'success') => {
        const toast: any = Swal.mixin({
            toast: true,
            position: 'top-end',
            showConfirmButton: false,
            timer: type === 'info' ? 5000 : 3000,
            customClass: { container: 'toast' },
        });
        toast.fire({
            icon: type,
            title: msg,
            padding: '10px 20px',
        });
    };

    const composeAttachmentsUploading = pendingAttachments.some((row) => row.uploading);

    return (
        <div className="mailbox-app">
            <div className="relative z-0 flex h-[calc(100dvh-150px)] min-h-0 max-w-full gap-5 overflow-hidden">
                <div className={`overlay absolute z-[5] hidden h-full w-full rounded-md bg-black/60 ${isShowMailMenu ? '!block xl:!hidden' : ''}`} onClick={() => setIsShowMailMenu(false)}></div>
                <div
                    className={`panel dark:gray-50 absolute z-10 hidden h-full min-h-0 w-[250px] max-w-full flex-none flex-col space-y-3 overflow-hidden p-4 ltr:rounded-r-none rtl:rounded-l-none xl:relative xl:flex xl:h-full ltr:xl:rounded-r-md rtl:xl:rounded-l-md ${
                        isShowMailMenu ? '!flex' : ''
                    }`}
                >
                    <div className="flex h-full min-h-0 flex-1 flex-col pb-16">
                        <div className="pb-5">
                            <button className="btn btn-primary w-full" type="button" onClick={() => openMail('add', null)}>
                                New Message
                            </button>
                        </div>
                        <div className="relative min-h-0 flex-1 overflow-y-auto overflow-x-hidden ltr:-mr-3.5 ltr:pr-3.5 rtl:-ml-3.5 rtl:pl-3.5 [scrollbar-gutter:stable]">
                            <div className="space-y-1">
                                <button
                                    type="button"
                                    className={`flex h-10 w-full items-center justify-between rounded-md p-2 font-medium hover:bg-white-dark/10 hover:text-primary dark:hover:bg-[#181F32] dark:hover:text-primary ${
                                        !isEdit && selectedTab === 'inbox' ? 'bg-gray-100 text-primary dark:bg-[#181F32] dark:text-primary' : ''
                                    }`}
                                    onClick={() => {
                                        setSelectedTab('inbox');
                                        tabChanged('inbox');
                                    }}
                                >
                                    <div className="flex items-center">
                                        <IconMail className="h-5 w-5 shrink-0" />
                                        <div className="ltr:ml-3 rtl:mr-3">Inbox</div>
                                    </div>
                                    {inboxUnread > 0 ? (
                                        <div className="whitespace-nowrap rounded-md bg-primary-light px-2 py-0.5 font-semibold dark:bg-[#060818]" data-inbox-unread={inboxUnread}>
                                            {inboxUnread}
                                        </div>
                                    ) : null}
                                </button>

                                <button
                                    type="button"
                                    className={`flex h-10 w-full items-center justify-between rounded-md p-2 font-medium hover:bg-white-dark/10 hover:text-primary dark:hover:bg-[#181F32] dark:hover:text-primary ${
                                        !isEdit && selectedTab === 'star' ? 'bg-gray-100 text-primary dark:bg-[#181F32] dark:text-primary' : ''
                                    }`}
                                    onClick={() => {
                                        setSelectedTab('star');
                                        tabChanged('star');
                                    }}
                                >
                                    <div className="flex items-center">
                                        <IconStar className="shrink-0" />
                                        <div className="ltr:ml-3 rtl:mr-3">Marked</div>
                                    </div>
                                </button>

                                <button
                                    type="button"
                                    className={`flex h-10 w-full items-center justify-between rounded-md p-2 font-medium hover:bg-white-dark/10 hover:text-primary dark:hover:bg-[#181F32] dark:hover:text-primary ${
                                        !isEdit && selectedTab === 'sent_mail' ? 'bg-gray-100 text-primary dark:bg-[#181F32] dark:text-primary' : ''
                                    }`}
                                    onClick={() => {
                                        setSelectedTab('sent_mail');
                                        tabChanged('sent_mail');
                                    }}
                                >
                                    <div className="flex items-center">
                                        <IconSend className="shrink-0" />

                                        <div className="ltr:ml-3 rtl:mr-3">Sent</div>
                                    </div>
                                </button>

                                <button
                                    type="button"
                                    className={`flex h-10 w-full items-center justify-between rounded-md p-2 font-medium hover:bg-white-dark/10 hover:text-primary dark:hover:bg-[#181F32] dark:hover:text-primary ${
                                        !isEdit && selectedTab === 'spam' ? 'bg-gray-100 text-primary dark:bg-[#181F32] dark:text-primary' : ''
                                    }`}
                                    onClick={() => {
                                        setSelectedTab('spam');
                                        tabChanged('spam');
                                    }}
                                >
                                    <div className="flex items-center">
                                        <IconInfoHexagon className="shrink-0" />
                                        <div className="ltr:ml-3 rtl:mr-3">Spam</div>
                                    </div>
                                </button>

                                <button
                                    type="button"
                                    className={`flex h-10 w-full items-center justify-between rounded-md p-2 font-medium hover:bg-white-dark/10 hover:text-primary dark:hover:bg-[#181F32] dark:hover:text-primary ${
                                        !isEdit && selectedTab === 'draft' ? 'bg-gray-100 text-primary dark:bg-[#181F32] dark:text-primary' : ''
                                    }`}
                                    onClick={() => {
                                        setSelectedTab('draft');
                                        tabChanged('draft');
                                    }}
                                >
                                    <div className="flex items-center">
                                        <IconFile className="h-4.5 w-4.5" />
                                        <div className="ltr:ml-3 rtl:mr-3">Drafts</div>
                                    </div>
                                    <div className="whitespace-nowrap rounded-md bg-primary-light px-2 py-0.5 font-semibold dark:bg-[#060818]">
                                        {mailList && mailList.filter((d: any) => d.type === 'draft').length}
                                    </div>
                                </button>

                                <button
                                    type="button"
                                    className={`flex h-10 w-full items-center justify-between rounded-md p-2 font-medium hover:bg-white-dark/10 hover:text-primary dark:hover:bg-[#181F32] dark:hover:text-primary ${
                                        !isEdit && selectedTab === 'trash' ? 'bg-gray-100 text-primary dark:bg-[#181F32] dark:text-primary' : ''
                                    }`}
                                    onClick={() => {
                                        setSelectedTab('trash');
                                        tabChanged('trash');
                                    }}
                                >
                                    <div className="flex items-center">
                                        <IconTrashLines className="shrink-0" />
                                        <div className="ltr:ml-3 rtl:mr-3">Trash</div>
                                    </div>
                                </button>

                                <Disclosure as="div">
                                    {({ open }) => (
                                        <>
                                            <Disclosure.Button className="flex h-10 w-full items-center rounded-md p-2 font-medium hover:bg-white-dark/10 hover:text-primary dark:hover:bg-[#181F32] dark:hover:text-primary">
                                                <IconCaretDown className={`h-5 w-5 shrink-0 ${open && 'rotate-180'}`} />

                                                <div className="ltr:ml-3 rtl:mr-3">{open ? 'Less' : 'More'}</div>
                                            </Disclosure.Button>

                                            <Disclosure.Panel as="ul" unmount={false} className="mt-1 space-y-1">
                                                <li>
                                                    <button
                                                        type="button"
                                                        className={`flex h-10 w-full items-center rounded-md p-2 font-medium hover:bg-white-dark/10 hover:text-primary dark:hover:bg-[#181F32] dark:hover:text-primary ${
                                                            !isEdit && selectedTab === 'archive' ? 'bg-gray-100 text-primary dark:bg-[#181F32] dark:text-primary' : ''
                                                        }`}
                                                        onClick={() => {
                                                            setSelectedTab('archive');
                                                            tabChanged('archive');
                                                        }}
                                                    >
                                                        <IconArchive className="shrink-0" />
                                                        <div className="ltr:ml-3 rtl:mr-3">Archive</div>
                                                    </button>
                                                </li>
                                                <li>
                                                    <button
                                                        type="button"
                                                        className={`flex h-10 w-full items-center rounded-md p-2 font-medium hover:bg-white-dark/10 hover:text-primary dark:hover:bg-[#181F32] dark:hover:text-primary ${
                                                            !isEdit && selectedTab === 'important' ? 'bg-gray-100 text-primary dark:bg-[#181F32] dark:text-primary' : ''
                                                        }`}
                                                        onClick={() => {
                                                            setSelectedTab('important');
                                                            tabChanged('important');
                                                        }}
                                                    >
                                                        <IconBookmark className="shrink-0" />
                                                        <div className="ltr:ml-3 rtl:mr-3">Important</div>
                                                    </button>
                                                </li>
                                            </Disclosure.Panel>
                                        </>
                                    )}
                                </Disclosure>

                                <div className="h-px border-b border-white-light dark:border-[#1b2e4b]"></div>

                                <button
                                    type="button"
                                    className={`flex h-10 w-full items-center justify-between rounded-md p-2 font-medium hover:bg-white-dark/10 hover:text-primary dark:hover:bg-[#181F32] dark:hover:text-primary`}
                                >
                                    <div className="flex items-center">
                                        <IconVideo className="shrink-0" />
                                        <div className="ltr:ml-3 rtl:mr-3">New meeting</div>
                                    </div>
                                </button>
                                <button
                                    type="button"
                                    className={`flex h-10 w-full items-center justify-between rounded-md p-2 font-medium hover:bg-white-dark/10 hover:text-primary dark:hover:bg-[#181F32] dark:hover:text-primary`}
                                >
                                    <div className="flex items-center">
                                        <IconChartSquare className="shrink-0 rotate-180" />
                                        <div className="ltr:ml-3 rtl:mr-3">Join a meeting</div>
                                    </div>
                                </button>
                                <div className="h-px border-b border-white-light dark:border-[#1b2e4b]"></div>
                            </div>
                        </div>

                        <div className="absolute bottom-0 w-full p-4 ltr:left-0 rtl:right-0">
                            <button
                                type="button"
                                className="group flex w-full items-center justify-between rounded-md p-2 font-medium hover:bg-white-dark/10 hover:text-primary dark:hover:bg-[#181F32] dark:hover:text-primary"
                                onClick={() => setIsShowMailMenu(false)}
                            >
                                <div className="flex items-center">
                                    <IconUserPlus className="shrink-0" />
                                    <div className="ltr:ml-3 rtl:mr-3">Add Account</div>
                                </div>
                                <div className="rounded-md bg-primary-light px-2 py-1 dark:bg-[#060818]">
                                    <IconPlus />
                                </div>
                            </button>
                        </div>
                    </div>
                </div>

                <div className="panel flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden p-0">
                    <div className="mailbox-mobile-chrome shrink-0 xl:hidden">
                        <div className="flex items-center justify-between gap-3 border-b border-[#ebedf2] bg-white px-4 py-3 dark:border-[#191e3a] dark:bg-[#0e1726]">
                            <div className="dropdown">
                                <Dropdown
                                    offset={[0, 8]}
                                    placement={`${isRtl ? 'bottom-end' : 'bottom-start'}`}
                                    btnClassName="flex h-9 w-9 items-center justify-center rounded-md hover:bg-white-dark/10 hover:text-primary"
                                    popperClassName={MAILBOX_DROPDOWN_POPPER_CLASS}
                                    button={<IconMenu />}
                                >
                                    <ul className="w-48 rounded bg-white py-1 font-semibold text-black shadow-md dark:bg-[#1b2e4b] dark:text-white-dark">
                                    <li>
                                        <button type="button" className="w-full px-4 py-2 text-left hover:bg-primary/10 hover:text-primary" onClick={() => showFolder('archive')}>
                                            Archive
                                        </button>
                                    </li>
                                    <li>
                                        <button type="button" className="w-full px-4 py-2 text-left hover:bg-primary/10 hover:text-primary">
                                            New Meeting
                                        </button>
                                    </li>
                                    <li>
                                        <button type="button" className="w-full px-4 py-2 text-left hover:bg-primary/10 hover:text-primary">
                                            Join a Meeting
                                        </button>
                                    </li>
                                </ul>
                                </Dropdown>
                            </div>
                            <button type="button" className="btn btn-primary shrink-0" onClick={() => openMail('add', null)}>
                                New Message
                            </button>
                        </div>
                        <ul className="flex w-full min-w-0 max-w-full flex-nowrap overflow-x-auto overflow-y-hidden overscroll-x-contain border-b border-[#ebedf2] font-semibold dark:border-[#191e3a]">
                            {(
                                [
                                    ['inbox', 'Inbox'],
                                    ['star', 'Marked'],
                                    ['sent_mail', 'Sent'],
                                    ['spam', 'Spam'],
                                    ['draft', 'Drafts'],
                                    ['trash', 'Trash'],
                                ] as const
                            ).map(([id, label]) => {
                                const count = id === 'inbox' ? inboxUnread : id === 'draft' ? mailList.filter((row: any) => row.type === id).length : null;
                                const active = !isEdit && selectedTab === id;
                                return (
                                    <li key={id} className="shrink-0">
                                        <button
                                            type="button"
                                            onClick={() => showFolder(id)}
                                            className={`flex shrink-0 items-center gap-2 whitespace-nowrap border-b border-transparent p-4 hover:border-primary hover:text-primary ${active ? '!border-primary text-primary' : ''}`}
                                        >
                                            {label}
                                            {count !== null && (id !== 'inbox' || count > 0) ? (
                                                <span className="rounded-md bg-primary-light px-2 py-0.5 text-xs font-semibold dark:bg-[#060818]" data-folder-count={id}>
                                                    {count}
                                                </span>
                                            ) : null}
                                        </button>
                                    </li>
                                );
                            })}
                        </ul>
                    </div>
                    {!selectedMail && !isEdit && (
                        <div className="flex min-h-0 min-w-0 max-w-full flex-1 flex-col overflow-hidden">
                            <div className="flex flex-wrap items-center justify-between gap-4 p-4">
                                <div
                                    className="flex min-w-0 w-full max-w-full flex-nowrap items-center gap-2 sm:w-auto sm:gap-3"
                                    data-mailbox-toolbar="list"
                                >
                                    <Tippy content="Select all">
                                        <label className="flex shrink-0 cursor-pointer items-center p-1">
                                            <input
                                                type="checkbox"
                                                className="form-checkbox"
                                                checked={checkAllCheckbox()}
                                                value={ids}
                                                aria-label="Select all"
                                                onChange={() => {
                                                    if (ids.length === filteredMailList.length) {
                                                        setIds([]);
                                                    } else {
                                                        let checkedIds = filteredMailList.map((d: any) => {
                                                            return d.id;
                                                        });
                                                        setIds([...checkedIds]);
                                                    }
                                                }}
                                                onClick={(event) => event.stopPropagation()}
                                            />
                                        </label>
                                    </Tippy>

                                    <Tippy content="Refresh">
                                        <button
                                            type="button"
                                            className="flex shrink-0 items-center p-1 hover:text-primary"
                                            onClick={() => refreshMails()}
                                            aria-label="Refresh"
                                            data-mailbox-toolbar-action="refresh"
                                        >
                                            <IconRefresh className={isRefreshing ? 'animate-spin' : ''} />
                                        </button>
                                    </Tippy>

                                    {selectedTab !== 'trash' && (
                                        <ul className="flex min-w-0 flex-1 flex-nowrap items-center gap-2 sm:flex-none sm:gap-3">
                                            <li className="shrink-0">
                                                <Tippy content="Archive">
                                                    <button
                                                        type="button"
                                                        className="flex items-center p-1 hover:text-primary"
                                                        onClick={setArchive}
                                                        aria-label="Archive"
                                                        data-mailbox-toolbar-action="archive"
                                                    >
                                                        <IconArchive />
                                                    </button>
                                                </Tippy>
                                            </li>
                                            <li className="shrink-0">
                                                <Tippy content="Spam">
                                                    <button
                                                        type="button"
                                                        className="flex items-center p-1 hover:text-primary"
                                                        onClick={setSpam}
                                                        aria-label="Spam"
                                                        data-mailbox-toolbar-action="spam"
                                                    >
                                                        <IconInfoHexagon />
                                                    </button>
                                                </Tippy>
                                            </li>
                                            <li className="shrink-0">
                                                <div className="dropdown" data-mailbox-toolbar-action="group">
                                                    <Dropdown
                                                        offset={[0, 1]}
                                                        placement={`${isRtl ? 'bottom-start' : 'bottom-end'}`}
                                                        btnClassName="hover:text-primary flex items-center p-1"
                                                        ariaLabel="Group"
                                                        popperClassName={MAILBOX_DROPDOWN_POPPER_CLASS}
                                                        button={
                                                            <Tippy content="Group">
                                                                <span className="flex items-center">
                                                                    <IconWheel />
                                                                </span>
                                                            </Tippy>
                                                        }
                                                    >
                                                        <ul className="text-sm font-medium">
                                                            <li>
                                                                <button type="button" className="w-full" onClick={() => setGroup('dispatch')}>
                                                                    <div className="h-2 w-2 shrink-0 rounded-full bg-secondary ltr:mr-3 rtl:ml-3"></div>
                                                                    Dispatch
                                                                </button>
                                                            </li>
                                                            <li>
                                                                <button type="button" className="w-full" onClick={() => setGroup('billing')}>
                                                                    <div className="h-2 w-2 shrink-0 rounded-full bg-warning ltr:mr-3 rtl:ml-3"></div>
                                                                    Billing
                                                                </button>
                                                            </li>
                                                            <li>
                                                                <button type="button" className="w-full" onClick={() => setGroup('safety')}>
                                                                    <div className="h-2 w-2 shrink-0 rounded-full bg-success ltr:mr-3 rtl:ml-3"></div>
                                                                    Safety
                                                                </button>
                                                            </li>
                                                            <li>
                                                                <button type="button" className="w-full" onClick={() => setGroup('maintenance')}>
                                                                    <div className="h-2 w-2 shrink-0 rounded-full bg-danger ltr:mr-3 rtl:ml-3"></div>
                                                                    Maintenance
                                                                </button>
                                                            </li>
                                                        </ul>
                                                    </Dropdown>
                                                </div>
                                            </li>
                                            <li className="shrink-0" data-mailbox-toolbar-action="mark-read">
                                                <Tippy content="Mark as Read">
                                                    <button
                                                        type="button"
                                                        className="flex items-center p-1 hover:text-primary"
                                                        onClick={() => setAction('read')}
                                                        aria-label="Mark as Read"
                                                    >
                                                        <IconMailOpen />
                                                    </button>
                                                </Tippy>
                                            </li>
                                            <li className="shrink-0" data-mailbox-toolbar-action="mark-unread">
                                                <Tippy content="Mark as Unread">
                                                    <button
                                                        type="button"
                                                        className="flex items-center p-1 hover:text-primary"
                                                        onClick={() => setAction('unread')}
                                                        aria-label="Mark as Unread"
                                                    >
                                                        <IconMailDot />
                                                    </button>
                                                </Tippy>
                                            </li>
                                            <li className="shrink-0" data-mailbox-toolbar-action="delete">
                                                <Tippy content="Delete">
                                                    <button
                                                        type="button"
                                                        className="flex items-center p-1 hover:text-danger"
                                                        onClick={() => setAction('trash')}
                                                        aria-label="Delete"
                                                    >
                                                        <IconTrashLines />
                                                    </button>
                                                </Tippy>
                                            </li>
                                        </ul>
                                    )}

                                    {selectedTab === 'trash' && (
                                        <ul className="flex min-w-0 flex-1 flex-nowrap items-center gap-2 sm:flex-none sm:gap-3" data-mailbox-toolbar="trash">
                                            <li className="shrink-0">
                                                <Tippy content="Permanently Delete">
                                                    <button
                                                        type="button"
                                                        className="flex items-center p-1 hover:text-primary"
                                                        onClick={() => setAction('delete')}
                                                        aria-label="Permanently Delete"
                                                    >
                                                        <IconTrash />
                                                    </button>
                                                </Tippy>
                                            </li>
                                            <li className="shrink-0">
                                                <Tippy content="Restore">
                                                    <button
                                                        type="button"
                                                        className="flex items-center p-1 hover:text-primary"
                                                        onClick={() => setAction('restore')}
                                                        aria-label="Restore"
                                                    >
                                                        <IconRestore />
                                                    </button>
                                                </Tippy>
                                            </li>
                                        </ul>
                                    )}
                                </div>

                                <div className="flex w-full items-center justify-between sm:w-auto">
                                    <div className="flex items-center ltr:mr-4 rtl:ml-4">
                                        <div className="group relative">
                                            <input
                                                type="text"
                                                className="peer form-input ltr:pr-8 rtl:pl-8"
                                                placeholder="Search Mail"
                                                value={searchText}
                                                onChange={(e) => setSearchText(e.target.value)}
                                                onKeyUp={() => searchMails()}
                                            />
                                            <div className="absolute top-1/2 -translate-y-1/2 peer-focus:text-primary ltr:right-[11px] rtl:left-[11px]">
                                                <IconSearch />
                                            </div>
                                        </div>
                                    </div>
                                    <div className="flex items-center">
                                        <div className="ltr:mr-4 rtl:ml-4">
                                            <Tippy content="Settings">
                                                <button type="button" className="hover:text-primary">
                                                    <IconSettings />
                                                </button>
                                            </Tippy>
                                        </div>
                                        <div>
                                            <Tippy content="Help">
                                                <button type="button" className="hover:text-primary">
                                                    <IconHelpCircle className="h-6 w-6" />
                                                </button>
                                            </Tippy>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <div className="h-px border-b border-white-light dark:border-[#1b2e4b]"></div>

                            <div className="flex flex-col flex-wrap items-center justify-between px-4 pb-4 md:flex-row xl:w-auto">
                                <div className="mt-4 grid w-full grid-cols-2 gap-2 md:w-auto md:grid-cols-4 md:gap-3">
                                    <button
                                        type="button"
                                        className={`btn btn-outline-secondary flex max-md:w-full max-md:items-center max-md:justify-center max-md:gap-1.5 max-md:whitespace-nowrap ${selectedTab === 'dispatch' ? 'bg-secondary text-white' : ''}`}
                                        onClick={() => {
                                            setSelectedTab('dispatch');
                                            tabChanged('dispatch');
                                        }}
                                    >
                                        <IconUser className="h-5 w-5 shrink-0 max-md:ltr:mr-0 max-md:rtl:ml-0 ltr:mr-2 rtl:ml-2" />
                                        Dispatch
                                    </button>

                                    <button
                                        type="button"
                                        className={`btn btn-outline-warning flex max-md:w-full max-md:items-center max-md:justify-center max-md:gap-1.5 max-md:whitespace-nowrap ${selectedTab === 'billing' ? 'bg-warning text-white' : ''}`}
                                        onClick={() => {
                                            setSelectedTab('billing');
                                            tabChanged('billing');
                                        }}
                                    >
                                        <IconMessage2 className="h-5 w-5 shrink-0 max-md:ltr:mr-0 max-md:rtl:ml-0 ltr:mr-2 rtl:ml-2" />
                                        Billing
                                    </button>

                                    <button
                                        type="button"
                                        className={`btn btn-outline-success flex max-md:w-full max-md:items-center max-md:justify-center max-md:gap-1.5 max-md:whitespace-nowrap ${selectedTab === 'safety' ? 'bg-success text-white' : ''}`}
                                        onClick={() => {
                                            setSelectedTab('safety');
                                            tabChanged('safety');
                                        }}
                                    >
                                        <IconUsers className="h-5 w-5 shrink-0 max-md:ltr:mr-0 max-md:rtl:ml-0 ltr:mr-2 rtl:ml-2" />
                                        Safety
                                    </button>

                                    <button
                                        type="button"
                                        className={`btn btn-outline-danger flex max-md:w-full max-md:items-center max-md:justify-center max-md:gap-1.5 max-md:whitespace-nowrap ${selectedTab === 'maintenance' ? 'bg-danger text-white' : ''}`}
                                        onClick={() => {
                                            setSelectedTab('maintenance');
                                            tabChanged('maintenance');
                                        }}
                                    >
                                        <IconTag className="h-5 w-5 shrink-0 max-md:ltr:mr-0 max-md:rtl:ml-0 ltr:mr-2 rtl:ml-2" />
                                        Maintenance
                                    </button>
                                </div>

                                <div className="mt-4 flex-1 md:flex-auto">
                                    <div className="flex items-center justify-center md:justify-end">
                                        <div className="ltr:mr-3 rtl:ml-3">{pager.startIndex + 1 + '-' + (pager.endIndex + 1) + ' of ' + filteredMailList.length}</div>
                                        <button
                                            type="button"
                                            disabled={pager.currentPage === 1}
                                            className="rounded-md bg-[#f4f4f4] p-1 enabled:hover:bg-primary-light disabled:cursor-not-allowed disabled:opacity-60 ltr:mr-3 rtl:ml-3 dark:bg-white-dark/20 enabled:dark:hover:bg-white-dark/30"
                                            onClick={() => {
                                                pager.currentPage--;
                                                searchMails(false);
                                            }}
                                        >
                                            <IconCaretDown className="h-5 w-5 rotate-90 rtl:-rotate-90" />
                                        </button>
                                        <button
                                            type="button"
                                            disabled={pager.currentPage === pager.totalPages}
                                            className="rounded-md bg-[#f4f4f4] p-1 enabled:hover:bg-primary-light disabled:cursor-not-allowed disabled:opacity-60 dark:bg-white-dark/20 enabled:dark:hover:bg-white-dark/30"
                                            onClick={() => {
                                                pager.currentPage++;
                                                searchMails(false);
                                            }}
                                        >
                                            <IconCaretDown className="h-5 w-5 -rotate-90 rtl:rotate-90" />
                                        </button>
                                    </div>
                                </div>
                            </div>

                            <div className="h-px border-b border-white-light dark:border-[#1b2e4b]"></div>

                            {pagedMails.length ? (
                                <>
                                    <ul
                                        data-mailbox-rows="compact"
                                        className="flex min-h-0 min-w-0 max-w-full flex-1 touch-pan-y flex-col divide-y divide-white-light overflow-x-hidden overflow-y-auto xl:hidden dark:divide-[#1b2e4b]"
                                    >
                                        {pagedMails.map((mail: any) => {
                                            const person = mail.firstName ? mail.firstName + ' ' + mail.lastName : mail.email;
                                            return (
                                                <li key={mail.id} className="min-w-0 max-w-full">
                                                    <MailboxSwipeRow
                                                        rowId={mail.id}
                                                        selectedTab={selectedTab}
                                                        isOpen={openSwipeRowId === mail.id}
                                                        onOpen={setOpenSwipeRowId}
                                                        onClose={closeOpenSwipeRow}
                                                        onArchive={archiveMailRow}
                                                        onDelete={trashMailRow}
                                                        onSelect={() => selectMail(mail)}
                                                    >
                                                    <div className={`flex min-w-0 max-w-full cursor-pointer items-start gap-2 px-3 py-3 ${mailRowClass(Boolean(mail.isUnread))}`}>
                                                        <div className="flex shrink-0 items-center gap-2 pt-0.5">
                                                            <input
                                                                type="checkbox"
                                                                id={`chk-compact-${mail.id}`}
                                                                value={mail.id}
                                                                checked={ids.length ? ids.includes(mail.id) : false}
                                                                onChange={() => handleCheckboxChange(mail.id)}
                                                                onClick={(event) => event.stopPropagation()}
                                                                className="form-checkbox"
                                                            />
                                                            <Tippy content="Star">
                                                                <button
                                                                    type="button"
                                                                    className={`flex items-center enabled:hover:text-warning disabled:opacity-60 ${mail.isStar ? 'text-warning' : ''}`}
                                                                    onClick={(event) => {
                                                                        event.stopPropagation();
                                                                        setStar(mail.id);
                                                                    }}
                                                                    disabled={selectedTab === 'trash'}
                                                                >
                                                                    <IconStar className={mail.isStar ? 'fill-warning' : ''} />
                                                                </button>
                                                            </Tippy>
                                                            <Tippy content="Important">
                                                                <button
                                                                    type="button"
                                                                    className={`flex rotate-90 items-center enabled:hover:text-primary disabled:opacity-60 ${mail.isImportant ? 'text-primary' : ''}`}
                                                                    onClick={(event) => {
                                                                        event.stopPropagation();
                                                                        setImportant(mail.id);
                                                                    }}
                                                                    disabled={selectedTab === 'trash'}
                                                                >
                                                                    <IconBookmark bookmark={false} className={`h-4.5 w-4.5 ${mail.isImportant && 'fill-primary'}`} />
                                                                </button>
                                                            </Tippy>
                                                        </div>
                                                        <div className="min-w-0 flex-1">
                                                            <div className="flex min-w-0 items-baseline gap-2">
                                                                {mail.isUnread ? <span className={MAIL_UNREAD_DOT_CLASS} data-unread-dot="" /> : null}
                                                                <span className={`min-w-0 flex-1 truncate ${mailSenderClass(Boolean(mail.isUnread))}`}>{person}</span>
                                                                <span className="shrink-0 whitespace-nowrap text-xs font-medium">{formatMailboxListTime(mail.date)}</span>
                                                            </div>
                                                            <div className="mt-0.5 flex min-w-0 items-center gap-2">
                                                                {mail.group ? (
                                                                    <span className={`h-2 w-2 shrink-0 rounded-full ${mailLabelDotClass(mail.group)}`} />
                                                                ) : null}
                                                                <p className="min-w-0 flex-1 truncate text-sm font-medium text-white-dark">
                                                                    {isForwardedMailSubject(mail.title) ? (
                                                                        <span className="shrink-0 rounded bg-white-dark/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white-dark ltr:mr-1.5 rtl:ml-1.5">
                                                                            Fwd
                                                                        </span>
                                                                    ) : null}
                                                                    <span className={mailSubjectClass(Boolean(mail.isUnread))}>{mail.title}</span>
                                                                    <span> &minus; {mail.displayDescription}</span>
                                                                </p>
                                                                {mail.attachments ? <IconPaperclip className="shrink-0" /> : null}
                                                            </div>
                                                        </div>
                                                    </div>
                                                    </MailboxSwipeRow>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                    <div data-mailbox-rows="table" className="table-responsive hidden min-h-0 min-w-0 flex-1 overflow-x-auto overflow-y-auto [scrollbar-gutter:stable] xl:block">
                                        <table className="table-hover">
                                            <tbody>
                                                {pagedMails.map((mail: any) => {
                                                    return (
                                                        <tr
                                                            key={mail.id}
                                                            tabIndex={0}
                                                            data-mailbox-desktop-row=""
                                                            className={`mailbox-desktop-row cursor-pointer ${mailRowClass(Boolean(mail.isUnread))}`}
                                                            onClick={() => selectMail(mail)}
                                                            onContextMenu={(event) => openRowContextMenu(event, mail)}
                                                            onKeyDown={(event) => onRowContextMenuKey(event, mail)}
                                                        >
                                                            <td>
                                                                <div className="flex items-center whitespace-nowrap">
                                                                    <div className="ltr:mr-3 rtl:ml-3">
                                                                        {ids.includes(mail.id)}
                                                                        <input
                                                                            type="checkbox"
                                                                            id={`chk-${mail.id}`}
                                                                            value={mail.id}
                                                                            checked={ids.length ? ids.includes(mail.id) : false}
                                                                            onChange={() => handleCheckboxChange(mail.id)}
                                                                            onClick={(event) => event.stopPropagation()}
                                                                            className="form-checkbox"
                                                                        />
                                                                    </div>
                                                                    <div className="ltr:mr-3 rtl:ml-3">
                                                                        <Tippy content="Star">
                                                                            <button
                                                                                type="button"
                                                                                className={`flex items-center enabled:hover:text-warning disabled:opacity-60 ${mail.isStar ? 'text-warning' : ''}`}
                                                                                onClick={(e) => {
                                                                                    e.stopPropagation();
                                                                                    setStar(mail.id);
                                                                                }}
                                                                                disabled={selectedTab === 'trash'}
                                                                            >
                                                                                <IconStar className={mail.isStar ? 'fill-warning' : ''} />
                                                                            </button>
                                                                        </Tippy>
                                                                    </div>
                                                                    <div className="ltr:mr-3 rtl:ml-3">
                                                                        <Tippy content="Important">
                                                                            <button
                                                                                type="button"
                                                                                className={`flex rotate-90 items-center enabled:hover:text-primary disabled:opacity-60 ${
                                                                                    mail.isImportant ? 'text-primary' : ''
                                                                                }`}
                                                                                onClick={(e) => {
                                                                                    e.stopPropagation();
                                                                                    setImportant(mail.id);
                                                                                }}
                                                                                disabled={selectedTab === 'trash'}
                                                                            >
                                                                                <IconBookmark bookmark={false} className={`h-4.5 w-4.5 ${mail.isImportant && 'fill-primary'}`} />
                                                                            </button>
                                                                        </Tippy>
                                                                    </div>
                                                                    {mail.isUnread ? <span className={`${MAIL_UNREAD_DOT_CLASS} ltr:mr-2 rtl:ml-2`} data-unread-dot="" /> : null}
                                                                    <div className={`whitespace-nowrap ${mailSenderClass(Boolean(mail.isUnread))}`}>
                                                                        {mail.firstName ? mail.firstName + ' ' + mail.lastName : mail.email}
                                                                    </div>
                                                                </div>
                                                            </td>
                                                            <td>
                                                                <div className="line-clamp-1 min-w-0 overflow-hidden font-medium text-white-dark">
                                                                    <span className={mailSubjectClass(Boolean(mail.isUnread))}>
                                                                        {isForwardedMailSubject(mail.title) ? (
                                                                            <span className="rounded bg-white-dark/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ltr:mr-1.5 rtl:ml-1.5">
                                                                                Fwd
                                                                            </span>
                                                                        ) : null}
                                                                        <span>{mail.title}</span> &minus;
                                                                        <span> {mail.displayDescription}</span>
                                                                    </span>
                                                                </div>
                                                            </td>
                                                            <td>
                                                                <div className="flex items-center">
                                                                    <div className={`h-2 w-2 shrink-0 rounded-full ${mailLabelDotClass(mail.group)}`}></div>
                                                                    {mail.attachments && (
                                                                        <div className="ltr:ml-4 rtl:mr-4">
                                                                            <IconPaperclip />
                                                                        </div>
                                                                    )}
                                                                </div>
                                                            </td>
                                                            <td className="whitespace-nowrap font-medium ltr:text-right rtl:text-left">
                                                                <div className="flex items-center justify-end gap-2">
                                                                    {selectedTab !== 'trash' ? (
                                                                        <div className="mailbox-row-quick-actions" onClick={(event) => event.stopPropagation()}>
                                                                            {desktopRowShowsArchive ? (
                                                                                <Tippy content="Archive">
                                                                                    <button
                                                                                        type="button"
                                                                                        className="mailbox-row-quick-btn mailbox-row-quick-btn-archive"
                                                                                        aria-label="Archive"
                                                                                        data-mailbox-row-action="archive"
                                                                                        onClick={() => archiveMailRow(mail.id)}
                                                                                    >
                                                                                        <IconArchive className="h-4 w-4" />
                                                                                    </button>
                                                                                </Tippy>
                                                                            ) : null}
                                                                            <Tippy content="Delete">
                                                                                <button
                                                                                    type="button"
                                                                                    className="mailbox-row-quick-btn mailbox-row-quick-btn-delete"
                                                                                    aria-label="Delete"
                                                                                    data-mailbox-row-action="delete"
                                                                                    onClick={() => trashMailRow(mail.id)}
                                                                                >
                                                                                    <IconTrashLines className="h-4 w-4" />
                                                                                </button>
                                                                            </Tippy>
                                                                        </div>
                                                                    ) : null}
                                                                    <span>{formatMailboxListTime(mail.date)}</span>
                                                                </div>
                                                            </td>
                                                        </tr>
                                                    );
                                                })}
                                            </tbody>
                                        </table>
                                    </div>
                                </>
                            ) : !mailboxReady ? (
                                <MailboxRowsSkeleton />
                            ) : (
                                <div className="grid h-full min-h-[300px] place-content-center text-lg font-semibold">No data available</div>
                            )}
                        </div>
                    )}

                    {selectedMail && !isEdit && (
                        <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto [scrollbar-gutter:stable]">
                            <div className="flex flex-wrap items-center justify-between p-4">
                                <div className="flex items-center">
                                    <button type="button" className="hover:text-primary ltr:mr-2 rtl:ml-2" onClick={() => leaveOpenedMail()}>
                                        <IconArrowLeft className="h-5 w-5 rotate-180" />
                                    </button>
                                    <h4 className="text-base font-medium ltr:mr-2 rtl:ml-2 md:text-lg">{selectedMail.title}</h4>
                                    {isForwardedMailSubject(selectedMail.title) ? (
                                        <span className="badge badge-outline-secondary hover:top-0 ltr:mr-2 rtl:ml-2">Forwarded</span>
                                    ) : null}
                                    <div className="badge bg-info hover:top-0">{selectedMail.type}</div>
                                </div>
                                <div className="flex items-center gap-3">
                                    <Tippy content="Print">
                                        <button type="button" className="hover:text-primary" onClick={() => printOpenedMail()} aria-label="Print">
                                            <IconPrinter />
                                        </button>
                                    </Tippy>
                                    {isOpenedMailInTrash(selectedTab, selectedMail.type) ? (
                                        <>
                                            <Tippy content="Restore">
                                                <button
                                                    type="button"
                                                    className="hover:text-primary"
                                                    onClick={() => restoreOpenedMail()}
                                                    aria-label="Restore"
                                                >
                                                    <IconRestore />
                                                </button>
                                            </Tippy>
                                            <Tippy content="Permanently Delete">
                                                <button
                                                    type="button"
                                                    className="hover:text-primary"
                                                    onClick={() => permanentlyDeleteOpenedMail()}
                                                    aria-label="Permanently Delete"
                                                >
                                                    <IconTrash />
                                                </button>
                                            </Tippy>
                                        </>
                                    ) : (
                                        <Tippy content="Delete">
                                            <button type="button" className="hover:text-danger" onClick={() => trashOpenedMail()} aria-label="Delete">
                                                <IconTrashLines />
                                            </button>
                                        </Tippy>
                                    )}
                                </div>
                            </div>
                            <div className="h-px border-b border-white-light dark:border-[#1b2e4b]"></div>
                            <div className="relative p-4">
                                <div className="flex flex-wrap">
                                    <div className="relative flex-shrink-0 ltr:mr-2 rtl:ml-2">
                                        {selectedMail.path ? (
                                            <img
                                                src={selectedMail.avatarUrl || `/assets/images/${selectedMail.path || 'profile-1.jpeg'}`}
                                                className="h-12 w-12 rounded-full object-cover"
                                                alt="avatar"
                                            />
                                        ) : (
                                            <div className="rounded-full border border-gray-300 p-3 dark:border-gray-800">
                                                <IconUser className="h-5 w-5" />
                                            </div>
                                        )}
                                        <OnlineStatusDot userId={selectedMail.personId} size="md" />
                                    </div>
                                    <div className="min-w-0 flex-1 ltr:mr-2 rtl:ml-2">
                                        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
                                            <div className="min-w-0 max-w-full truncate text-lg">
                                                {selectedMail.firstName ? selectedMail.firstName + ' ' + selectedMail.lastName : selectedMail.email}
                                            </div>
                                            {selectedMail.group && (
                                                <div className="ltr:mr-4 rtl:ml-4">
                                                    <Tippy content={selectedMail.group} className="capitalize">
                                                        <div className={`h-2 w-2 shrink-0 rounded-full ${mailLabelDotClass(selectedMail.group)}`}></div>
                                                    </Tippy>
                                                </div>
                                            )}
                                            <div className="text-white-dark">{formatMailboxRelativeTime(selectedMail.date)}</div>
                                        </div>
                                        <div className="flex items-center text-white-dark">
                                            <div className="ltr:mr-1 rtl:ml-1">{selectedMail.type === 'sent_mail' ? selectedMail.email : 'to me'}</div>
                                            <div className="dropdown">
                                                <Dropdown
                                                    offset={[0, 5]}
                                                    placement={`${isRtl ? 'bottom-end' : 'bottom-start'}`}
                                                    btnClassName="hover:text-primary flex items-center"
                                                    popperClassName={MAILBOX_DROPDOWN_POPPER_CLASS}
                                                    button={<IconCaretDown className="h-5 w-5" />}
                                                >
                                                    <ul className="sm:w-56">
                                                        <li>
                                                            <div className="flex items-center px-4 py-2">
                                                                <div className="w-1/4 text-white-dark ltr:mr-2 rtl:ml-2">From:</div>
                                                                <div className="flex-1 truncate">
                                                                    {openedMailHeaderAddresses(viewer.email || defaultParams.from, selectedMail).from}
                                                                </div>
                                                            </div>
                                                        </li>
                                                        <li>
                                                            <div className="flex items-center px-4 py-2">
                                                                <div className="w-1/4 text-white-dark ltr:mr-2 rtl:ml-2">To:</div>
                                                                <div className="flex-1 truncate">
                                                                    {openedMailHeaderAddresses(viewer.email || defaultParams.from, selectedMail).to}
                                                                </div>
                                                            </div>
                                                        </li>
                                                        <li>
                                                            <div className="flex items-center px-4 py-2">
                                                                <div className="w-1/4 text-white-dark ltr:mr-2 rtl:ml-2">Date:</div>
                                                                <div className="min-w-0 flex-1 break-words">{formatMailboxOpenedStamp(selectedMail.date)}</div>
                                                            </div>
                                                        </li>
                                                        <li>
                                                            <div className="flex items-center px-4 py-2">
                                                                <div className="w-1/4 text-white-dark ltr:mr-2 rtl:ml-2">Subject:</div>
                                                                <div className="flex-1">{selectedMail.title}</div>
                                                            </div>
                                                        </li>
                                                    </ul>
                                                </Dropdown>
                                            </div>
                                        </div>
                                    </div>

                                    <div>
                                        <div className="flex items-center justify-center space-x-3 rtl:space-x-reverse">
                                            <Tippy content="Star">
                                                <button
                                                    type="button"
                                                    className={`enabled:hover:text-warning disabled:opacity-60 ${selectedMail.isStar ? 'text-warning' : ''}`}
                                                    onClick={() => setStar(selectedMail.id)}
                                                    disabled={selectedTab === 'trash'}
                                                >
                                                    <IconStar className={selectedMail.isStar ? 'fill-warning' : ''} />
                                                </button>
                                            </Tippy>
                                            <Tippy content="Important">
                                                <button
                                                    type="button"
                                                    className={`enabled:hover:text-primary disabled:opacity-60 ${selectedMail.isImportant ? 'text-primary' : ''}`}
                                                    onClick={() => setImportant(selectedMail.id)}
                                                    disabled={selectedTab === 'trash'}
                                                >
                                                    <IconBookmark bookmark={false} className={`h-4.5 w-4.5 rotate-90 ${selectedMail.isImportant && 'fill-primary'}`} />
                                                </button>
                                            </Tippy>
                                            <Tippy content="Reply">
                                                <button type="button" className="hover:text-info" onClick={() => openMail('reply', selectedMail)}>
                                                    <IconArrowBackward className="rtl:hidden" />
                                                    <IconArrowForward className="ltr:hidden" />
                                                </button>
                                            </Tippy>
                                            <Tippy content="Reply All">
                                                <button type="button" className="hover:text-info" onClick={() => openMail('reply_all', selectedMail)}>
                                                    <IconUsers className="h-5 w-5" />
                                                </button>
                                            </Tippy>
                                            <Tippy content="Forward">
                                                <button type="button" className="hover:text-info" onClick={() => openMail('forward', selectedMail)}>
                                                    <IconArrowBackward className="ltr:hidden" />
                                                    <IconArrowForward className="rtl:hidden" />
                                                </button>
                                            </Tippy>
                                        </div>
                                    </div>
                                </div>

                                <div
                                    className="mailbox-body prose mt-8 max-w-full prose-p:text-sm prose-img:m-0 prose-img:inline-block dark:prose-p:text-white md:prose-p:text-sm"
                                    dangerouslySetInnerHTML={{ __html: selectedMail.description }}
                                ></div>
                                <p className="mt-4">Best Regards,</p>
                                <p>{selectedMail.firstName + ' ' + selectedMail.lastName}</p>

                                {selectedMail.attachments && (
                                    <div className="mt-8">
                                        <div className="mb-4 text-base">Attachments</div>
                                        <div className="h-px border-b border-white-light dark:border-[#1b2e4b]"></div>
                                        <div className="mt-6 flex flex-wrap items-center">
                                            {selectedMail.attachments.map((attachment: any, i: number) => {
                                                return (
                                                    <button
                                                        key={i}
                                                        type="button"
                                                        className="group relative mb-4 flex items-center rounded-md border border-white-light px-4 py-2.5 transition-all duration-300 hover:border-primary hover:text-primary ltr:mr-4 rtl:ml-4 dark:border-[#1b2e4b]"
                                                        onClick={() => {
                                                            if (attachment.url) {
                                                                window.open(attachment.url, '_blank', 'noopener,noreferrer');
                                                            }
                                                        }}
                                                    >
                                                        {attachment.type === 'image' && <IconGallery />}
                                                        {attachment.type === 'folder' && <IconFolder />}
                                                        {attachment.type === 'zip' && <IconZipFile />}
                                                        {attachment.type !== 'zip' && attachment.type !== 'image' && attachment.type !== 'folder' && <IconTxtFile className="h-5 w-5" />}

                                                        <div className="ltr:ml-3 rtl:mr-3">
                                                            <p className="text-xs font-semibold text-primary">{attachment.name}</p>
                                                            <p className="text-[11px] text-gray-400 dark:text-gray-600">{attachment.size}</p>
                                                        </div>
                                                        <div className="absolute top-0 z-[5] hidden h-full w-full rounded-md bg-dark-light/40 group-hover:block ltr:left-0 rtl:right-0"></div>
                                                        <div className="btn btn-primary absolute left-1/2 top-1/2 z-10 hidden -translate-x-1/2 -translate-y-1/2 rounded-full p-1 group-hover:block">
                                                            <IconDownload className="h-4.5 w-4.5" />
                                                        </div>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {isEdit && (
                        <div className="relative min-h-0 flex-1 overflow-x-hidden overflow-y-auto [scrollbar-gutter:stable]">
                            <div className="flex items-center px-6 py-4">
                                <h4 className="text-lg font-medium text-gray-600 dark:text-gray-400">Message</h4>
                            </div>
                            <div className="h-px bg-gradient-to-l from-indigo-900/20 via-black to-indigo-900/20 opacity-[0.1] dark:via-white"></div>
                            <form key={composeKey} className="grid gap-6 p-6">
                                <MailRecipientPicker
                                    id="to"
                                    mode="single"
                                    placeholder="Select recipient..."
                                    selectedIds={params.toUserId ? [params.toUserId] : mailboxIdsFromEmails(params.to || '', directory)}
                                    teammates={directory}
                                    excludeIds={[viewer.userId, ...(Array.isArray(params.ccUserIds) ? params.ccUserIds : [])]}
                                    onChange={(ids) => {
                                        const toUserId = ids[0] ?? null;
                                        setParams((current: any) => {
                                            const ccUserIds = (Array.isArray(current.ccUserIds) ? current.ccUserIds : mailboxIdsFromEmails(current.cc || '', directory)).filter((userId: string) => userId !== toUserId);
                                            return {
                                                ...current,
                                                toUserId,
                                                to: mailboxEmailsForIds(toUserId ? [toUserId] : [], directory),
                                                ccUserIds,
                                                cc: mailboxEmailsForIds(ccUserIds, directory),
                                            };
                                        });
                                    }}
                                />
                                <MailRecipientPicker
                                    id="cc"
                                    mode="multiple"
                                    placeholder="Add Cc..."
                                    selectedIds={Array.isArray(params.ccUserIds) ? params.ccUserIds : mailboxIdsFromEmails(params.cc || '', directory)}
                                    teammates={directory}
                                    excludeIds={[viewer.userId, params.toUserId].filter(Boolean)}
                                    onChange={(ids) =>
                                        setParams((current: any) => ({
                                            ...current,
                                            ccUserIds: ids,
                                            cc: mailboxEmailsForIds(ids, directory),
                                        }))
                                    }
                                />

                                <div>
                                    <input id="title" type="text" className="form-input" placeholder="Enter Subject" value={params.title || ''} onChange={changeValue} />
                                </div>

                                <div className="mailbox-compose h-fit">
                                    <ReactQuill
                                        key={composeKey}
                                        theme="snow"
                                        value={params.description || ''}
                                        onChange={(content, _delta, source, editor) => {
                                            if (source !== 'user') {
                                                return;
                                            }
                                            const displayDescription = editor.getText();
                                            setParams((current: any) => (current.description === content ? current : { ...current, description: content, displayDescription }));
                                        }}
                                    />
                                </div>

                                <MailboxComposeAttachmentList
                                    pendingAttachments={pendingAttachments}
                                    fileInputRef={composeFileInputRef}
                                    attachDisabled={composeSubmitting !== null}
                                    onPickFiles={(picked) => uploadComposeFiles(normalizeComposeFiles(picked))}
                                    onRemove={removeComposeAttachment}
                                    resolveChipKind={resolveComposeChipKind}
                                />
                                <div className="mailbox-compose-footer mt-8 flex flex-col gap-4 border-t border-white-light pt-4 dark:border-[#1b2e4b] sm:flex-row sm:flex-wrap sm:items-center">
                                    <MailboxComposeAttachFooter
                                        pendingAttachments={pendingAttachments}
                                        fileInputRef={composeFileInputRef}
                                        attachDisabled={composeSubmitting !== null}
                                        sendBlocked={composeAttachmentsUploading}
                                        onPickFiles={(picked) => uploadComposeFiles(normalizeComposeFiles(picked))}
                                        onRemove={removeComposeAttachment}
                                        resolveChipKind={resolveComposeChipKind}
                                    />
                                    <div className="flex flex-wrap items-center gap-3 ltr:sm:ml-auto rtl:sm:mr-auto">
                                        <button type="button" className="btn btn-outline-danger" onClick={closeMsgPopUp} disabled={composeSubmitting !== null}>
                                            Close
                                        </button>
                                        <button type="button" className="btn btn-success flex items-center gap-2" onClick={() => saveMail('save')} disabled={composeSubmitting !== null}>
                                            {composeSubmitting === 'save' ? <IconRefresh className="h-5 w-5 animate-spin" /> : null}
                                            Save
                                        </button>
                                        <button
                                            type="button"
                                            className="btn btn-primary flex items-center gap-2"
                                            data-mailbox-compose-send=""
                                            onClick={() => saveMail('send')}
                                            disabled={composeSubmitting !== null || composeAttachmentsUploading}
                                        >
                                            {composeSubmitting === 'send' ? <IconRefresh className="h-5 w-5 animate-spin" /> : null}
                                            Send
                                        </button>
                                    </div>
                                </div>
                            </form>
                        </div>
                    )}
                </div>
            </div>
            <MailboxRowContextMenu
                menu={rowContextMenu}
                selectedTab={selectedTab}
                onClose={() => setRowContextMenu(null)}
                onArchive={archiveMailRow}
                onToggleRead={toggleReadMailRow}
                onDelete={trashMailRow}
            />
        </div>
    );
};

export default ComponentsAppsMailbox;
