'use client';

import type { DocsExample } from '@/lib/api/v1/docs-content';
import { useState } from 'react';

type Tab = 'curl' | 'javascript';

export function CodeTabs({ examples }: { examples: DocsExample }) {
    const [tab, setTab] = useState<Tab>('curl');
    const code = tab === 'curl' ? examples.curl : examples.javascript;

    async function copy() {
        try {
            await navigator.clipboard.writeText(code);
        } catch {
            // ignore
        }
    }

    return (
        <div className="mt-3 overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700">
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-900/80">
                <div className="flex gap-1">
                    {(['curl', 'javascript'] as const).map((key) => (
                        <button
                            key={key}
                            type="button"
                            onClick={() => setTab(key)}
                            className={
                                tab === key
                                    ? 'rounded-md bg-white px-2.5 py-1 text-xs font-medium text-slate-900 shadow dark:bg-slate-800 dark:text-white'
                                    : 'rounded-md px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                            }
                        >
                            {key === 'curl' ? 'curl' : 'JavaScript (fetch)'}
                        </button>
                    ))}
                </div>
                <button type="button" onClick={() => void copy()} className="text-xs font-medium text-primary hover:underline">
                    Copy
                </button>
            </div>
            <pre className="max-h-80 overflow-auto bg-slate-950 p-4 text-xs leading-relaxed text-slate-100">
                <code>{code}</code>
            </pre>
        </div>
    );
}