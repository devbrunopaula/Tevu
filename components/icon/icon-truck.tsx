import { FC } from 'react';

interface IconTruckProps {
    className?: string;
}

/** Sidebar Loads icon: tractor-trailer profile, Vristo 20×20 stroke weight. */
const IconTruck: FC<IconTruckProps> = ({ className }) => {
    return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-hidden>
            <path
                d="M2 17H4.5M4.5 17H16M4.5 17V11.2C4.5 10.0799 4.5 9.51984 4.71799 9.09202C4.90973 8.71569 5.21569 8.40973 5.59202 8.21799C6.01984 8 6.5799 8 7.7 8H14.3C15.4201 8 15.9802 8 16.408 8.21799C16.7843 8.40973 17.0903 8.71569 17.282 9.09202C17.5 9.51984 17.5 10.0799 17.5 11.2V17M16 17H20M20 17H22M20 17V13.8C20 13.1199 20 12.7798 19.891 12.5025C19.7951 12.2615 19.6485 12.0469 19.4636 11.8739C19.2563 11.6805 18.9822 11.5547 18.434 11.3032L17.5 10.9M17.5 10.9L16.408 8.21799M17.5 10.9H14.3"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
            />
            <circle opacity="0.5" cx="7" cy="17" r="2" stroke="currentColor" strokeWidth="1.5" />
            <circle opacity="0.5" cx="18" cy="17" r="2" stroke="currentColor" strokeWidth="1.5" />
        </svg>
    );
};

export default IconTruck;