import { ReactNode } from 'react';

const LoadsHeader = ({ title, description, action }: { title: string; description: string; action?: ReactNode }) => {
    return (
        <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-primary">Dashve — built for Landstar BCOs</p>
                <h1 className="mt-1 text-2xl font-bold text-black dark:text-white-light">{title}</h1>
                <p className="mt-2 max-w-3xl text-white-dark">{description}</p>
            </div>
            {action}
        </div>
    );
};

export default LoadsHeader;
