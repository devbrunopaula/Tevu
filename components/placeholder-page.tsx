import Link from 'next/link';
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
            <ul className="tevu-page-breadcrumb">
                <li>
                    <Link href="/" className="text-primary hover:underline">
                        Dashboard
                    </Link>
                </li>
                <li className="before:content-['/'] ltr:before:mr-2 rtl:before:ml-2">
                    <span className="text-white-dark">{title}</span>
                </li>
            </ul>
            <div className="tevu-page-header">
                <h1 className="tevu-page-title">{title}</h1>
                <p className="mt-2 max-w-3xl text-white-dark">{description}</p>
            </div>
            {children}
        </div>
    );
};

export default PlaceholderPage;
