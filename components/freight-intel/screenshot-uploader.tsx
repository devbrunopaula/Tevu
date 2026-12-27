'use client';

import IconCamera from '@/components/icon/icon-camera';
import { filledScanFields, mergeScanResults, SCAN_MAX_SCREENSHOTS, type ScanFields } from '@/lib/freight-intel/scan-merge';
import { useEffect, useRef, useState } from 'react';

type ShotStatus = 'queued' | 'uploading' | 'scanning' | 'done' | 'failed';

type Shot = {
    id: string;
    file: File;
    previewUrl: string;
    status: ShotStatus;
    error?: string;
    result?: ScanFields;
};

type ScreenshotUploaderProps = {
    onMerged: (result: ScanFields, filledCount: number, screenshotCount: number) => void;
    prominent?: boolean;
    resetKey?: number;
};

const STATUS_LABEL: Record<ShotStatus, string> = {
    queued: 'Queued',
    uploading: 'Uploading',
    scanning: 'Scanning',
    done: 'Done',
    failed: 'Failed',
};

const STATUS_CLASS: Record<ShotStatus, string> = {
    queued: 'bg-[#e2e8f0] text-[#475569] dark:bg-[#1b2e4b] dark:text-[#cbd5e1]',
    uploading: 'bg-[#dbeafe] text-[#1d4ed8] dark:bg-[#1e3a5f] dark:text-[#93c5fd]',
    scanning: 'bg-[#fef3c7] text-[#b45309] dark:bg-[#451a03] dark:text-[#fde68a]',
    done: 'bg-[#dcfce7] text-[#15803d] dark:bg-[#052e16] dark:text-[#86efac]',
    failed: 'bg-[#fee2e2] text-[#b91c1c] dark:bg-[#450a0a] dark:text-[#fecaca]',
};

async function fileToBase64(file: File): Promise<string> {
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    let binary = '';
    bytes.forEach((value) => {
        binary += String.fromCharCode(value);
    });
    return btoa(binary);
}

function mimeFor(file: File): string {
    if (file.type === 'image/png' || file.type === 'image/webp' || file.type === 'image/jpeg') return file.type;
    if (file.name.toLowerCase().endsWith('.png')) return 'image/png';
    if (file.name.toLowerCase().endsWith('.webp')) return 'image/webp';
    return 'image/jpeg';
}

export function ScreenshotUploader({ onMerged, prominent = false, resetKey = 0 }: ScreenshotUploaderProps) {
    const inputRef = useRef<HTMLInputElement | null>(null);
    const shotsRef = useRef<Shot[]>([]);
    const [shots, setShots] = useState<Shot[]>([]);
    const [dragOver, setDragOver] = useState(false);
    const [busy, setBusy] = useState(false);
    const [step, setStep] = useState('');
    const [progress, setProgress] = useState(0);
    const [error, setError] = useState<string | null>(null);
    const [doneLabel, setDoneLabel] = useState<string | null>(null);

    useEffect(() => {
        shotsRef.current = shots;
    }, [shots]);
    useEffect(() => {
        if (resetKey === 0) return;
        setShots((current) => {
            current.forEach((shot) => URL.revokeObjectURL(shot.previewUrl));
            shotsRef.current = [];
            return [];
        });
        setBusy(false);
        setStep('');
        setProgress(0);
        setError(null);
        setDoneLabel(null);
    }, [resetKey]);

    function updateShot(id: string, patch: Partial<Shot>) {
        setShots((current) => {
            const next = current.map((shot) => (shot.id === id ? { ...shot, ...patch } : shot));
            shotsRef.current = next;
            return next;
        });
    }

    async function scanShots(batch: Shot[]) {
        if (batch.length === 0) return;
        setBusy(true);
        setError(null);
        setDoneLabel(null);
        setStep(`Uploading ${batch.length} screenshot${batch.length === 1 ? '' : 's'}…`);
        setProgress(8);
        const scanned: ScanFields[] = [];
        let failed = 0;
        for (let index = 0; index < batch.length; index += 1) {
            const shot = batch[index]!;
            updateShot(shot.id, { status: 'uploading', error: undefined });
            setStep(`Uploading ${batch.length} screenshot${batch.length === 1 ? '' : 's'}…`);
            setProgress(Math.round(((index + 0.25) / batch.length) * 100));
            try {
                const imageBase64 = await fileToBase64(shot.file);
                updateShot(shot.id, { status: 'scanning' });
                setStep(`Reading screenshot ${index + 1} of ${batch.length}…`);
                setProgress(Math.round(((index + 0.6) / batch.length) * 100));
                const response = await fetch('/api/freight-intel/scan-screenshot', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ imageBase64, mimeType: mimeFor(shot.file) }),
                });
                const body = (await response.json()) as { data?: ScanFields; error?: string };
                if (!response.ok || !body.data) {
                    failed += 1;
                    updateShot(shot.id, { status: 'failed', error: body.error ?? 'Could not read that screenshot.' });
                    continue;
                }
                scanned.push(body.data);
                updateShot(shot.id, { status: 'done', result: body.data });
            } catch {
                failed += 1;
                updateShot(shot.id, { status: 'failed', error: 'Could not upload that screenshot.' });
            }
        }
        setStep('Combining load details…');
        setProgress(96);
        const previous = shotsRef.current.filter((shot) => shot.status === 'done' && shot.result && !batch.some((item) => item.id === shot.id)).map((shot) => shot.result!);
        const merged = mergeScanResults([...previous, ...scanned]);
        const filled = filledScanFields(merged);
        if (scanned.length > 0) {
            onMerged(merged, filled.length, previous.length + scanned.length);
            setDoneLabel(`✓ Scanned ${previous.length + scanned.length} screenshot${previous.length + scanned.length === 1 ? '' : 's'} · Filled ${filled.length} fields`);
        }
        if (failed > 0) {
            setError(failed === batch.length ? 'Could not read those screenshots. Retry the failed images or enter the load by hand.' : `${failed} screenshot${failed === 1 ? '' : 's'} failed. Retry the failed images to fill any missing fields.`);
        }
        setProgress(100);
        setBusy(false);
        if (failed === 0) setStep('');
    }

    function addFiles(fileList: FileList | File[]) {
        const incoming = Array.from(fileList).filter((file) => file.type.startsWith('image/') || /\.(jpe?g|png|webp)$/i.test(file.name));
        if (incoming.length === 0) {
            setError('Drop JPEG, PNG, or WebP screenshots.');
            return;
        }
        const room = SCAN_MAX_SCREENSHOTS - shots.length;
        if (room <= 0) {
            setError('You can scan up to 5 screenshots.');
            return;
        }
        const accepted = incoming.slice(0, room).map((file) => ({
            id: `${file.name}-${file.size}-${file.lastModified}-${Math.random().toString(36).slice(2, 7)}`,
            file,
            previewUrl: URL.createObjectURL(file),
            status: 'queued' as const,
        }));
        if (incoming.length > room) setError('You can scan up to 5 screenshots.');
        else setError(null);
        setDoneLabel(null);
        setShots((current) => {
            const next = [...current, ...accepted];
            shotsRef.current = next;
            return next;
        });
        void scanShots(accepted);
    }

    function removeShot(id: string) {
        setShots((current) => {
            const target = current.find((shot) => shot.id === id);
            if (target) URL.revokeObjectURL(target.previewUrl);
            const next = current.filter((shot) => shot.id !== id);
            shotsRef.current = next;
            return next;
        });
    }

    function retryFailed() {
        const failed = shots.filter((shot) => shot.status === 'failed');
        void scanShots(failed);
    }

    return (
        <div
            data-testid="freight-intel-uploader"
            className={
                prominent
                    ? `rounded-2xl ${dragOver ? 'ring-2 ring-primary' : ''}`
                    : `rounded-2xl border bg-white p-2 dark:bg-[#0e1726] ${dragOver ? 'border-primary' : 'border-[#e0e6ed] dark:border-[#1b2e4b]'}`
            }
            onDragOver={(event) => {
                event.preventDefault();
                setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(event) => {
                event.preventDefault();
                setDragOver(false);
                if (event.dataTransfer.files?.length) addFiles(event.dataTransfer.files);
            }}
        >
            {prominent ? null : (
                <div className="mb-1.5 flex items-center justify-between gap-2">
                    <p className="text-[13px] font-bold text-[#0e1726] dark:text-white-light">Screenshots</p>
                    <p className="text-[11px] text-[#888ea8]">Up to 5</p>
                </div>
            )}
            {shots.length === 0 ? (
                <button
                    type="button"
                    className={
                        prominent
                            ? 'flex w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[#93c5fd] bg-[#eff6ff] px-4 py-8 text-center dark:border-[#1d4ed8] dark:bg-[#0b1220]'
                            : 'flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-[#cbd5e1] bg-[#f8fafc] px-3 py-2 text-[12px] font-semibold text-[#4361ee] dark:border-[#1b2e4b] dark:bg-[#0b1220]'
                    }
                    onClick={() => inputRef.current?.click()}
                >
                    <IconCamera className={prominent ? 'h-8 w-8 text-[#4361ee]' : 'h-4 w-4'} />
                    {prominent ? (
                        <>
                            <span className="text-[16px] font-bold text-[#0e1726] dark:text-white-light">Upload Load Screenshots (1–5)</span>
                            <span className="max-w-md text-[12px] font-medium leading-5 text-[#64748b]">
                                Pick or drop load-board screenshots — we&apos;ll read the route, offer, miles, and dates automatically.
                            </span>
                        </>
                    ) : (
                        'Drop screenshots or add up to 5'
                    )}
                </button>
            ) : (
                <div className="flex flex-wrap items-center gap-2">
                    {shots.map((shot) => (
                        <div key={shot.id} className="relative h-11 w-11 overflow-hidden rounded-lg border border-[#e0e6ed] dark:border-[#1b2e4b]">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={shot.previewUrl} alt="" className="h-full w-full object-cover" />
                            <span className={`absolute inset-x-0 bottom-0 px-0.5 py-0.5 text-center text-[8px] font-bold uppercase ${STATUS_CLASS[shot.status]}`}>{STATUS_LABEL[shot.status]}</span>
                            <button
                                type="button"
                                aria-label="Remove screenshot"
                                className="absolute right-0.5 top-0.5 inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#0e1726]/80 text-[10px] font-bold text-white"
                                onClick={() => removeShot(shot.id)}
                            >
                                ×
                            </button>
                            {shot.status === 'failed' ? (
                                <button type="button" className="absolute inset-x-0 top-0 bg-[#b91c1c] py-0.5 text-[8px] font-bold text-white" onClick={retryFailed}>
                                    Retry
                                </button>
                            ) : null}
                        </div>
                    ))}
                    {shots.length < SCAN_MAX_SCREENSHOTS ? (
                        <button
                            type="button"
                            className="inline-flex h-11 items-center rounded-lg border border-dashed border-[#cbd5e1] px-2 text-[11px] font-semibold text-[#4361ee] dark:border-[#1b2e4b]"
                            onClick={() => inputRef.current?.click()}
                        >
                            + Add screenshots
                        </button>
                    ) : null}
                </div>
            )}
            {busy ? (
                <div className="mt-1" data-testid="freight-intel-scan-status">
                    <div className="h-1.5 overflow-hidden rounded-full bg-[#e2e8f0] dark:bg-[#1b2e4b]">
                        <svg viewBox="0 0 100 6" className="h-full w-full" preserveAspectRatio="none" aria-hidden>
                            <rect x="0" y="0" width={progress} height="6" className="fill-primary animate-pulse" />
                        </svg>
                    </div>
                    <p className="mt-1 text-[11px] font-semibold text-[#4361ee]">{step}</p>
                </div>
            ) : null}
            {doneLabel && !busy ? (
                <p className="mt-1 inline-flex rounded-full bg-[#dcfce7] px-2 py-0.5 text-[11px] font-semibold text-[#15803d] dark:bg-[#052e16] dark:text-[#86efac]" data-testid="freight-intel-scan-status">
                    {doneLabel}
                </p>
            ) : null}
            {error ? (
                <div className="mt-1 flex items-center justify-between gap-2 rounded-lg bg-[#fef2f2] px-2 py-1.5 text-[11px] font-semibold text-[#b91c1c] dark:bg-[#450a0a] dark:text-[#fecaca]">
                    <p>{error}</p>
                    <button type="button" className="shrink-0 underline" onClick={retryFailed}>
                        Retry
                    </button>
                </div>
            ) : null}
            <input
                ref={inputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(event) => {
                    if (event.target.files?.length) addFiles(event.target.files);
                    event.target.value = '';
                }}
            />
        </div>
    );
}
