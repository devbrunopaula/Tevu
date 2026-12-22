'use client';

import BrunoArticleEditor, { type BrunoEditorDraft } from '@/components/admin/bruno-article-editor';
import { TevuLoader } from '@/components/elements/tevu-loader';
import IconBolt from '@/components/icon/icon-bolt';
import IconDollarSign from '@/components/icon/icon-dollar-sign';
import IconMessage from '@/components/icon/icon-message';
import IconPencil from '@/components/icon/icon-pencil';
import IconSearch from '@/components/icon/icon-search';
import IconThumbUp from '@/components/icon/icon-thumb-up';
import type { BrunoAdminView } from '@/lib/assistant/admin';
import { BRUNO_OPEN_EVENT } from '@/lib/assistant/copy';
import { BRUNO_PLAN_GATES, formatArticleDate, formatCount, formatPercent, formatUsd, type BrunoPlanLimits } from '@/lib/assistant/config';
import type { BrunoArticleRecord, BrunoGap, BrunoKpis, BrunoSettingsRecord } from '@/lib/assistant/store';
import Link from 'next/link';
import { useMemo, useState, type ReactNode } from 'react';

type TabId = 'overview' | 'knowledge' | 'personality' | 'gaps';

const EMPTY_ARTICLES: BrunoArticleRecord[] = [];

export default function BrunoAiScreen({ initial, unavailable }: { initial: BrunoAdminView | null; unavailable: string | null }) {
    const [view, setView] = useState<BrunoAdminView | null>(initial);
    const [enabled, setEnabled] = useState(initial?.settings.enabled ?? true);
    const [greeting, setGreeting] = useState(initial?.settings.greeting ?? '');
    const [personality, setPersonality] = useState(initial?.settings.personalityPrompt ?? '');
    const [daily, setDaily] = useState(initial?.settings.planLimits.dailyQuestionsPerUser ?? 50);
    const [cap, setCap] = useState(initial?.settings.monthlySpendCapUsd ?? 50);
    const [planLimits, setPlanLimits] = useState<BrunoPlanLimits>(initial?.settings.planLimits ?? { dailyQuestionsPerUser: 50, solo: { enabled: false }, fleet: { enabled: true }, enterprise: { enabled: true } });
    const [chips, setChips] = useState<string[]>(initial?.settings.starterChips ?? []);
    const [query, setQuery] = useState('');
    const [tab, setTab] = useState<TabId>('overview');
    const [pending, setPending] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [editor, setEditor] = useState<BrunoEditorDraft | null>(null);
    const [editorOpen, setEditorOpen] = useState(false);

    const articles = view?.articles ?? EMPTY_ARTICLES;
    const gaps = view?.gaps ?? [];
    const kpis = view?.kpis;
    const filtered = useMemo(() => {
        const needle = query.trim().toLowerCase();
        if (!needle) {
            return articles;
        }
        return articles.filter((article) => `${article.title} ${article.category} ${article.content}`.toLowerCase().includes(needle));
    }, [articles, query]);

    const apply = (next: BrunoAdminView) => {
        setView(next);
        setEnabled(next.settings.enabled);
        setGreeting(next.settings.greeting);
        setPersonality(next.settings.personalityPrompt);
        setDaily(next.settings.planLimits.dailyQuestionsPerUser);
        setCap(next.settings.monthlySpendCapUsd);
        setPlanLimits(next.settings.planLimits);
        setChips(next.settings.starterChips);
    };

    const post = async (body: unknown) => {
        setPending(true);
        setError(null);
        try {
            const response = await fetch('/api/admin/bruno', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify(body),
            });
            const payload = (await response.json()) as { data?: BrunoAdminView; error?: { message?: string } };
            if (!response.ok || !payload.data) {
                setError(payload.error?.message ?? 'The change could not be saved.');
                return false;
            }
            apply(payload.data);
            return true;
        } catch {
            setError('The change could not be saved.');
            return false;
        } finally {
            setPending(false);
        }
    };

    const saveSettings = () =>
        post({
            action: 'save_settings',
            settings: {
                enabled,
                greeting,
                personalityPrompt: personality,
                monthlySpendCapUsd: cap,
                planLimits: { ...planLimits, dailyQuestionsPerUser: daily },
                starterChips: chips,
            },
        });

    const openEditor = (next: BrunoEditorDraft) => {
        setEditor(next);
        setEditorOpen(true);
        setError(null);
    };

    const saveArticle = async (draft: BrunoEditorDraft) => {
        const ok = await post({
            action: 'upsert_article',
            article: {
                id: draft.id,
                title: draft.title,
                category: draft.category,
                content: draft.content,
                attachmentName: draft.attachmentName ?? null,
                status: draft.status,
            },
            resolveQuestion: draft.resolveQuestion ?? null,
        });
        if (ok) {
            setEditorOpen(false);
        }
    };

    const showKnowledge = tab === 'overview' || tab === 'knowledge';
    const showGaps = tab === 'overview' || tab === 'gaps';
    const showPlans = tab === 'overview' || tab === 'personality';
    const showPersonality = tab === 'overview' || tab === 'personality';

    return (
        <div className="-m-6 min-w-0 space-y-5 overflow-x-clip px-3 py-4 md:px-4 md:py-5 xl:m-0 xl:overflow-visible xl:p-0">
            <p className="text-sm">
                <Link href="/admin" className="text-primary">
                    Tevu Admin
                </Link>
                <span className="text-[#888ea8]"> / Bruno AI</span>
            </p>

            <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
                <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-3">
                        <h1 className="text-[22px] font-bold leading-none text-[#0e1726] dark:text-white-light">Bruno AI Control</h1>
                        {enabled ? (
                            <span className="inline-flex h-6 items-center rounded px-[15px] text-xs font-bold text-success" style={{ backgroundColor: '#00ab551f' }}>
                                Active
                            </span>
                        ) : (
                            <span className="inline-flex h-6 items-center rounded px-[15px] text-xs font-bold text-danger" style={{ backgroundColor: '#e7515a1f' }}>
                                Off
                            </span>
                        )}
                    </div>
                    <p className="mt-2 text-sm text-[#888ea8]">Turn Bruno on or off, control access and limits, train his knowledge base, and track AI usage.</p>
                </div>
                <div className="flex flex-wrap items-center gap-3 xl:justify-end">
                    <label className="inline-flex cursor-pointer items-center gap-2">
                        <input type="checkbox" className="peer sr-only" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} />
                        <span className="relative h-[22px] w-10 rounded-full bg-[#ebedf2] before:absolute before:left-0.5 before:top-0.5 before:h-[18px] before:w-[18px] before:rounded-full before:bg-white before:transition-all peer-checked:bg-primary peer-checked:before:left-[18px] dark:bg-dark" />
                        <span className="text-sm font-semibold text-[#0e1726] dark:text-white-light">Enabled for all companies</span>
                    </label>
                    <button type="button" className="btn btn-outline-primary h-[38px] w-[118px] whitespace-nowrap py-0 shadow-none" onClick={() => window.dispatchEvent(new Event(BRUNO_OPEN_EVENT))}>
                        Test Bruno
                    </button>
                    <button type="button" className="btn btn-primary h-[38px] w-[132px] whitespace-nowrap py-0 shadow-[0_6px_12px_0_#4361ee59]" disabled={pending} onClick={() => void saveSettings()}>
                        {pending ? <TevuLoader size="sm" centered={false} label="Saving Bruno" /> : 'Save Changes'}
                    </button>
                </div>
            </div>

            {unavailable ? <p className="panel text-danger">{unavailable}</p> : null}
            {error && !editorOpen ? <p className="text-sm text-danger">{error}</p> : null}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <Kpi
                    label="Questions (30d)"
                    value={formatCount(kpis?.questions30d ?? 0)}
                    hint={deltaLabel(kpis?.questionsDeltaPct ?? null)}
                    hintClass={(kpis?.questionsDeltaPct ?? 0) >= 0 ? 'text-success' : 'text-danger'}
                    icon={<IconMessage className="h-[22px] w-[22px]" />}
                    tint="#4361ee1f"
                    iconClass="text-primary"
                />
                <Kpi
                    label="Cache Hit Rate"
                    value={formatPercent(kpis?.cacheHitRate ?? 0)}
                    hint={`${formatUsd(kpis?.cacheSavingsUsd ?? 0, (kpis?.cacheSavingsUsd ?? 0) >= 1 ? 2 : 0)} repeat answers`}
                    icon={<IconBolt className="h-[22px] w-[22px]" />}
                    tint="#805dca1f"
                    iconClass="text-secondary"
                />
                <Kpi
                    label="Helpful Rating"
                    value={kpis?.helpfulRate == null ? '—' : formatPercent(kpis.helpfulRate)}
                    hint="Last 30 days"
                    icon={<IconThumbUp className="h-[22px] w-[22px]" />}
                    tint="#00ab551f"
                    iconClass="text-success"
                />
                <Kpi
                    label="Estimated Spend (30d)"
                    value={formatUsd(kpis?.spend30dUsd ?? 0)}
                    hint={`of ${formatUsd(cap, 0)} cap`}
                    icon={<IconDollarSign className="h-[22px] w-[22px]" />}
                    tint="#e2a03f1f"
                    iconClass="text-warning"
                />
            </div>

            <nav className="flex flex-wrap gap-x-4 gap-y-0 border-b border-[#e0e6ed] dark:border-[#191e3a] md:gap-x-8" aria-label="Bruno sections">
                <TabButton id="overview" current={tab} onClick={setTab} label="Overview & Limits" />
                <TabButton id="knowledge" current={tab} onClick={setTab} label={`Knowledge Base (${articles.length})`} />
                <TabButton id="personality" current={tab} onClick={setTab} label="Personality & Greeting" />
                <TabButton id="gaps" current={tab} onClick={setTab} label={`Chat Logs & Gaps (${gaps.length})`} />
            </nav>

            <div className={`grid min-w-0 grid-cols-1 gap-6 ${tab === 'overview' ? 'xl:grid-cols-[minmax(0,740px)_minmax(0,392px)]' : ''}`}>
                <div className="min-w-0 space-y-6">
                    {showKnowledge ? (
                        <section className="min-w-0 rounded-lg border border-[#e0e6ed] bg-white p-3 shadow-[0_2px_3px_rgba(31,41,59,0.04)] md:p-[19px] dark:border-[#191e3a] dark:bg-[#0e1726]">
                            <div className="flex flex-wrap items-baseline gap-2">
                                <h2 className="text-lg font-bold text-[#0e1726] dark:text-white-light">Knowledge Base</h2>
                                <span className="text-[13px] font-semibold text-primary">Train Bruno</span>
                            </div>
                            <p className="mt-1 text-[13px] text-[#888ea8]">Add, edit, and publish Tevu help articles, FAQs, and custom rules. Syncs automatically with Tevu help guides.</p>
                            <div className="mt-4 flex flex-col gap-3 sm:flex-row">
                                <label className="relative min-w-0 flex-1">
                                    <span className="sr-only">Search help articles</span>
                                    <IconSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#888ea8]" />
                                    <input className="form-input h-9 pl-9" placeholder="Search help articles..." value={query} onChange={(event) => setQuery(event.target.value)} />
                                </label>
                                <button
                                    type="button"
                                    className="btn btn-primary h-9 w-full py-0 sm:w-[168px]"
                                    onClick={() => openEditor({ title: '', category: 'Loads', content: '', status: 'published' })}
                                >
                                    + Add Help Article
                                </button>
                            </div>
                            <div className="mt-4 space-y-3 lg:hidden">
                                {filtered.length === 0 ? (
                                    <p className="py-6 text-center text-sm text-[#888ea8]">No help articles match that search.</p>
                                ) : (
                                    filtered.map((article) => (
                                        <ArticleCard
                                            key={article.id}
                                            article={article}
                                            pending={pending}
                                            onEdit={() => openEditor({ ...article, attachmentName: article.attachmentName })}
                                            onToggle={() => void post({ action: 'set_article_status', id: article.id, published: article.status !== 'published' })}
                                        />
                                    ))
                                )}
                            </div>
                            <div className="mt-4 hidden w-full min-w-0 lg:block">
                                <table className="w-full table-fixed">
                                    <thead>
                                        <tr className="h-[38px] bg-[#f1f2f3] text-[13px] font-bold text-[#0e1726] dark:bg-[#1a2941] dark:text-white-light">
                                            <th className="px-3 text-left">Topic</th>
                                            <th className="w-[7rem] px-3 text-left">Category</th>
                                            <th className="w-[6.75rem] px-3 text-left">Status</th>
                                            <th className="w-[8.25rem] px-3 text-left">Last Updated</th>
                                            <th className="w-[6.5rem] px-3 text-left">Actions</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {filtered.length === 0 ? (
                                            <tr>
                                                <td colSpan={5} className="px-3 py-8 text-center text-sm text-[#888ea8]">
                                                    No help articles match that search.
                                                </td>
                                            </tr>
                                        ) : (
                                            filtered.map((article) => (
                                                <ArticleRow
                                                    key={article.id}
                                                    article={article}
                                                    pending={pending}
                                                    onEdit={() => openEditor({ ...article, attachmentName: article.attachmentName })}
                                                    onToggle={() => void post({ action: 'set_article_status', id: article.id, published: article.status !== 'published' })}
                                                />
                                            ))
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </section>
                    ) : null}

                    {showGaps ? (
                        <section className="min-w-0 rounded-lg border border-[#e0e6ed] bg-white p-3 shadow-[0_2px_3px_rgba(31,41,59,0.04)] md:p-[19px] dark:border-[#191e3a] dark:bg-[#0e1726]">
                            <div className="flex flex-wrap items-center gap-2">
                                <h2 className="text-lg font-bold text-[#0e1726] dark:text-white-light">Unanswered Questions</h2>
                                <span className="inline-flex h-[22px] items-center rounded px-2.5 text-xs font-semibold text-danger" style={{ backgroundColor: '#e7515a1f' }}>
                                    {gaps.length} {gaps.length === 1 ? 'gap' : 'gaps'}
                                </span>
                            </div>
                            <p className="mt-1 text-[13px] text-[#888ea8]">Questions Bruno couldn&apos;t answer confidently or that got a thumbs-down. Add an answer to teach him in one click.</p>
                            <div className="mt-4 space-y-3 lg:hidden">
                                {gaps.length === 0 ? (
                                    <p className="py-6 text-center text-sm text-[#888ea8]">No unanswered questions right now.</p>
                                ) : (
                                    gaps.map((gap) => <GapCard key={gap.latestLogId} gap={gap} onAdd={() => openEditor(draftFromGap(gap))} />)
                                )}
                            </div>
                            <div className="mt-4 hidden w-full min-w-0 lg:block">
                                <table className="w-full table-fixed">
                                    <thead>
                                        <tr className="h-9 bg-[#f1f2f3] text-[13px] font-bold text-[#0e1726] dark:bg-[#1a2941] dark:text-white-light">
                                            <th className="px-3 text-left">Question</th>
                                            <th className="w-[6.5rem] px-3 text-left">Asked By</th>
                                            <th className="w-[7.5rem] px-3 text-left">Feedback</th>
                                            <th className="w-[8rem] px-3 text-left">Action</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {gaps.length === 0 ? (
                                            <tr>
                                                <td colSpan={4} className="px-3 py-8 text-center text-sm text-[#888ea8]">
                                                    No unanswered questions right now.
                                                </td>
                                            </tr>
                                        ) : (
                                            gaps.map((gap) => <GapRow key={gap.latestLogId} gap={gap} onAdd={() => openEditor(draftFromGap(gap))} />)
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </section>
                    ) : null}
                </div>

                {showPlans || showPersonality ? (
                    <div className="min-w-0 space-y-6">
                        {showPlans ? (
                            <section className="min-w-0 rounded-lg border border-[#e0e6ed] bg-white p-3 shadow-[0_2px_3px_rgba(31,41,59,0.04)] md:p-[19px] dark:border-[#191e3a] dark:bg-[#0e1726]">
                                <h2 className="text-lg font-bold text-[#0e1726] dark:text-white-light">Access & Plan Gating</h2>
                                <p className="mt-1 text-[13px] text-[#888ea8]">Choose which plans can use Bruno and set limits.</p>
                                <div className="mt-4 space-y-3">
                                    {BRUNO_PLAN_GATES.map((plan) => {
                                        const on = planLimits[plan.planTier].enabled;
                                        return (
                                            <div key={plan.planTier} className="flex items-center justify-between">
                                                <p className="text-sm font-semibold text-[#3b3f5c] dark:text-white-light">{plan.label}</p>
                                                <label className="inline-flex cursor-pointer items-center gap-2">
                                                    <input
                                                        type="checkbox"
                                                        className="peer sr-only"
                                                        checked={on}
                                                        onChange={(event) =>
                                                            setPlanLimits((current) => ({
                                                                ...current,
                                                                [plan.planTier]: { enabled: event.target.checked },
                                                            }))
                                                        }
                                                    />
                                                    <span className="relative h-[22px] w-10 rounded-full bg-[#ebedf2] before:absolute before:left-0.5 before:top-0.5 before:h-[18px] before:w-[18px] before:rounded-full before:bg-white before:transition-all peer-checked:bg-primary peer-checked:before:left-[18px] dark:bg-dark" />
                                                    <span className={`text-[13px] font-semibold ${on ? 'text-primary' : 'text-[#888ea8]'}`}>{on ? 'On' : 'Off'}</span>
                                                </label>
                                            </div>
                                        );
                                    })}
                                </div>
                                <div className="mt-4 h-px bg-[#e0e6ed] dark:bg-[#191e3a]" />
                                <div className="mt-3 grid grid-cols-2 gap-4">
                                    <label>
                                        <span className="text-xs font-semibold text-[#888ea8]">Daily Questions per User</span>
                                        <input
                                            className="form-input mt-1 h-[34px]"
                                            type="number"
                                            min={1}
                                            max={1000}
                                            value={daily}
                                            onChange={(event) => setDaily(Number(event.target.value))}
                                        />
                                    </label>
                                    <label>
                                        <span className="text-xs font-semibold text-[#888ea8]">Monthly Spend Cap</span>
                                        <span className="relative mt-1 block">
                                            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[13px] text-[#3b3f5c]">$</span>
                                            <input
                                                className="form-input h-[34px] pl-7"
                                                type="number"
                                                min={0}
                                                max={100000}
                                                value={cap}
                                                onChange={(event) => setCap(Number(event.target.value))}
                                            />
                                        </span>
                                    </label>
                                </div>
                            </section>
                        ) : null}

                        {showPersonality ? (
                            <section className="min-w-0 rounded-lg border border-[#e0e6ed] bg-white p-3 shadow-[0_2px_3px_rgba(31,41,59,0.04)] md:p-[19px] dark:border-[#191e3a] dark:bg-[#0e1726]">
                                <h2 className="text-lg font-bold text-[#0e1726] dark:text-white-light">Personality & Greeting</h2>
                                <label className="mt-3 block">
                                    <span className="text-xs font-semibold text-[#888ea8]">Welcome Greeting</span>
                                    <textarea className="form-textarea mt-1 min-h-[64px] resize-none text-[13px] leading-5" rows={2} maxLength={280} value={greeting} onChange={(event) => setGreeting(event.target.value)} />
                                </label>
                                <p className="mt-3 text-xs font-semibold text-[#888ea8]">Starter Question Chips</p>
                                <div className="mt-2 flex flex-wrap gap-2">
                                    {chips.map((chip) => (
                                        <span key={chip} className="inline-flex h-6 items-center gap-1 rounded-xl border border-[#4361ee59] bg-[#4361ee14] px-2 text-xs font-semibold text-primary">
                                            {chip}
                                            <button type="button" className="text-primary" aria-label={`Remove ${chip}`} onClick={() => setChips((current) => current.filter((item) => item !== chip))}>
                                                ×
                                            </button>
                                        </span>
                                    ))}
                                </div>
                                <label className="mt-3 block">
                                    <span className="text-xs font-semibold text-[#888ea8]">Custom Rules</span>
                                    <textarea className="form-textarea mt-1 min-h-[52px] resize-none text-[13px] leading-5" rows={2} maxLength={2000} value={personality} onChange={(event) => setPersonality(event.target.value)} />
                                </label>
                            </section>
                        ) : null}
                    </div>
                ) : null}
            </div>

            <BrunoArticleEditor
                open={editorOpen}
                draft={editor}
                pending={pending}
                error={editorOpen ? error : null}
                onClose={() => {
                    if (!pending) {
                        setEditorOpen(false);
                    }
                }}
                onSave={(draft) => void saveArticle(draft)}
            />
        </div>
    );
}

function draftFromGap(gap: BrunoGap): BrunoEditorDraft {
    return {
        title: gap.question,
        category: 'Loads',
        content: `## ${gap.question}\n\n`,
        status: 'published',
        resolveQuestion: gap.question,
    };
}

function deltaLabel(value: number | null): string {
    if (value == null) {
        return '';
    }
    return `${value > 0 ? '+' : ''}${value}%`;
}

function Kpi({
    label,
    value,
    hint,
    hintClass = 'text-[#888ea8]',
    icon,
    tint,
    iconClass,
}: {
    label: string;
    value: string;
    hint: string;
    hintClass?: string;
    icon: ReactNode;
    tint: string;
    iconClass: string;
}) {
    return (
        <article className="flex h-[88px] items-center gap-4 rounded-lg border border-[#e0e6ed] bg-white px-[19px] shadow-[0_2px_3px_rgba(31,41,59,0.04)] dark:border-[#191e3a] dark:bg-[#0e1726]">
            <span className={`grid h-[46px] w-[46px] shrink-0 place-content-center rounded-full ${iconClass}`} style={{ backgroundColor: tint }}>
                {icon}
            </span>
            <div className="min-w-0">
                <p className="text-[13px] font-semibold text-[#888ea8]">{label}</p>
                <p className="flex flex-wrap items-baseline gap-2">
                    <span className="text-[22px] font-bold leading-tight text-[#0e1726] dark:text-white-light">{value}</span>
                    {hint ? <span className={`text-xs font-semibold ${hintClass}`}>{hint}</span> : null}
                </p>
            </div>
        </article>
    );
}

function TabButton({ id, current, onClick, label }: { id: TabId; current: TabId; onClick: (id: TabId) => void; label: string }) {
    const active = current === id;
    return (
        <button
            type="button"
            className={`relative py-2.5 text-[13px] font-semibold md:py-3.5 md:text-sm ${active ? 'text-primary' : 'text-[#0e1726] dark:text-white-light'}`}
            onClick={() => onClick(id)}
        >
            {label}
            {active ? <span className="absolute inset-x-0 bottom-[-1px] h-0.5 bg-primary" /> : null}
        </button>
    );
}

function ArticleRow({
    article,
    pending,
    onEdit,
    onToggle,
}: {
    article: BrunoArticleRecord;
    pending: boolean;
    onEdit: () => void;
    onToggle: () => void;
}) {
    const published = article.status === 'published';
    return (
        <tr className="h-[39px] border-b border-[#e0e6ed] dark:border-[#191e3a]">
            <td className="px-2 text-sm font-semibold break-words text-[#3b3f5c] lg:px-3 dark:text-white-light">{article.title}</td>
            <td className="px-2 text-[13px] text-[#3b3f5c] lg:px-3 dark:text-[#a0a8c0]">{article.category}</td>
            <td className="px-2 lg:px-3">
                <StatusBadge published={published} />
            </td>
            <td className="px-2 text-[13px] whitespace-nowrap text-[#3b3f5c] lg:px-3 dark:text-[#a0a8c0]">{formatArticleDate(article.updatedAt)}</td>
            <td className="px-2 lg:px-3">
                <ArticleActions title={article.title} published={published} pending={pending} onEdit={onEdit} onToggle={onToggle} />
            </td>
        </tr>
    );
}

function ArticleCard({
    article,
    pending,
    onEdit,
    onToggle,
}: {
    article: BrunoArticleRecord;
    pending: boolean;
    onEdit: () => void;
    onToggle: () => void;
}) {
    const published = article.status === 'published';
    return (
        <article className="rounded-lg border border-[#e0e6ed] p-3 dark:border-[#191e3a]">
            <div className="flex items-start justify-between gap-3">
                <p className="min-w-0 text-sm font-semibold text-[#3b3f5c] dark:text-white-light">{article.title}</p>
                <ArticleActions title={article.title} published={published} pending={pending} onEdit={onEdit} onToggle={onToggle} />
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-[13px] text-[#3b3f5c] dark:text-[#a0a8c0]">
                <span>{article.category}</span>
                <StatusBadge published={published} />
                <span>{formatArticleDate(article.updatedAt)}</span>
            </div>
        </article>
    );
}

function ArticleActions({
    title,
    published,
    pending,
    onEdit,
    onToggle,
}: {
    title: string;
    published: boolean;
    pending: boolean;
    onEdit: () => void;
    onToggle: () => void;
}) {
    return (
        <div className="flex shrink-0 items-center gap-2">
            <button type="button" className="text-primary" aria-label={`Edit ${title}`} onClick={onEdit}>
                <IconPencil className="h-4 w-4" />
            </button>
            <label className="inline-flex cursor-pointer items-center">
                <span className="sr-only">
                    {published ? 'Unpublish' : 'Publish'} {title}
                </span>
                <input type="checkbox" className="peer sr-only" checked={published} disabled={pending} onChange={onToggle} />
                <span className="relative h-[22px] w-10 rounded-full bg-[#ebedf2] before:absolute before:left-0.5 before:top-0.5 before:h-[18px] before:w-[18px] before:rounded-full before:bg-white before:transition-all peer-checked:bg-primary peer-checked:before:left-[18px] dark:bg-dark" />
            </label>
        </div>
    );
}

function StatusBadge({ published }: { published: boolean }) {
    return published ? (
        <span className="inline-flex h-[22px] items-center rounded px-2.5 text-xs font-semibold text-success" style={{ backgroundColor: '#00ab551f' }}>
            Published
        </span>
    ) : (
        <span className="inline-flex h-[22px] items-center rounded px-2.5 text-xs font-semibold text-warning" style={{ backgroundColor: '#e2a03f1f' }}>
            Draft
        </span>
    );
}

function GapRow({ gap, onAdd }: { gap: BrunoGap; onAdd: () => void }) {
    return (
        <tr className="border-b border-[#e0e6ed] dark:border-[#191e3a]">
            <td className="px-2 py-2 text-[13px] font-semibold break-words text-[#3b3f5c] lg:px-3 dark:text-white-light">{gap.question}</td>
            <td className="px-2 py-2 text-[13px] whitespace-nowrap text-[#3b3f5c] lg:px-3 dark:text-[#a0a8c0]">
                {gap.askedCount} {gap.askedCount === 1 ? 'time' : 'times'}
            </td>
            <td className={`px-2 py-2 text-[13px] font-semibold lg:px-3 ${gap.feedback === 'not_helpful' ? 'text-danger' : 'text-warning'}`}>
                {gap.feedback === 'not_helpful' ? 'Not helpful' : 'Low confidence'}
            </td>
            <td className="px-2 py-2 lg:px-3">
                <button type="button" className="btn btn-outline-primary h-[30px] w-full max-w-[116px] whitespace-nowrap px-0 py-0 text-[13px] shadow-none" onClick={onAdd}>
                    + Add Answer
                </button>
            </td>
        </tr>
    );
}

function GapCard({ gap, onAdd }: { gap: BrunoGap; onAdd: () => void }) {
    return (
        <article className="rounded-lg border border-[#e0e6ed] p-3 dark:border-[#191e3a]">
            <p className="text-[13px] font-semibold text-[#3b3f5c] dark:text-white-light">{gap.question}</p>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 text-[13px]">
                <span className="text-[#3b3f5c]">
                    {gap.askedCount} {gap.askedCount === 1 ? 'time' : 'times'}
                </span>
                <span className={`font-semibold ${gap.feedback === 'not_helpful' ? 'text-danger' : 'text-warning'}`}>
                    {gap.feedback === 'not_helpful' ? 'Not helpful' : 'Low confidence'}
                </span>
            </div>
            <button type="button" className="btn btn-outline-primary mt-3 h-[30px] w-full py-0 text-[13px] shadow-none" onClick={onAdd}>
                + Add Answer
            </button>
        </article>
    );
}

export type { BrunoKpis, BrunoSettingsRecord };
