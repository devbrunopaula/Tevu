'use client';

import { BRUNO_GLOW, BRUNO_STAGE_SRC, type BrunoStage } from '@/components/assistant/bruno-mascot';
import { BRUNO_BLINK_LASH, BRUNO_LAUNCHER_BLINK, brunoBlinkLashPath, type BrunoMeasuredEye } from '@/lib/assistant/bruno-launcher-blink';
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

    const showBlink = blinking && !reducedMotion;

    return (
        <span
            className={`bruno-launcher-body${microGesture && !reducedMotion ? ' is-micro-gesture' : ''}${reducedMotion ? ' is-reduced-motion' : ''}`}
            data-bruno-launcher-pose={pose}
        >
            <span className="bruno-launcher-breathe">
                <span className="bruno-launcher-pose-stack" data-testid="bruno-launcher-poses">
                    {BRUNO_LAUNCHER_IDLE_POSES.map((stage) => (
                        <LauncherPoseLayer key={stage} stage={stage} active={pose === stage} blinking={showBlink && pose === stage} />
                    ))}
                </span>
            </span>
        </span>
    );
}

function LauncherPoseLayer({ stage, active, blinking }: { stage: BrunoLauncherIdlePose; active: boolean; blinking: boolean }) {
    const spec = BRUNO_LAUNCHER_BLINK[stage];

    return (
        <span className={`bruno-launcher-pose-wrap${active ? ' is-active' : ''}`} data-bruno-launcher-pose-layer={stage}>
            <img
                src={BRUNO_STAGE_SRC[stage]}
                alt=""
                draggable={false}
                data-bruno-stage={stage}
                className="bruno-mascot bruno-mascot-launcher bruno-launcher-pose"
                style={{ filter: BRUNO_GLOW[stage as BrunoStage] }}
            />
            <svg
                className={`bruno-launcher-blink${blinking ? ' is-blinking' : ''}`}
                viewBox={`0 0 ${spec.width} ${spec.height}`}
                preserveAspectRatio="xMidYMax meet"
                aria-hidden="true"
                focusable="false"
                data-testid={stage === 'idle' ? 'bruno-launcher-blink' : undefined}
            >
                <BrunoBlinkEye eye={spec.left} skin={spec.skin} />
                <BrunoBlinkEye eye={spec.right} skin={spec.skin} />
            </svg>
        </span>
    );
}

function BrunoBlinkEye({ eye, skin }: { eye: BrunoMeasuredEye; skin: string }) {
    return (
        <g className="bruno-blink-eye">
            <ellipse className="bruno-blink-lid" cx={eye.cx} cy={eye.cy} rx={eye.rx} ry={eye.ry} fill={skin} />
            <path className="bruno-blink-lash" d={brunoBlinkLashPath(eye)} stroke={BRUNO_BLINK_LASH} strokeWidth={1.6} strokeLinecap="round" fill="none" />
        </g>
    );
}