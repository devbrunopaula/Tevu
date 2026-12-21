'use client';

import type { ReactNode } from 'react';

export function ResizableColumnHeader({
    label,
    resizable,
    active,
    onResizePointerDown,
    onResizeDoubleClick,
}: {
    label: ReactNode;
    resizable: boolean;
    active: boolean;
    onResizePointerDown: (event: React.PointerEvent<HTMLSpanElement>) => void;
    onResizeDoubleClick: (event: React.MouseEvent) => void;
}) {
    return (
        <span className="loads-col-header relative inline-flex w-full min-w-0 items-center pr-2">
            <span className="min-w-0 flex-1 truncate">{label}</span>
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