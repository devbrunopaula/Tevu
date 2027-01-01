import { createElement, lazy, Suspense, type ComponentType } from 'react';

export default function dynamic<P extends object>(loader: () => Promise<{ default: ComponentType<P> } | ComponentType<P>>) {
    const Lazy = lazy(async () => {
        const loaded = await loader();
        if (typeof loaded === 'function') {
            return { default: loaded };
        }
        return loaded as { default: ComponentType<P> };
    });
    return function DynamicChart(props: P) {
        return createElement(Suspense, { fallback: null }, createElement(Lazy, props));
    };
}
