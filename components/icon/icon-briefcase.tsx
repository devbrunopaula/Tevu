import { FC } from 'react';

interface IconBriefcaseProps {
    className?: string;
}

const IconBriefcase: FC<IconBriefcaseProps> = ({ className }) => {
    return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" className={className}>
            <path
                d="M3 7.5C3 6.11929 4.11929 5 5.5 5H8.25V4.5C8.25 3.67157 8.92157 3 9.75 3H14.25C15.0784 3 15.75 3.67157 15.75 4.5V5H18.5C19.8807 5 21 6.11929 21 7.5V18.5C21 19.8807 19.8807 21 18.5 21H5.5C4.11929 21 3 19.8807 3 18.5V7.5Z"
                stroke="currentColor"
                strokeWidth="1.5"
            />
            <path opacity="0.5" d="M8.25 5H15.75V7.5H8.25V5Z" stroke="currentColor" strokeWidth="1.5" />
            <path opacity="0.5" d="M3 10H21" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
    );
};

export default IconBriefcase;