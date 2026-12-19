import { FC } from 'react';

interface IconShieldProps {
    className?: string;
}

const IconShield: FC<IconShieldProps> = ({ className }) => {
    return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" className={className}>
            <path
                d="M4 6.44719V11.9998C4 14.2507 5.32443 16.3293 7.43001 17.4808L9.69174 18.6724C11.0743 19.4134 12.7291 19.4134 14.1117 18.6724L16.3734 17.4808C18.479 16.3293 19.8034 14.2507 19.8034 11.9998V6.44719C19.8034 4.47983 17.7883 3.18528 15.9464 3.92908L13.5 4.90662C12.5479 5.28731 11.5071 5.28731 10.555 4.90662L8.10855 3.92908C6.26669 3.18528 4.25159 4.47983 4.25159 6.44719H4Z"
                stroke="currentColor"
                strokeWidth="1.5"
            />
        </svg>
    );
};

export default IconShield;