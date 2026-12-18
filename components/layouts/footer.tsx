import { getTranslation } from '@/i18n';

const Footer = () => {
    const { t } = getTranslation();

    return (
        <div className="mt-auto p-6 pt-0 text-center dark:text-white-dark ltr:sm:text-left rtl:sm:text-right">
            © {new Date().getFullYear()} Tevu. {t('all_rights_reserved')}
        </div>
    );
};

export default Footer;
