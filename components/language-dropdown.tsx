'use client';
import Dropdown from '@/components/dropdown';
import IconCaretDown from '@/components/icon/icon-caret-down';
import { useTranslation } from '@/components/i18n/use-translation';
import { SIGN_IN_LANGUAGE_BUTTON_CLASS } from '@/lib/auth/passkey-styles';
import { IRootState } from '@/store';
import { useRouter } from 'next/navigation';
import { useSelector } from 'react-redux';

interface LanguageDropdownProps {
    className?: string;
    variant?: 'default' | 'sign-in';
}

const LanguageDropdown = ({ className = '', variant = 'default' }: LanguageDropdownProps) => {
    const router = useRouter();
    const { t, locale, setLocale: persistLocale } = useTranslation();
    const isRtl = useSelector((state: IRootState) => state.themeConfig.rtlClass) === 'rtl';
    const themeConfig = useSelector((state: IRootState) => state.themeConfig);
    const language = locale || 'en';

    const setLocale = (flag: string) => {
        persistLocale(flag);
        router.refresh();
    };

    return (
        <div className={`dropdown ${className}`}>
            <Dropdown
                offset={[0, 8]}
                placement={`${isRtl ? 'bottom-start' : 'bottom-end'}`}
                btnClassName={
                    variant === 'sign-in'
                        ? SIGN_IN_LANGUAGE_BUTTON_CLASS
                        : 'flex items-center gap-2.5 rounded-lg border border-white-dark/30 bg-white px-2 py-1.5 text-white-dark hover:border-primary hover:text-primary dark:bg-black'
                }
                button={
                    <>
                        {variant === 'sign-in' ? <span className="sr-only sm:hidden">{t('language')}</span> : null}
                        <div>
                            <img src={`/assets/images/flags/${language.toUpperCase()}.svg`} alt="" className="h-5 w-5 rounded-full object-cover" />
                        </div>
                        <div className={variant === 'sign-in' ? 'hidden text-base font-bold uppercase sm:block' : 'text-base font-bold uppercase'}>{language}</div>
                        <span className={variant === 'sign-in' ? 'hidden shrink-0 sm:inline-flex' : 'shrink-0'}>
                            <IconCaretDown />
                        </span>
                    </>
                }
            >
                <ul className="grid w-[280px] grid-cols-2 gap-2 !px-2 font-semibold text-dark dark:text-white-dark dark:text-white-light/90">
                    {themeConfig.languageList.map((item: { code: string; name: string }) => {
                        return (
                            <li key={item.code}>
                                <button
                                    type="button"
                                    className={`flex w-full rounded-lg hover:text-primary ${language === item.code ? 'bg-primary/10 text-primary' : ''}`}
                                    onClick={() => setLocale(item.code)}
                                >
                                    <img src={`/assets/images/flags/${item.code.toUpperCase()}.svg`} alt="" className="h-5 w-5 rounded-full object-cover" />
                                    <span className="ltr:ml-3 rtl:mr-3">{item.name}</span>
                                </button>
                            </li>
                        );
                    })}
                </ul>
            </Dropdown>
        </div>
    );
};

export default LanguageDropdown;
