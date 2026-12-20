'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

const CANVAS = '#060818';

type OfficeTvPreviewProps = {
    initialTvMode?: boolean;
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

const OfficeTvPreview = ({ initialTvMode = false }: OfficeTvPreviewProps) => {
    const shellRef = useRef<HTMLDivElement>(null);
    const [tvOverlay, setTvOverlay] = useState(initialTvMode);
    const [nativeFullscreen, setNativeFullscreen] = useState(false);
    const [controlsVisible, setControlsVisible] = useState(true);
    const hideControlsTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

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
        : 'relative flex min-h-[min(100dvh,56.25vw)] w-full flex-col sm:min-h-[min(calc(100dvh-10rem),56.25vw)]';

    const fullscreenActive = tvOverlay || nativeFullscreen;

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
                    src="/images/office-hq-backdrop.jpg"
                    alt="Varius HQ empty stage backdrop"
                    className="h-full max-h-full w-full max-w-full object-contain"
                    draggable={false}
                />
            </div>

            <button
                type="button"
                onClick={() => void toggleTvMode()}
                className={`fixed right-4 top-4 z-[10000] rounded-full border border-white/10 bg-black/45 px-4 py-2 text-sm font-medium text-white/90 shadow-lg backdrop-blur-md transition-opacity duration-300 hover:bg-black/55 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40 ${
                    fullscreenActive && !controlsVisible ? 'pointer-events-none opacity-0' : 'opacity-100'
                }`}
                aria-label={fullscreenActive ? 'Exit TV fullscreen' : 'Enter TV fullscreen'}
            >
                {fullscreenActive ? 'Exit fullscreen' : 'TV fullscreen'}
            </button>
        </div>
    );
};

export default OfficeTvPreview;