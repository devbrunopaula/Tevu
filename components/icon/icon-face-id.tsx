import { FC } from 'react';

interface IconFaceIdProps {
    className?: string;
}

const IconFaceId: FC<IconFaceIdProps> = ({ className }) => {
    return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-hidden="true">
            <path d="M7.5 3.75H6.2A2.45 2.45 0 0 0 3.75 6.2V7.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
            <path d="M16.5 3.75h1.3a2.45 2.45 0 0 1 2.45 2.45V7.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
            <path d="M7.5 20.25H6.2a2.45 2.45 0 0 1-2.45-2.45V16.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
            <path d="M16.5 20.25h1.3a2.45 2.45 0 0 0 2.45-2.45V16.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
            <path d="M9 10.1v1.35" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
            <path d="M15 10.1v1.35" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
            <path d="M12 10.15v2.7c0 .85.45 1.35 1.25 1.35" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
            <path d="M9.15 16.15c.85.8 1.75 1.15 2.85 1.15s2-.35 2.85-1.15" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
        </svg>
    );
};

export default IconFaceId;
