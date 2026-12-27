'use client';

import { createContext, useContext, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export const LOADS_PAGE_TITLE = 'text-[30px] font-bold leading-none text-[#0e1726] dark:text-white-light lg:text-2xl lg:leading-[33px]';

type ChromeSlots = {
    title: HTMLDivElement | null;
    desktop: HTMLDivElement | null;
    mobile: HTMLDivElement | null;
};

const LoadsChromeSlotContext = createContext<ChromeSlots | null>(null);

export function LoadsChromeSlots({ children }: { children: (slots: ChromeSlots, bind: {
    title: (node: HTMLDivElement | null) => void;
    desktop: (node: HTMLDivElement | null) => void;
    mobile: (node: HTMLDivElement | null) => void;
}) => ReactNode }) {
    const [title, setTitle] = useState<HTMLDivElement | null>(null);
    const [desktop, setDesktop] = useState<HTMLDivElement | null>(null);
    const [mobile, setMobile] = useState<HTMLDivElement | null>(null);
    const slots = { title, desktop, mobile };
    return (
        <LoadsChromeSlotContext.Provider value={slots}>
            {children(slots, { title: setTitle, desktop: setDesktop, mobile: setMobile })}
        </LoadsChromeSlotContext.Provider>
    );
}

export function LoadsTabHeader({ title, actions }: { title: ReactNode; actions?: () => ReactNode }) {
    const slots = useContext(LoadsChromeSlotContext);
    if (!slots) {
        return null;
    }
    return (
        <>
            {slots.title ? createPortal(title, slots.title) : null}
            {slots.desktop && actions ? createPortal(actions(), slots.desktop) : null}
            {slots.mobile && actions ? createPortal(actions(), slots.mobile) : null}
        </>
    );
}
