'use client';

import IconCloudDownload from '@/components/icon/icon-cloud-download';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

const MAX_BYTES = 10 * 1024 * 1024;

export function CsvPdfImportSettingsCard() {
    const router = useRouter();
    const [error, setError] = useState('');

    const openImporter = (file: File | undefined) => {
        if (!file) {
            return;
        }
        const name = file.name.toLowerCase();
        const allowed = name.endsWith('.csv') || name.endsWith('.pdf') || file.type === 'application/pdf' || file.type === 'text/csv';
        if (!allowed) {
            setError('Choose a CSV or PDF file.');
            return;
        }
        if (file.size > MAX_BYTES) {
            setError('Choose a CSV or PDF up to 10 MB.');
            return;
        }
        setError('');
        router.push('/loads/import');
    };

    return (
        <section className="panel flex h-full flex-col" data-csv-pdf-import-settings>
            <h2 className="text-lg font-semibold text-black dark:text-white-light">CSV &amp; PDF Import Settings</h2>
            <p className="mt-1 text-sm text-white-dark">Upload settlement statements, load sheets, and rate confirmation PDFs to bring loads into Tevu.</p>
            <label className="relative mt-4 flex min-h-[150px] cursor-pointer flex-col items-center justify-center rounded-md border border-dashed border-[#e0e6ed] bg-[#fafafa] px-4 py-6 text-center dark:border-[#1b2e4b] dark:bg-[#0e1726]">
                <IconCloudDownload className="h-8 w-8 text-primary" />
                <span className="mt-3 text-sm font-semibold text-black dark:text-white-light">Drop files here or click to browse</span>
                <span className="mt-1 text-xs text-white-dark">Supports CSV and PDF, up to 10 MB per file</span>
                <span className="btn btn-outline-primary mt-3 h-[30px] px-4 py-0 text-xs">Choose Files</span>
                <input
                    type="file"
                    accept=".csv,.pdf,application/pdf,text/csv"
                    className="absolute inset-0 cursor-pointer opacity-0"
                    aria-label="Choose CSV or PDF files"
                    onChange={(event) => {
                        openImporter(event.target.files?.[0]);
                        event.target.value = '';
                    }}
                />
            </label>
            <label className="mt-5 text-sm font-semibold text-black dark:text-white-light" htmlFor="default-import-type">
                Default import type
            </label>
            <select id="default-import-type" className="form-select mt-2" defaultValue="auto">
                <option value="auto">Auto-detect (Settlement statement, load sheet, rate confirmation)</option>
                <option value="settlement">Settlement statement</option>
                <option value="load-sheet">Load sheet</option>
                <option value="rate-confirmation">Rate confirmation</option>
            </select>
            <p className="mt-3 text-xs text-white-dark">Every import shows a preview so you can check the details before saving.</p>
            {error ? <p className="mt-2 text-sm text-danger">{error}</p> : null}
        </section>
    );
}
