'use client';

import type { ReactNode } from 'react';

export function ResizableColumnHeader({
    label,
    resizable,
    active,
    onResizePointerDown,
    onResizeDoubleClick,
    noTruncate = false,
}: {
    label: ReactNode;
    resizable: boolean;
    active: boolean;
    onResizePointerDown: (event: React.PointerEvent<HTMLSpanElement>) => void;
    onResizeDoubleClick: (event: React.MouseEvent) => void;
    noTruncate?: boolean;
}) {
    return (
        <span className={`loads-col-header relative inline-flex w-full min-w-0 items-center ${noTruncate ? 'pr-1' : 'pr-2'}`}>
            <span className={`min-w-0 flex-1 ${noTruncate ? 'whitespace-nowrap' : 'truncate'}`}>{label}</span>
            {resizable ? (
                <span
                    role="separator"
                    aria-orientation="vertical"
                    aria-label="Resize column"
                    className={`loads-col-resize-handle ${active ? 'loads-col-resize-handle--active' : ''}`}
                    onPointerDown={onResizePointerDown}
                    onDoubleClick={onResizeDoubleClick}
                />
            ) : null}
        </span>
    );
}