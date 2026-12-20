'use client';

import { OFFICE_VIEW_IMAGES, type OfficeView } from '@/lib/office/view';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';

const CANVAS = '#060818';

type OfficeTvPreviewProps = {
    initialTvMode?: boolean;
    initialView?: OfficeView;
};

function requestElementFullscreen(el: HTMLElement) {
    const extended = el as HTMLElement & {
        webkitRequestFullscreen?: () => Promise<void> | void;
    };
    if (typeof el.requestFullscreen === 'function') {
        return el.requestFullscreen();
    }
    return extended.webkitRequestFullscreen?.();
}

function exitDocumentFullscreen() {
    const doc = document as Document & {
        webkitExitFullscreen?: () => Promise<void> | void;
    };
    if (typeof document.exitFullscreen === 'function') {
        return document.exitFullscreen();
    }
    return doc.webkitExitFullscreen?.();
}

function isDocumentFullscreen() {
    const doc = document as Document & { webkitFullscreenElement?: Element | null };
    return Boolean(document.fullscreenElement ?? doc.webkitFullscreenElement);
}

const controlsShellClass =
    'rounded-full border border-white/10 bg-black/45 shadow-lg backdrop-blur-md transition-opacity duration-300';

const OfficeTvPreview = ({ initialTvMode = false, initialView = 'hud' }: OfficeTvPreviewProps) => {
    const shellRef = useRef<HTMLDivElement>(null);
    const router = useRouter();
    const pathname = usePathname();
    const searchParams = useSearchParams();
    const [view, setView] = useState<OfficeView>(initialView);
    const [tvOverlay, setTvOverlay] = useState(initialTvMode);
    const [nativeFullscreen, setNativeFullscreen] = useState(false);
    const [controlsVisible, setControlsVisible] = useState(true);
    const hideControlsTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
        setView(initialView);
    }, [initialView]);

    const clearHideTimer = () => {
        if (hideControlsTimer.current) {
            clearTimeout(hideControlsTimer.current);
            hideControlsTimer.current = null;
        }
    };

    const scheduleHideControls = useCallback(() => {
        clearHideTimer();
        if (!tvOverlay && !nativeFullscreen) {
            setControlsVisible(true);
            return;
        }
        hideControlsTimer.current = setTimeout(() => setControlsVisible(false), 2800);
    }, [tvOverlay, nativeFullscreen]);

    const revealControls = useCallback(() => {
        setControlsVisible(true);
        scheduleHideControls();
    }, [scheduleHideControls]);

    const setOfficeView = useCallback(
        (next: OfficeView) => {
            setView(next);
            const params = new URLSearchParams(searchParams.toString());
            if (next === 'hud') {
                params.delete('view');
            } else {
                params.set('view', next);
            }
            const query = params.toString();
            router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
            revealControls();
        },
        [pathname, router, searchParams, revealControls],
    );

    const enterTvMode = useCallback(async () => {
        setTvOverlay(true);
        revealControls();
        const shell = shellRef.current;
        if (!shell) {
            return;
        }
        try {
            await requestElementFullscreen(shell);
        } catch {
            // Edge-to-edge overlay still hides Tevu chrome when Fullscreen API is unavailable.
        }
    }, [revealControls]);

    const exitTvMode = useCallback(async () => {
        setTvOverlay(false);
        setControlsVisible(true);
        clearHideTimer();
        if (isDocumentFullscreen()) {
            try {
                await exitDocumentFullscreen();
            } catch {
                // Overlay state already restored.
            }
        }
    }, []);

    const toggleTvMode = useCallback(() => {
        if (tvOverlay || nativeFullscreen) {
            void exitTvMode();
        } else {
            void enterTvMode();
        }
    }, [tvOverlay, nativeFullscreen, enterTvMode, exitTvMode]);

    useEffect(() => {
        if (initialTvMode) {
            void enterTvMode();
        }
    }, [initialTvMode, enterTvMode]);

    useEffect(() => {
        const onFullscreenChange = () => {
            const active = isDocumentFullscreen();
            setNativeFullscreen(active);
            if (!active) {
                setTvOverlay(false);
                setControlsVisible(true);
                clearHideTimer();
            }
        };
        document.addEventListener('fullscreenchange', onFullscreenChange);
        document.addEventListener('webkitfullscreenchange', onFullscreenChange);
        return () => {
            document.removeEventListener('fullscreenchange', onFullscreenChange);
            document.removeEventListener('webkitfullscreenchange', onFullscreenChange);
        };
    }, []);

    useEffect(() => {
        if (!tvOverlay && !nativeFullscreen) {
            setControlsVisible(true);
            clearHideTimer();
            return;
        }
        revealControls();
        window.addEventListener('mousemove', revealControls);
        window.addEventListener('keydown', revealControls);
        window.addEventListener('touchstart', revealControls);
        return () => {
            window.removeEventListener('mousemove', revealControls);
            window.removeEventListener('keydown', revealControls);
            window.removeEventListener('touchstart', revealControls);
            clearHideTimer();
        };
    }, [tvOverlay, nativeFullscreen, revealControls]);

    const shellClass = tvOverlay
        ? 'fixed inset-0 z-[9999] flex h-[100dvh] w-[100dvw] flex-col'
        : 'relative flex min-h-[100dvh] w-full flex-col';

    const fullscreenActive = tvOverlay || nativeFullscreen;
    const { src, alt } = OFFICE_VIEW_IMAGES[view];
    const controlsHidden = fullscreenActive && !controlsVisible;

    return (
        <div
            ref={shellRef}
            className={shellClass}
            style={{ backgroundColor: CANVAS }}
            onMouseMove={fullscreenActive ? revealControls : undefined}
            onTouchStart={fullscreenActive ? revealControls : undefined}
        >
            <div className="relative flex min-h-0 flex-1 items-center justify-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                    key={src}
                    src={src}
                    alt={alt}
                    className="h-full max-h-full w-full max-w-full object-contain"
                    draggable={false}
                />
            </div>

            <div
                className={`fixed right-4 top-4 z-[10000] flex items-center gap-2 transition-opacity duration-300 ${
                    controlsHidden ? 'pointer-events-none opacity-0' : 'opacity-100'
                }`}
            >
                <div
                    className={`${controlsShellClass} flex p-0.5 text-xs font-medium text-white/70`}
                    role="group"
                    aria-label="Office backdrop view"
                >
                    <button
                        type="button"
                        onClick={() => setOfficeView('hud')}
                        className={`rounded-full px-3 py-1.5 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40 ${
                            view === 'hud' ? 'bg-white/15 text-white' : 'hover:text-white/90'
                        }`}
                        aria-pressed={view === 'hud'}
                    >
                        Full HUD
                    </button>
                    <button
                        type="button"
                        onClick={() => setOfficeView('bots')}
                        className={`rounded-full px-3 py-1.5 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40 ${
                            view === 'bots' ? 'bg-white/15 text-white' : 'hover:text-white/90'
                        }`}
                        aria-pressed={view === 'bots'}
                    >
                        With Bots
                    </button>
                    <button
                        type="button"
                        onClick={() => setOfficeView('empty')}
                        className={`rounded-full px-3 py-1.5 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40 ${
                            view === 'empty' ? 'bg-white/15 text-white' : 'hover:text-white/90'
                        }`}
                        aria-pressed={view === 'empty'}
                    >
                        Empty Stage
                    </button>
                </div>

                <button
                    type="button"
                    onClick={() => void toggleTvMode()}
                    className={`${controlsShellClass} px-4 py-2 text-sm font-medium text-white/90 hover:bg-black/55 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40`}
                    aria-label={fullscreenActive ? 'Exit TV fullscreen' : 'Enter TV fullscreen'}
                >
                    {fullscreenActive ? 'Exit fullscreen' : 'TV fullscreen'}
                </button>
            </div>
        </div>
    );
};

export default OfficeTvPreview;