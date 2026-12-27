'use client';

import { initialsFromName } from '@/lib/account/settings';
import { chatAvatarSrc, type ChatViewer } from '@/lib/chat/view';
import React, { useLayoutEffect, useRef, useState } from 'react';

const skeletonClass = 'animate-pulse rounded-full bg-slate-200 dark:bg-slate-700';

function initialsBadgeClass(className: string) {
    return `grid place-content-center rounded-full bg-white-light font-semibold text-primary dark:bg-dark/40 ${className}`;
}

type ChatPersonAvatarProps = {
    name: string;
    path: string;
    loading?: boolean;
    className: string;
};

/** Avatar face for chat: pulsing skeleton while the photo loads, initials when there is no photo or on error. */
export function ChatPersonAvatar({ name, path, loading = false, className }: ChatPersonAvatarProps) {
    const trimmedPath = path?.trim() ?? '';
    const hasPhoto = Boolean(trimmedPath);
    const src = hasPhoto ? chatAvatarSrc(trimmedPath) : '';
    const [imageLoaded, setImageLoaded] = useState(false);
    const [imageFailed, setImageFailed] = useState(false);
    const imgRef = useRef<HTMLImageElement>(null);

    useLayoutEffect(() => {
        setImageLoaded(false);
        setImageFailed(false);
    }, [src]);

    useLayoutEffect(() => {
        if (!hasPhoto || imageFailed) {
            return;
        }
        const img = imgRef.current;
        if (img?.complete && img.naturalWidth > 0) {
            setImageLoaded(true);
        }
    }, [src, hasPhoto, imageFailed]);

    if (loading) {
        return <span className={`${className} ${skeletonClass}`} data-chat-avatar="skeleton" aria-hidden="true" />;
    }

    if (!hasPhoto || imageFailed) {
        return (
            <span aria-hidden="true" className={initialsBadgeClass(className)} data-chat-avatar="initials">
                {initialsFromName(name)}
            </span>
        );
    }

    return (
        <span className={`relative inline-flex shrink-0 ${className}`} data-chat-avatar="photo">
            {!imageLoaded ? <span className={`absolute inset-0 ${skeletonClass}`} data-chat-avatar="skeleton" aria-hidden="true" /> : null}
            <img
                ref={imgRef}
                src={src}
                alt=""
                onLoad={() => setImageLoaded(true)}
                onError={() => setImageFailed(true)}
                className={`h-full w-full rounded-full object-cover transition-opacity duration-150 ${imageLoaded ? 'opacity-100' : 'opacity-0'}`}
            />
        </span>
    );
}

export function ChatViewerAvatar({ viewer, loading, className }: { viewer: ChatViewer; loading: boolean; className: string }) {
    return <ChatPersonAvatar name={viewer.name} path={viewer.path ?? ''} loading={loading} className={className} />;
}