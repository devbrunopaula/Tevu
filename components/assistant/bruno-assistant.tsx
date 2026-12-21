'use client';

import { BrunoLauncherMascot } from '@/components/assistant/bruno-launcher-mascot';
import { BrunoMascot, type BrunoStage } from '@/components/assistant/bruno-mascot';
import { renderBrunoMarkdown } from '@/components/assistant/bruno-markdown';
import { TevuLoader } from '@/components/elements/tevu-loader';
import IconPlus from '@/components/icon/icon-plus';
import IconSend from '@/components/icon/icon-send';
import IconX from '@/components/icon/icon-x';
import { BRUNO_GREETING, BRUNO_STARTER_CHIPS, BRUNO_TRY_AGAIN } from '@/lib/assistant/copy';
import { brunoScreenLabel } from '@/lib/assistant/screen';
import { usePathname } from 'next/navigation';
import React, { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';

type ChatMessage = {
    role: 'user' | 'assistant';
    content: string;
};

const MAX_CHARS = 1000;

export function brunoStage(input: { pending: boolean; focused: boolean; hasAssistantReply: boolean }): BrunoStage {
    if (input.pending) {
        return 'thinking';
    }
    if (input.focused) {
        return 'listening';
    }
    if (input.hasAssistantReply) {
        return 'ready';
    }
    return 'idle';
}

type BrunoAssistantFrameProps = {
    pathname: string;
    defaultOpen?: boolean;
    initialMessages?: ChatMessage[];
    initialPending?: boolean;
    initialFocused?: boolean;
    fetchImpl?: typeof fetch;
};

export function BrunoAssistantFrame({
    pathname,
    defaultOpen = false,
    initialMessages = [],
    initialPending = false,
    initialFocused = false,
    fetchImpl = fetch,
}: BrunoAssistantFrameProps) {
    const [open, setOpen] = useState(defaultOpen);
    const [messages, setMessages] = useState<ChatMessage[]>(initialMessages);
    const [draft, setDraft] = useState('');
    const [pending, setPending] = useState(initialPending);
    const [focused, setFocused] = useState(initialFocused);
    const [helpful, setHelpful] = useState<'up' | 'down' | null>(null);
    const scroller = useRef<HTMLDivElement>(null);
    const requestId = useRef(0);

    const screen = brunoScreenLabel(pathname);
    const hasAssistantReply = messages.some((message) => message.role === 'assistant');
    const stage = brunoStage({ pending, focused: focused && open, hasAssistantReply });

    useEffect(() => {
        if (!open) {
            return;
        }
        const onKey = (event: globalThis.KeyboardEvent) => {
            if (event.key === 'Escape') {
                setOpen(false);
            }
        };
        window.addEventListener('keydown', onKey);
        const previous = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => {
            window.removeEventListener('keydown', onKey);
            document.body.style.overflow = previous;
        };
    }, [open]);

    useEffect(() => {
        if (messages.length === 0 && !pending) {
            return;
        }
        const node = scroller.current;
        if (node) {
            node.scrollTop = node.scrollHeight;
        }
    }, [messages, pending, open]);

    const resetChat = () => {
        requestId.current += 1;
        setMessages([]);
        setDraft('');
        setPending(false);
        setHelpful(null);
    };

    const send = async (text: string) => {
        const content = text.trim();
        if (!content || pending) {
            return;
        }
        if (content.length > MAX_CHARS) {
            return;
        }
        const next = [...messages, { role: 'user' as const, content }];
        setMessages(next);
        setDraft('');
        setHelpful(null);
        setPending(true);
        const token = ++requestId.current;
        try {
            const response = await fetchImpl('/api/assistant/chat', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ messages: next.slice(-10), currentPath: pathname }),
            });
            const payload = (await response.json().catch(() => null)) as { error?: string; message?: { content?: string } } | null;
            if (token !== requestId.current) {
                return;
            }
            const reply = response.ok && payload?.message?.content ? payload.message.content : payload?.error || BRUNO_TRY_AGAIN;
            setMessages((current) => [...current, { role: 'assistant', content: reply }]);
        } catch {
            if (token !== requestId.current) {
                return;
            }
            setMessages((current) => [...current, { role: 'assistant', content: BRUNO_TRY_AGAIN }]);
        } finally {
            if (token === requestId.current) {
                setPending(false);
            }
        }
    };

    const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
        if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault();
            void send(draft);
        }
    };

    const onHandlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
        const startY = event.clientY;
        const move = (pointer: PointerEvent) => {
            if (pointer.clientY - startY > 72) {
                setOpen(false);
                cleanup();
            }
        };
        const cleanup = () => {
            window.removeEventListener('pointermove', move);
            window.removeEventListener('pointerup', cleanup);
        };
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', cleanup);
    };

    return (
        <>
            {open ? (
                <button type="button" className="bruno-overlay" aria-label="Close Bruno" onClick={() => setOpen(false)} />
            ) : (
                <button
                    type="button"
                    className="bruno-launcher"
                    data-testid="bruno-launcher"
                    aria-label="Open Bruno Help Assistant"
                    onClick={() => setOpen(true)}
                >
                    <span className="bruno-ground-shadow" aria-hidden="true" />
                    <span className="bruno-launcher-float">
                        <BrunoLauncherMascot />
                    </span>
                    <span className="bruno-tooltip" role="tooltip">
                        Bruno
                    </span>
                </button>
            )}

            {open ? (
                <section className="bruno-panel" role="dialog" aria-modal="true" aria-labelledby="bruno-title" data-testid="bruno-panel" data-bruno-stage={stage}>
                    <div className="bruno-handle" aria-hidden="true" onPointerDown={onHandlePointerDown}>
                        <span />
                    </div>
                    <header className="bruno-header">
                        <BrunoMascot stage={stage} size="header" alt="Bruno" />
                        <div className="bruno-header-copy">
                            <div className="bruno-header-title-row">
                                <h2 id="bruno-title" className="text-lg font-extrabold leading-none text-black dark:text-white-light">
                                    Bruno
                                </h2>
                                <span className="h-2 w-2 shrink-0 rounded-full bg-[#00ab55]" aria-hidden="true" />
                            </div>
                            <p className="bruno-header-subtitle mt-1 font-semibold text-[#888ea8]">Tevu Help Assistant</p>
                        </div>
                        <div className="bruno-header-actions">
                            <p className="bruno-context">Viewing: {screen}</p>
                            <button type="button" className="bruno-icon-button" aria-label="New chat" title="New chat" onClick={resetChat}>
                                <IconPlus className="h-4 w-4" />
                            </button>
                            <button type="button" className="bruno-icon-button" aria-label="Close Bruno" onClick={() => setOpen(false)}>
                                <IconX className="h-4 w-4" />
                            </button>
                        </div>
                    </header>

                    <div ref={scroller} className="bruno-scroll">
                        {messages.length === 0 ? (
                            <>
                                <div className="bruno-reply bruno-greeting">
                                    <p>{BRUNO_GREETING}</p>
                                </div>
                                <p className="mt-4 text-xs font-semibold text-[#888ea8]">Quick help for this page</p>
                                <div className="bruno-chips mt-2">
                                    {BRUNO_STARTER_CHIPS.map((chip) => (
                                        <button key={chip} type="button" className="bruno-chip" onClick={() => void send(chip)} disabled={pending}>
                                            <span className="bruno-chip-spark" aria-hidden="true">
                                                ✦
                                            </span>
                                            <span>{chip}</span>
                                        </button>
                                    ))}
                                </div>
                            </>
                        ) : (
                            <div className="flex flex-col gap-3">
                                <p className="bruno-day">Today</p>
                                {messages.map((message, index) =>
                                    message.role === 'user' ? (
                                        <div key={`${message.role}-${index}`} className="bruno-user-bubble bg-[#4361EE]">
                                            {message.content}
                                        </div>
                                    ) : (
                                        <div key={`${message.role}-${index}`} className="bruno-answer">
                                            <BrunoMascot stage={index === messages.length - 1 && !pending ? 'ready' : stage} size="reply" />
                                            <div className="min-w-0 flex-1">
                                                <div className="bruno-reply">{renderBrunoMarkdown(message.content)}</div>
                                                {index === messages.length - 1 && !pending ? (
                                                    <div className="bruno-feedback mt-2">
                                                        <span>Was this helpful?</span>
                                                        <button
                                                            type="button"
                                                            className={`bruno-feedback-icon${helpful === 'up' ? ' is-active' : ''}`}
                                                            aria-label="Helpful"
                                                            aria-pressed={helpful === 'up'}
                                                            onClick={() => setHelpful('up')}
                                                        >
                                                            👍
                                                        </button>
                                                        <button
                                                            type="button"
                                                            className={`bruno-feedback-icon${helpful === 'down' ? ' is-active' : ''}`}
                                                            aria-label="Not helpful"
                                                            aria-pressed={helpful === 'down'}
                                                            onClick={() => setHelpful('down')}
                                                        >
                                                            👎
                                                        </button>
                                                    </div>
                                                ) : null}
                                            </div>
                                        </div>
                                    ),
                                )}
                            </div>
                        )}

                        {pending ? (
                            <div className="bruno-answer mt-3" data-testid="bruno-thinking">
                                <BrunoMascot stage="thinking" size="reply" />
                                <div className="bruno-reply">
                                    <TevuLoader centered={false} size="sm" label="Bruno is thinking" labelBelow />
                                </div>
                            </div>
                        ) : null}
                    </div>

                    <form
                        className="bruno-composer"
                        onSubmit={(event) => {
                            event.preventDefault();
                            void send(draft);
                        }}
                    >
                        <label className="sr-only" htmlFor="bruno-input">
                            Message Bruno
                        </label>
                        <textarea
                            id="bruno-input"
                            data-testid="bruno-input"
                            className="form-input max-h-32 min-h-12 flex-1 resize-none py-3"
                            placeholder="Ask Bruno anything..."
                            rows={1}
                            maxLength={MAX_CHARS}
                            value={draft}
                            onChange={(event) => setDraft(event.target.value)}
                            onFocus={() => setFocused(true)}
                            onBlur={() => setFocused(false)}
                            onKeyDown={onKeyDown}
                        />
                        <button type="submit" className="btn btn-primary bruno-send" aria-label="Send" disabled={pending || draft.trim().length === 0}>
                            <IconSend className="h-5 w-5" />
                        </button>
                        <p className="bruno-footnote">Answers are based on your current screen. Company data stays private.</p>
                    </form>
                </section>
            ) : null}
        </>
    );
}

export default function BrunoAssistant() {
    const pathname = usePathname() || '/';
    const [mounted, setMounted] = useState(false);

    useEffect(() => {
        setMounted(true);
    }, []);

    if (!mounted || typeof document === 'undefined') {
        return null;
    }

    const target = document.querySelector('.main-section') ?? document.body;
    return createPortal(<BrunoAssistantFrame pathname={pathname} />, target);
}
