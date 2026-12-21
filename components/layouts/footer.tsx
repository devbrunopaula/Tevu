import { getTranslation } from '@/i18n';

const Footer = () => {
    const { t } = getTranslation();

    return (
        <div data-app-footer className="mt-auto px-6 pb-[7.5rem] pt-0 text-center dark:text-white-dark ltr:sm:text-left rtl:sm:text-right md:pb-6">
            © {new Date().getFullYear()} Tevu. {t('all_rights_reserved')}
        </div>
    );
};

export default Footer;
