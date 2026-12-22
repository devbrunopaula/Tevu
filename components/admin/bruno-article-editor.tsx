'use client';

import { TevuLoader } from '@/components/elements/tevu-loader';
import IconX from '@/components/icon/icon-x';
import { BRUNO_ARTICLE_CATEGORIES } from '@/lib/assistant/config';
import { htmlToMarkdown, markdownToHtml } from '@/lib/assistant/markup';
import { Dialog, DialogPanel, DialogTitle, Transition, TransitionChild } from '@headlessui/react';
import { Fragment, useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react';

export type BrunoEditorDraft = {
    id?: string;
    title: string;
    category: string;
    content: string;
    attachmentName?: string | null;
    status: 'published' | 'draft';
    resolveQuestion?: string | null;
};

export default function BrunoArticleEditor({
    open,
    draft,
    pending,
    error,
    onClose,
    onSave,
}: {
    open: boolean;
    draft: BrunoEditorDraft | null;
    pending: boolean;
    error: string | null;
    onClose: () => void;
    onSave: (draft: BrunoEditorDraft) => void;
}) {
    const editor = useRef<HTMLDivElement>(null);
    const fileInput = useRef<HTMLInputElement>(null);
    const [title, setTitle] = useState('');
    const [category, setCategory] = useState<string>(BRUNO_ARTICLE_CATEGORIES[0]);
    const [status, setStatus] = useState<'published' | 'draft'>('published');
    const [attachmentName, setAttachmentName] = useState<string | null>(null);
    const [extracting, setExtracting] = useState(false);
    const [extractError, setExtractError] = useState<string | null>(null);

    useEffect(() => {
        if (!open) {
            return;
        }
        setTitle(draft?.title ?? '');
        setCategory(draft?.category && draft.category.trim() ? draft.category : BRUNO_ARTICLE_CATEGORIES[0]);
        setStatus(draft?.status ?? 'published');
        setAttachmentName(draft?.attachmentName ?? null);
        setExtractError(null);
        const html = markdownToHtml(draft?.content ?? '');
        requestAnimationFrame(() => {
            if (editor.current) {
                editor.current.innerHTML = html || '<p></p>';
            }
        });
    }, [open, draft]);

    const currentDraft = (): BrunoEditorDraft => ({
        id: draft?.id,
        title,
        category,
        content: htmlToMarkdown(editor.current?.innerHTML ?? ''),
        attachmentName,
        status,
        resolveQuestion: draft?.resolveQuestion ?? null,
    });

    const command = (cmd: string, value?: string) => {
        editor.current?.focus();
        document.execCommand(cmd, false, value);
    };

    const insertLink = () => {
        const href = window.prompt('Link address');
        if (href) {
            command('createLink', href);
        }
    };

    const ingestFile = async (file: File) => {
        setExtractError(null);
        const name = file.name || 'guide';
        const lower = name.toLowerCase();
        if (lower.endsWith('.txt') || lower.endsWith('.md')) {
            const text = (await file.text()).trim().slice(0, 20000);
            if (!text) {
                setExtractError('That file did not contain readable text.');
                return;
            }
            setAttachmentName(name);
            if (editor.current) {
                editor.current.innerHTML = markdownToHtml(text);
            }
            if (!title.trim()) {
                setTitle(name.replace(/\.(txt|md)$/i, '').replace(/[-_]/g, ' '));
            }
            return;
        }
        setExtracting(true);
        try {
            const body = new FormData();
            body.append('file', file);
            const response = await fetch('/api/admin/bruno/extract', { method: 'POST', body });
            const payload = (await response.json()) as { data?: { text: string; name: string }; error?: { message?: string } };
            if (!response.ok || !payload.data) {
                setExtractError(payload.error?.message ?? 'That guide could not be read.');
                return;
            }
            setAttachmentName(payload.data.name);
            if (editor.current) {
                editor.current.innerHTML = markdownToHtml(payload.data.text);
            }
            if (!title.trim()) {
                setTitle(payload.data.name.replace(/\.pdf$/i, '').replace(/[-_]/g, ' '));
            }
        } catch {
            setExtractError('That guide could not be read.');
        } finally {
            setExtracting(false);
        }
    };

    const onDrop = (event: DragEvent<HTMLLabelElement>) => {
        event.preventDefault();
        const file = event.dataTransfer.files[0];
        if (file) {
            void ingestFile(file);
        }
    };

    const submit = (nextStatus: 'published' | 'draft') => {
        onSave({ ...currentDraft(), status: nextStatus });
    };

    const heading = draft?.id ? 'Edit Help Article' : draft?.resolveQuestion ? 'Add Answer' : 'Add Help Article';

    return (
        <Transition appear show={open} as={Fragment}>
            <Dialog as="div" open={open} onClose={onClose} className="relative z-[999]">
                <TransitionChild as={Fragment} enter="ease-out duration-200" enterFrom="opacity-0" enterTo="opacity-100" leave="ease-in duration-150" leaveFrom="opacity-100" leaveTo="opacity-0">
                    <div className="fixed inset-0 bg-[#060818]/60" />
                </TransitionChild>
                <div className="fixed inset-0 overflow-y-auto">
                    <div className="flex min-h-full items-start justify-center px-4 py-8 sm:items-center">
                        <TransitionChild as={Fragment} enter="ease-out duration-200" enterFrom="opacity-0 scale-95" enterTo="opacity-100 scale-100" leave="ease-in duration-150" leaveFrom="opacity-100 scale-100" leaveTo="opacity-0 scale-95">
                            <DialogPanel className="relative flex max-h-[calc(100vh-2rem)] w-full max-w-[680px] flex-col overflow-hidden rounded-lg bg-white text-black shadow-[0_10px_40px_0_#05081740] dark:bg-[#0e1726] dark:text-white-dark">
                                <div className="flex items-center justify-between px-6 py-[18px]">
                                    <DialogTitle className="text-lg font-bold text-[#0e1726] dark:text-white-light">{heading}</DialogTitle>
                                    <button type="button" className="text-[#888ea8] hover:text-[#0e1726]" onClick={onClose} aria-label="Close">
                                        <IconX className="h-5 w-5" />
                                    </button>
                                </div>
                                <div className="h-px bg-[#e0e6ed] dark:bg-[#191e3a]" />
                                <form
                                    className="flex min-h-0 flex-1 flex-col overflow-y-auto px-6 pb-5 pt-4"
                                    onSubmit={(event: FormEvent) => {
                                        event.preventDefault();
                                        submit('published');
                                    }}
                                >
                                    <label className="text-[13px] font-semibold text-[#0e1726] dark:text-white-light" htmlFor="bruno-article-title">
                                        Article Title
                                    </label>
                                    <input
                                        id="bruno-article-title"
                                        className="form-input mt-1.5 h-10"
                                        value={title}
                                        maxLength={160}
                                        onChange={(event) => setTitle(event.target.value)}
                                        required
                                    />

                                    <div className="mt-4 grid gap-4 sm:grid-cols-[1fr_180px]">
                                        <div>
                                            <label className="text-[13px] font-semibold text-[#0e1726] dark:text-white-light" htmlFor="bruno-article-category">
                                                Category
                                            </label>
                                            <select id="bruno-article-category" className="form-select mt-1.5 h-10" value={category} onChange={(event) => setCategory(event.target.value)}>
                                                {BRUNO_ARTICLE_CATEGORIES.map((item) => (
                                                    <option key={item} value={item}>
                                                        {item}
                                                    </option>
                                                ))}
                                                {category && !(BRUNO_ARTICLE_CATEGORIES as readonly string[]).includes(category) ? <option value={category}>{category}</option> : null}
                                            </select>
                                        </div>
                                        <div>
                                            <p className="text-[13px] font-semibold text-[#0e1726] dark:text-white-light">Status</p>
                                            <label className="mt-2.5 inline-flex cursor-pointer items-center gap-2.5">
                                                <input type="checkbox" className="peer sr-only" checked={status === 'published'} onChange={(event) => setStatus(event.target.checked ? 'published' : 'draft')} />
                                                <span className="relative h-[22px] w-10 rounded-full bg-[#ebedf2] before:absolute before:left-0.5 before:top-0.5 before:h-[18px] before:w-[18px] before:rounded-full before:bg-white before:transition-all peer-checked:bg-primary peer-checked:before:left-[18px] dark:bg-dark" />
                                                <span className={`text-sm font-semibold ${status === 'published' ? 'text-success' : 'text-warning'}`}>{status === 'published' ? 'Published' : 'Draft'}</span>
                                            </label>
                                        </div>
                                    </div>

                                    <p className="mt-4 text-[13px] font-semibold text-[#0e1726] dark:text-white-light">Import Guide (Optional)</p>
                                    <label
                                        className="mt-1.5 flex h-14 cursor-pointer items-center justify-center gap-2 rounded-[6px] border border-dashed border-[#b9c3f5] bg-[#f9fafb] text-[13px] font-semibold text-primary dark:bg-[#0e1726]"
                                        onDragOver={(event) => event.preventDefault()}
                                        onDrop={onDrop}
                                    >
                                        <UploadGlyph />
                                        {extracting ? 'Reading guide…' : attachmentName ? `Imported ${attachmentName}` : 'Upload a PDF or text guide to auto-fill this article'}
                                        <input
                                            ref={fileInput}
                                            type="file"
                                            className="hidden"
                                            accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown"
                                            onChange={(event) => {
                                                const file = event.target.files?.[0];
                                                if (file) {
                                                    void ingestFile(file);
                                                }
                                                event.target.value = '';
                                            }}
                                        />
                                    </label>
                                    {extractError ? <p className="mt-1 text-sm text-danger">{extractError}</p> : null}

                                    <p className="mt-4 text-[13px] font-semibold text-[#0e1726] dark:text-white-light">Article Content</p>
                                    <div className="mt-1.5 overflow-hidden rounded-[6px] border border-[#e0e6ed] dark:border-[#191e3a]">
                                        <div className="flex h-[42px] items-center gap-1.5 bg-[#f6f8fa] px-2 dark:bg-[#1a2941]">
                                            <ToolbarButton label="B" className="w-[30px] font-extrabold" onClick={() => command('bold')} />
                                            <ToolbarButton label="I" className="w-[30px] italic" onClick={() => command('italic')} />
                                            <span className="mx-0.5 h-5 w-px bg-[#e0e6ed]" />
                                            <ToolbarButton label="H2" className="w-9 text-[13px] font-bold" onClick={() => command('formatBlock', 'h2')} />
                                            <span className="mx-0.5 h-5 w-px bg-[#e0e6ed]" />
                                            <ToolbarButton label="• List" className="w-[50px] text-[13px]" onClick={() => command('insertUnorderedList')} />
                                            <ToolbarButton label="1. List" className="w-[54px] text-[13px]" onClick={() => command('insertOrderedList')} />
                                            <ToolbarButton label="Link" className="w-[43px] text-[13px]" onClick={insertLink} />
                                        </div>
                                        <div
                                            ref={editor}
                                            className="bruno-article-editor min-h-[300px] max-h-[350px] overflow-y-auto px-[15px] py-3 text-sm text-[#3b3f5c] outline-none dark:text-white-light"
                                            contentEditable
                                            role="textbox"
                                            aria-label="Article Content"
                                            data-testid="bruno-article-content"
                                            suppressContentEditableWarning
                                        />
                                    </div>

                                    {error ? <p className="mt-3 text-sm text-danger">{error}</p> : null}
                                </form>
                                <div className="flex h-[71px] items-center justify-between border-t border-[#e0e6ed] bg-[#f9fafb] px-6 dark:border-[#191e3a] dark:bg-[#0e1726]">
                                    <button type="button" className="text-sm font-semibold text-[#888ea8]" onClick={onClose} disabled={pending}>
                                        Cancel
                                    </button>
                                    <div className="flex gap-3">
                                        <button
                                            type="button"
                                            className="btn h-[38px] min-w-[110px] whitespace-nowrap border border-[#e0e6ed] bg-white px-4 py-0 text-[#3b3f5c] shadow-none dark:border-[#1b2e4b] dark:bg-[#121e32] dark:text-[#e0e6ed]"
                                            disabled={pending}
                                            onClick={() => submit('draft')}
                                        >
                                            Save Draft
                                        </button>
                                        <button type="button" className="btn btn-primary h-[38px] min-w-[160px] whitespace-nowrap py-0 shadow-[0_6px_12px_0_#4361ee59]" disabled={pending || extracting} onClick={() => submit('published')}>
                                            {pending ? <TevuLoader size="sm" centered={false} label="Saving article" /> : 'Publish to Bruno'}
                                        </button>
                                    </div>
                                </div>
                            </DialogPanel>
                        </TransitionChild>
                    </div>
                </div>
            </Dialog>
        </Transition>
    );
}

function ToolbarButton({ label, className, onClick }: { label: string; className?: string; onClick: () => void }) {
    return (
        <button
            type="button"
            className={`h-7 rounded border border-[#e0e6ed] bg-white text-[14px] font-semibold text-[#3b3f5c] dark:border-[#1b2e4b] dark:bg-[#121e32] dark:text-[#e0e6ed] ${className ?? ''}`}
            onClick={onClick}
        >
            {label}
        </button>
    );
}

function UploadGlyph() {
    return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M12 16V4m0 0 4 4M12 4 8 8" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M4 16.5V18a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-1.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
        </svg>
    );
}
