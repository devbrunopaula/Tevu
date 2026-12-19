'use client';
import { dropdownPopperClickShouldClose } from '@/lib/notifications/topbar-envelope-panel';
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { usePopper } from 'react-popper';

const Dropdown = (props: any, forwardedRef: any) => {
    const [visibility, setVisibility] = useState<any>(false);

    const referenceRef = useRef<any>();
    const popperRef = useRef<any>();

    const { styles, attributes } = usePopper(referenceRef.current, popperRef.current, {
        placement: props.placement || 'bottom-end',
        // Keep poppers in the document stacking tree (not viewport-fixed) so z-index
        // caps inside .chat-app / .mailbox-app reliably sit below the app header (z-40).
        strategy: 'absolute',
        modifiers: [
            {
                name: 'offset',
                options: {
                    offset: props.offset || [0],
                },
            },
        ],
    });

    const handleDocumentClick = (event: any) => {
        if (referenceRef.current.contains(event.target) || popperRef.current.contains(event.target)) {
            return;
        }

        setVisibility(false);
    };

    useEffect(() => {
        document.addEventListener('mousedown', handleDocumentClick);
        return () => {
            document.removeEventListener('mousedown', handleDocumentClick);
        };
    }, []);

    useImperativeHandle(forwardedRef, () => ({
        close() {
            setVisibility(false);
        },
    }));

    return (
        <>
            <button
                ref={referenceRef}
                type="button"
                className={props.btnClassName}
                aria-label={props.ariaLabel}
                onClick={() => setVisibility(!visibility)}
            >
                {props.button}
            </button>

            <div
                ref={popperRef}
                style={styles.popper}
                {...attributes.popper}
                className={props.popperClassName ?? 'z-50'}
                onClick={(event) => {
                    if (dropdownPopperClickShouldClose(event.target, props.closeOnContentClick)) {
                        setVisibility(false);
                    }
                }}
            >
                {visibility && props.children}
            </div>
        </>
    );
};

export default forwardRef(Dropdown);
