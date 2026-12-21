'use client';

import { BRUNO_GLOW, BRUNO_STAGE_SRC, type BrunoStage } from '@/components/assistant/bruno-mascot';
import {
    BRUNO_LAUNCHER_IDLE_POSES,
    BRUNO_LAUNCHER_MICRO_GESTURE_MS,
    brunoNextBlinkDelayMs,
    brunoNextLauncherPose,
    brunoNextPoseDelayMs,
    type BrunoLauncherIdlePose,
} from '@/lib/assistant/bruno-launcher-idle';
import React, { useEffect, useState } from 'react';

function usePrefersReducedMotion(): boolean {
    const [reduced, setReduced] = useState(false);

    useEffect(() => {
        const media = window.matchMedia('(prefers-reduced-motion: reduce)');
        const sync = () => setReduced(media.matches);
        sync();
        media.addEventListener('change', sync);
        return () => media.removeEventListener('change', sync);
    }, []);

    return reduced;
}

export function BrunoLauncherMascot() {
    const reducedMotion = usePrefersReducedMotion();
    const [pose, setPose] = useState<BrunoLauncherIdlePose>('idle');
    const [blinking, setBlinking] = useState(false);
    const [microGesture, setMicroGesture] = useState(false);
    useEffect(() => {
        for (const stage of BRUNO_LAUNCHER_IDLE_POSES) {
            const img = new Image();
            img.src = BRUNO_STAGE_SRC[stage];
        }
    }, []);

    useEffect(() => {
        if (reducedMotion) {
            return;
        }

        let poseTimer: ReturnType<typeof setTimeout> | undefined;
        let blinkTimer: ReturnType<typeof setTimeout> | undefined;
        let gestureTimer: ReturnType<typeof setTimeout> | undefined;
        let blinkEnd: ReturnType<typeof setTimeout> | undefined;
        let gestureEnd: ReturnType<typeof setTimeout> | undefined;
        let disposed = false;

        const schedulePose = () => {
            poseTimer = setTimeout(() => {
                if (disposed) {
                    return;
                }
                setPose((current) => brunoNextLauncherPose(current));
                schedulePose();
            }, brunoNextPoseDelayMs());
        };

        const scheduleBlink = () => {
            blinkTimer = setTimeout(() => {
                if (disposed) {
                    return;
                }
                setBlinking(true);
                blinkEnd = setTimeout(() => {
                    if (!disposed) {
                        setBlinking(false);
                    }
                    scheduleBlink();
                }, 160);
            }, brunoNextBlinkDelayMs());
        };

        const scheduleGesture = () => {
            gestureTimer = setTimeout(() => {
                if (disposed) {
                    return;
                }
                setMicroGesture(true);
                gestureEnd = setTimeout(() => {
                    if (!disposed) {
                        setMicroGesture(false);
                    }
                    scheduleGesture();
                }, 1_200);
            }, BRUNO_LAUNCHER_MICRO_GESTURE_MS);
        };

        schedulePose();
        scheduleBlink();
        scheduleGesture();

        return () => {
            disposed = true;
            clearTimeout(poseTimer);
            clearTimeout(blinkTimer);
            clearTimeout(gestureTimer);
            clearTimeout(blinkEnd);
            clearTimeout(gestureEnd);
        };
    }, [reducedMotion]);

    return (
        <span
            className={`bruno-launcher-body${microGesture && !reducedMotion ? ' is-micro-gesture' : ''}${reducedMotion ? ' is-reduced-motion' : ''}`}
            data-bruno-launcher-pose={pose}
        >
            <span className="bruno-launcher-breathe">
                <span className="bruno-launcher-pose-stack" data-testid="bruno-launcher-poses">
                    {BRUNO_LAUNCHER_IDLE_POSES.map((stage) => (
                        <LauncherPoseImage key={stage} stage={stage} active={pose === stage} />
                    ))}
                    <svg
                    className={`bruno-launcher-blink${blinking && !reducedMotion ? ' is-blinking' : ''}`}
                    viewBox="0 0 216 363"
                    preserveAspectRatio="xMidYMax meet"
                    aria-hidden="true"
                    focusable="false"
                    data-testid="bruno-launcher-blink"
                >
                    <ellipse className="bruno-blink-lid" cx="74" cy="99" rx="15" ry="17" />
                    <ellipse className="bruno-blink-lid" cx="126" cy="97" rx="15" ry="17" />
                    </svg>
                </span>
            </span>
        </span>
    );
}

function LauncherPoseImage({ stage, active }: { stage: BrunoLauncherIdlePose; active: boolean }) {
    return (
        <img
            src={BRUNO_STAGE_SRC[stage]}
            alt=""
            draggable={false}
            data-bruno-stage={stage}
            data-bruno-launcher-pose-layer={stage}
            className={`bruno-mascot bruno-mascot-launcher bruno-launcher-pose${active ? ' is-active' : ''}`}
            style={{ filter: BRUNO_GLOW[stage as BrunoStage] }}
        />
    );
}