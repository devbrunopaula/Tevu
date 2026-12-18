import { ReactNode } from 'react';

type PlaceholderPageProps = {
    eyebrow: string;
    title: string;
    description: string;
    children?: ReactNode;
};

const PlaceholderPage = ({ eyebrow, title, description, children }: PlaceholderPageProps) => {
    return (
        <div>
            <div className="mb-6">
                <p className="text-xs font-semibold uppercase tracking-wide text-primary">{eyebrow}</p>
                <h1 className="mt-1 text-2xl font-bold text-black dark:text-white-light">{title}</h1>
                <p className="mt-2 max-w-3xl text-white-dark">{description}</p>
            </div>
            {children}
        </div>
    );
};

export default PlaceholderPage;
