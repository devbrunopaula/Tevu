'use client';

import { CodeTabs } from '@/components/api/docs/docs-code-tabs';
import { MethodBadge, StatusBadge } from '@/components/api/docs/docs-badge';
import {
    API_SCOPES_DOCS,
    DEV_BASE,
    ERROR_CODES,
    OAUTH_SNIPPET,
    PLAN_LIMITS,
    PROD_BASE,
    RESOURCE_GROUPS,
    WEBHOOK_EVENTS,
    WEBHOOK_VERIFY_SNIPPET,
} from '@/lib/api/v1/docs-content';
import Link from 'next/link';
import { useEffect, useState } from 'react';

const NAV = [
    { id: 'overview', label: 'Overview' },
    { id: 'authentication', label: 'Authentication' },
    { id: 'rate-limits', label: 'Rate limits & errors' },
    { id: 'webhooks', label: 'Signed webhooks' },
    { id: 'endpoints', label: 'Endpoint reference' },
    { id: 'openapi', label: 'OpenAPI JSON' },
] as const;

function PreBlock({ children }: { children: string }) {
    return (
        <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-950 p-4 text-xs leading-relaxed text-slate-100">
            <code>{children}</code>
        </pre>
    );
}

export default function DocsPortal() {
    const [menuOpen, setMenuOpen] = useState(false);
    const [dark, setDark] = useState(false);

    useEffect(() => {
        const body = document.body;
        const sync = () => setDark(body.classList.contains('dark'));
        sync();
        const observer = new MutationObserver(sync);
        observer.observe(body, { attributes: true, attributeFilter: ['class'] });
        return () => observer.disconnect();
    }, []);

    const shell = dark ? 'bg-[#060818] text-[#e0e6ed]' : 'bg-slate-50 text-slate-900';

    return (
        <div className={`min-h-screen ${shell}`}>
            <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur dark:border-slate-800 dark:bg-[#060818]/95">
                <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 md:px-6">
                    <div>
                        <p className="text-xs font-semibold uppercase tracking-wide text-primary">Tevu Inc.</p>
                        <h1 className="text-lg font-bold md:text-xl">Public API</h1>
                    </div>
                    <button
                        type="button"
                        className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium md:hidden dark:border-slate-600"
                        onClick={() => setMenuOpen((v) => !v)}
                        aria-expanded={menuOpen}
                    >
                        Menu
                    </button>
                    <Link href="/" className="hidden text-sm font-medium text-primary hover:underline md:inline">
                        Back to Tevu
                    </Link>
                </div>
            </header>

            <div className="mx-auto flex max-w-7xl gap-0 md:gap-8 md:px-6 md:py-8">
                <aside
                    className={
                        menuOpen
                            ? 'fixed inset-0 top-[57px] z-20 overflow-y-auto border-r border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0b1020] md:static md:block md:w-56 md:shrink-0 md:border-0 md:bg-transparent md:p-0'
                            : 'hidden md:block md:w-56 md:shrink-0'
                    }
                >
                    <nav className="flex flex-col gap-1 text-sm">
                        {NAV.map((item) => (
                            <a
                                key={item.id}
                                href={`#${item.id}`}
                                onClick={() => setMenuOpen(false)}
                                className="rounded-md px-3 py-2 font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                            >
                                {item.label}
                            </a>
                        ))}
                        {RESOURCE_GROUPS.map((group) => (
                            <a
                                key={group.id}
                                href={`#group-${group.id}`}
                                onClick={() => setMenuOpen(false)}
                                className="rounded-md px-3 py-1.5 pl-6 text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                            >
                                {group.title}
                            </a>
                        ))}
                    </nav>
                </aside>

                <main className="min-w-0 flex-1 px-4 py-6 md:px-0 md:py-0">
                    <section id="overview" className="scroll-mt-20 rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-[#0b1020]">
                        <h2 className="text-2xl font-bold">Overview</h2>
                        <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                            The Tevu Public API is a REST JSON API for carriers and integration partners. Use it to sync loads today; fuel, ELD, IFTA,
                            settlements, and webhooks are on the roadmap and documented here with <StatusBadge status="planned" /> badges.
                        </p>
                        <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                            Admin Console operations stay internal. They use signed-in platform staff sessions, not public API keys, and they are not published under /api/v1.
                        </p>
                        <h3 className="mt-6 text-sm font-semibold uppercase tracking-wide text-slate-500">Base URLs</h3>
                        <ul className="mt-2 space-y-2 text-sm">
                            <li>
                                <span className="font-medium">Development:</span>{' '}
                                <a className="text-primary hover:underline" href={DEV_BASE}>
                                    {DEV_BASE}
                                </a>
                            </li>
                            <li>
                                <span className="font-medium">Production:</span>{' '}
                                <a className="text-primary hover:underline" href={PROD_BASE}>
                                    {PROD_BASE}
                                </a>
                            </li>
                            <li>
                                <span className="font-medium">OpenAPI 3.1:</span>{' '}
                                <a className="text-primary hover:underline" href="/api/v1/openapi.json">
                                    /api/v1/openapi.json
                                </a>
                            </li>
                        </ul>
                        <p className="mt-4 text-sm text-slate-600 dark:text-slate-400">
                            Try <code className="rounded bg-slate-100 px-1 dark:bg-slate-800">GET /api/v1</code> for a discovery JSON payload with{' '}
                            <code className="rounded bg-slate-100 px-1 dark:bg-slate-800">live_endpoints</code>.
                        </p>
                    </section>

                    <section id="authentication" className="mt-8 scroll-mt-20 rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-[#0b1020]">
                        <h2 className="text-2xl font-bold">Authentication</h2>
                        <h3 className="mt-4 text-lg font-semibold">API keys</h3>
                        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                            Create keys in Tevu under Settings → API. Send the secret on every request:
                        </p>
                        <PreBlock>{`Authorization: Bearer tv_live_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx`}</PreBlock>
                        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                            All API keys use the <code className="rounded bg-slate-100 px-1 dark:bg-slate-800">tv_live_</code> prefix. Test-mode keys are not
                            available yet.
                        </p>
                        <h4 className="mt-6 text-sm font-semibold">Scopes</h4>
                        <div className="mt-2 flex flex-wrap gap-2">
                            {API_SCOPES_DOCS.map((scope) => (
                                <span
                                    key={scope.id}
                                    className="rounded-md border border-slate-200 px-2 py-1 font-mono text-xs dark:border-slate-700"
                                    title={scope.label}
                                >
                                    {scope.id}
                                </span>
                            ))}
                        </div>
                        <h3 className="mt-8 text-lg font-semibold">OAuth 2.0 (partners)</h3>
                        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                            Integration partners can use <code className="rounded bg-slate-100 px-1 dark:bg-slate-800">authorization_code</code> for user
                            consent or <code className="rounded bg-slate-100 px-1 dark:bg-slate-800">client_credentials</code> for machine-to-machine access.
                            Token exchange and refresh use <code className="rounded bg-slate-100 px-1 dark:bg-slate-800">POST https://tevu.app/oauth/token</code>.
                        </p>
                        <PreBlock>{OAUTH_SNIPPET}</PreBlock>
                    </section>

                    <section id="rate-limits" className="mt-8 scroll-mt-20 rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-[#0b1020]">
                        <h2 className="text-2xl font-bold">Rate limits &amp; errors</h2>
                        <h3 className="mt-4 text-lg font-semibold">Plans</h3>
                        <div className="mt-3 overflow-x-auto">
                            <table className="w-full min-w-[320px] border-collapse text-left text-sm">
                                <thead>
                                    <tr className="border-b border-slate-200 dark:border-slate-700">
                                        <th className="py-2 pr-4 font-semibold">Plan</th>
                                        <th className="py-2 pr-4 font-semibold">API</th>
                                        <th className="py-2 pr-4 font-semibold">Rate limit</th>
                                        <th className="py-2 font-semibold">API keys</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {PLAN_LIMITS.map((row) => (
                                        <tr key={row.plan} className="border-b border-slate-100 dark:border-slate-800">
                                            <td className="py-2 pr-4">{row.plan}</td>
                                            <td className="py-2 pr-4">{row.api}</td>
                                            <td className="py-2 pr-4">{row.rate}</td>
                                            <td className="py-2">{row.keys}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        <h3 className="mt-6 text-lg font-semibold">Headers</h3>
                        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                            Authenticated responses include IETF rate limit headers:
                        </p>
                        <ul className="mt-2 list-inside list-disc text-sm text-slate-600 dark:text-slate-300">
                            <li>
                                <code className="font-mono text-xs">RateLimit-Limit</code>
                            </li>
                            <li>
                                <code className="font-mono text-xs">RateLimit-Remaining</code>
                            </li>
                            <li>
                                <code className="font-mono text-xs">RateLimit-Reset</code> (seconds until the window resets)
                            </li>
                            <li>
                                <code className="font-mono text-xs">Retry-After</code> on <code className="font-mono text-xs">429</code> responses
                            </li>
                        </ul>
                        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                            Live JSON validation errors return <code className="rounded bg-slate-100 px-1 dark:bg-slate-800">400</code> with code{' '}
                            <code className="rounded bg-slate-100 px-1 dark:bg-slate-800">invalid_request</code>.{' '}
                            <code className="rounded bg-slate-100 px-1 dark:bg-slate-800">422</code> is reserved for planned file, receipt, and ELD parsing
                            endpoints.
                        </p>
                        <h3 className="mt-6 text-lg font-semibold">Error envelope</h3>
                        <PreBlock>{`{
  "error": {
    "code": "rate_limited",
    "message": "Too many requests. Try again shortly.",
    "details": [{ "path": "body.field", "message": "Required" }]
  }
}`}</PreBlock>
                        <h3 className="mt-6 text-lg font-semibold">Error codes</h3>
                        <div className="mt-3 overflow-x-auto">
                            <table className="w-full min-w-[360px] border-collapse text-left text-sm">
                                <thead>
                                    <tr className="border-b border-slate-200 dark:border-slate-700">
                                        <th className="py-2 pr-3 font-semibold">HTTP</th>
                                        <th className="py-2 pr-3 font-semibold">Code</th>
                                        <th className="py-2 font-semibold">Meaning</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {ERROR_CODES.map((row) => (
                                        <tr key={`${row.status}-${row.code}`} className="border-b border-slate-100 dark:border-slate-800">
                                            <td className="py-2 pr-3 font-mono text-xs">{row.status}</td>
                                            <td className="py-2 pr-3 font-mono text-xs">{row.code}</td>
                                            <td className="py-2">{row.meaning}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </section>

                    <section id="webhooks" className="mt-8 scroll-mt-20 rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-[#0b1020]">
                        <h2 className="text-2xl font-bold">Signed webhooks</h2>
                        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                            <StatusBadge status="planned" /> Webhooks POST JSON to your HTTPS endpoint when events occur. Verify authenticity with HMAC-SHA256.
                        </p>
                        <h3 className="mt-4 text-sm font-semibold">Event catalog</h3>
                        <ul className="mt-2 list-inside list-disc font-mono text-xs text-slate-700 dark:text-slate-300">
                            {WEBHOOK_EVENTS.map((ev) => (
                                <li key={ev}>{ev}</li>
                            ))}
                        </ul>
                        <h3 className="mt-4 text-sm font-semibold">Payload envelope</h3>
                        <PreBlock>{`{
  "id": "evt_01H...",
  "type": "load.status_changed",
  "created_at": "2026-01-10T18:00:00Z",
  "data": { ... }
}`}</PreBlock>
                        <h3 className="mt-4 text-sm font-semibold">Verify X-Tevu-Signature (Node.js)</h3>
                        <PreBlock>{WEBHOOK_VERIFY_SNIPPET}</PreBlock>
                        <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">
                            Failed deliveries retry with exponential backoff (about 1 min, 5 min, 30 min, 2 hr, 12 hr) for up to 48 hours.
                        </p>
                    </section>

                    <section id="endpoints" className="mt-8 scroll-mt-20">
                        <h2 className="text-2xl font-bold">Endpoint reference</h2>
                        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                            Every route below includes copy-paste <strong>curl</strong> and <strong>JavaScript (fetch)</strong> examples.
                        </p>
                        {RESOURCE_GROUPS.map((group) => (
                            <ResourceGroupSection key={group.id} group={group} />
                        ))}
                    </section>

                    <section id="openapi" className="mt-8 scroll-mt-20">
                        <h2 className="text-2xl font-bold">Interactive OpenAPI reference</h2>
                        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                            All operations below load from{' '}
                            <a href="/api/v1/openapi.json" className="font-medium text-primary hover:underline">
                                /api/v1/openapi.json
                            </a>
                            . Each operation includes <code className="rounded bg-slate-100 px-1 dark:bg-slate-800">x-status: live | planned</code> and tag
                            descriptions marked Live or Planned.
                        </p>
                    </section>
                </main>
            </div>
        </div>
    );
}

function ResourceGroupSection({ group }: { group: (typeof RESOURCE_GROUPS)[number] }) {
    return (
        <div id={`group-${group.id}`} className="mt-8 scroll-mt-20 rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-[#0b1020]">
            <div className="flex flex-wrap items-center gap-3">
                <h3 className="text-xl font-bold">{group.title}</h3>
                <StatusBadge status={group.status} />
            </div>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{group.description}</p>
            <div className="mt-6 space-y-8">
                {group.endpoints.map((endpoint) => (
                    <article key={endpoint.id} className="border-t border-slate-100 pt-6 first:border-0 first:pt-0 dark:border-slate-800">
                        <div className="flex flex-wrap items-center gap-2">
                            <MethodBadge method={endpoint.method} />
                            <code className="text-sm font-semibold">{endpoint.path}</code>
                            <StatusBadge status={endpoint.status} />
                        </div>
                        <h4 className="mt-2 font-semibold">{endpoint.title}</h4>
                        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{endpoint.description}</p>
                        {endpoint.scope ? (
                            <p className="mt-2 text-xs text-slate-500">
                                Scope: <span className="font-mono">{endpoint.scope}</span>
                            </p>
                        ) : null}
                        {endpoint.requestSchema ? (
                            <div className="mt-3">
                                <p className="text-xs font-semibold uppercase text-slate-500">Request body</p>
                                <PreBlock>{endpoint.requestSchema}</PreBlock>
                            </div>
                        ) : null}
                        {endpoint.responseSchema ? (
                            <div className="mt-3">
                                <p className="text-xs font-semibold uppercase text-slate-500">Response</p>
                                <PreBlock>{endpoint.responseSchema}</PreBlock>
                            </div>
                        ) : null}
                        <CodeTabs examples={endpoint.examples} />
                    </article>
                ))}
            </div>
        </div>
    );
}