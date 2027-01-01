export function useRouter() {
    return {
        back() {},
        forward() {},
        refresh() {},
        push() {},
        replace() {},
        prefetch() {},
    };
}

export function usePathname() {
    return '/reports';
}

export function useSearchParams() {
    return new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search);
}
