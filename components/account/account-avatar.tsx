import { initialsFromName } from '@/lib/account/settings';

export default function AccountAvatar({ name, src, className }: { name: string; src: string | null | undefined; className: string }) {
    if (src) {
        return <img src={src} alt="" className={`${className} object-cover`} />;
    }
    return (
        <span aria-hidden="true" className={`grid place-content-center bg-white-light font-semibold text-primary dark:bg-dark/40 ${className}`}>
            {initialsFromName(name)}
        </span>
    );
}
