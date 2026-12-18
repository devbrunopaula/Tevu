const iconOnLight = '/brand/tevu-logo/tevu-app-icon-dark-512-transparent.png';
const iconOnDark = '/brand/tevu-logo/tevu-app-icon-light-512-transparent.png';
const wordmarkOnLight = '/brand/tevu-logo/tevu-wordmark-for-light-backgrounds-transparent.png';
const wordmarkOnDark = '/brand/tevu-logo/tevu-wordmark-for-dark-backgrounds-transparent.png';
const lockupOnLight = '/brand/tevu-logo/tevu-horizontal-lockup-for-light-backgrounds-transparent.png';
const lockupOnDark = '/brand/tevu-logo/tevu-horizontal-lockup-for-dark-backgrounds-transparent.png';

type MarkProps = {
    className?: string;
};

export function TevuIcon({ className = '' }: MarkProps) {
    return (
        <>
            <img src={iconOnLight} alt="" className={`light-img ${className}`} />
            <img src={iconOnDark} alt="" className={`dark-img ${className}`} />
        </>
    );
}

export function TevuWordmark({ className = '' }: MarkProps) {
    return (
        <>
            <img src={wordmarkOnLight} alt="tevu" className={`light-img block w-auto ${className}`} />
            <img src={wordmarkOnDark} alt="tevu" className={`dark-img block w-auto ${className}`} />
        </>
    );
}

export function TevuLockup({ className = '' }: MarkProps) {
    return (
        <>
            <img src={lockupOnLight} alt="tevu" className={`light-img w-auto ${className}`} />
            <img src={lockupOnDark} alt="tevu" className={`dark-img w-auto ${className}`} />
        </>
    );
}

export function TevuLockupOnDark({ className = '' }: MarkProps) {
    return <img src={lockupOnDark} alt="tevu" className={`w-auto ${className}`} />;
}
