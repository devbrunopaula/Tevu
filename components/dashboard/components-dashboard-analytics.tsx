'use client';
import Dropdown from '@/components/dropdown';
import IconChatDots from '@/components/icon/icon-chat-dots';
import IconChecks from '@/components/icon/icon-checks';
import IconChrome from '@/components/icon/icon-chrome';
import IconClock from '@/components/icon/icon-clock';
import IconCreditCard from '@/components/icon/icon-credit-card';
import IconFile from '@/components/icon/icon-file';
import IconGlobe from '@/components/icon/icon-globe';
import IconHorizontalDots from '@/components/icon/icon-horizontal-dots';
import IconLink from '@/components/icon/icon-link';
import IconMail from '@/components/icon/icon-mail';
import IconPlus from '@/components/icon/icon-plus';
import IconSafari from '@/components/icon/icon-safari';
import IconServer from '@/components/icon/icon-server';
import IconSquareCheck from '@/components/icon/icon-square-check';
import IconThumbUp from '@/components/icon/icon-thumb-up';
import IconTrendingUp from '@/components/icon/icon-trending-up';
import IconUsersGroup from '@/components/icon/icon-users-group';
import { useTranslation } from '@/components/i18n/use-translation';
import { IRootState } from '@/store';
import { ApexOptions } from 'apexcharts';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import React, { ReactNode, useEffect, useState } from 'react';
import PerfectScrollbar from 'react-perfect-scrollbar';
import { useSelector } from 'react-redux';

const ReactApexChart = dynamic(() => import('react-apexcharts'), { ssr: false });

type ChartType = 'line' | 'area' | 'bar';

const totalVisitSeries = [{ data: [21, 9, 36, 12, 44, 25, 59, 41, 66, 25] }];
const paidVisitSeries = [{ data: [22, 19, 30, 47, 32, 44, 34, 55, 41, 69] }];
const directVisitorData = [58, 44, 55, 57, 56, 61, 58, 63, 60, 66, 56, 63];
const organicVisitorData = [91, 76, 85, 101, 98, 87, 105, 91, 114, 94, 66, 70];
const MONTH_KEYS = ['month_jan', 'month_feb', 'month_mar', 'month_apr', 'month_may', 'month_jun', 'month_jul', 'month_aug', 'month_sep', 'month_oct', 'month_nov', 'month_dec'] as const;
const followersSeries = [{ data: [38, 60, 38, 52, 36, 40, 28] }];
const referralSeries = [{ data: [60, 28, 52, 38, 40, 36, 38] }];
const engagementSeries = [{ name: 'Sales', data: [28, 50, 36, 60, 38, 52, 38] }];

const sparklineTooltip: ApexOptions['tooltip'] = {
    x: { show: false },
    y: {
        title: {
            formatter: () => '',
        },
    },
};

function areaFill(isDark: boolean): ApexOptions['fill'] {
    return {
        type: 'gradient',
        gradient: {
            type: 'vertical',
            shadeIntensity: 1,
            inverseColors: false,
            opacityFrom: isDark ? 0.3 : 0.45,
            opacityTo: 0.05,
            stops: isDark ? [100, 100] : [45, 100],
        },
    };
}

function sparklineOptions(color: string, isDark: boolean, area = false): ApexOptions {
    const options: ApexOptions = {
        chart: {
            type: area ? 'area' : 'line',
            fontFamily: 'Nunito, sans-serif',
            sparkline: { enabled: true },
            toolbar: { show: false },
            dropShadow: {
                enabled: !area,
                top: 1,
                left: 1,
                blur: 3,
                color,
                opacity: 0.4,
            },
        },
        stroke: {
            curve: 'smooth',
            width: 2,
        },
        colors: [color],
        grid: {
            padding: area ? { top: 5 } : { top: 5, bottom: 5, left: 5, right: 5 },
        },
        tooltip: sparklineTooltip,
    };

    if (area) {
        options.fill = areaFill(isDark);
        options.yaxis = { show: false };
    }

    return options;
}

function DotsMenu({ isRtl, items }: { isRtl: boolean; items: string[] }) {
    return (
        <div className="dropdown">
            <Dropdown
                offset={[0, 5]}
                placement={isRtl ? 'bottom-start' : 'bottom-end'}
                btnClassName="hover:text-primary"
                button={<IconHorizontalDots className="h-5 w-5 text-black/70 hover:!text-primary dark:text-white/70" />}
            >
                <ul>
                    {items.map((item) => (
                        <li key={item}>
                            <button type="button">{item}</button>
                        </li>
                    ))}
                </ul>
            </Dropdown>
        </div>
    );
}

function DemoChart({
    ready,
    type,
    height,
    series,
    options,
    chartKey,
    className = '',
}: {
    ready: boolean;
    type: ChartType;
    height: number;
    series: ApexOptions['series'];
    options: ApexOptions;
    chartKey: string;
    className?: string;
}) {
    if (!ready) {
        return (
            <div className={`grid place-content-center bg-white-light/30 dark:bg-dark dark:bg-opacity-[0.08] ${className}`} style={{ minHeight: height }}>
                <span className="inline-flex h-5 w-5 animate-spin rounded-full border-2 border-black !border-l-transparent dark:border-white" />
            </div>
        );
    }

    return <ReactApexChart key={chartKey} series={series} options={options} type={type} height={height} width="100%" />;
}

const ComponentsDashboardAnalytics = ({ showBreadcrumb = true }: { showBreadcrumb?: boolean }) => {
    const { t } = useTranslation();
    const [isMounted, setIsMounted] = useState(false);
    const isDark = useSelector((state: IRootState) => state.themeConfig.theme === 'dark' || state.themeConfig.isDarkMode);
    const isRtl = useSelector((state: IRootState) => state.themeConfig.rtlClass) === 'rtl';

    useEffect(() => {
        setIsMounted(true);
    }, []);

    const themeKey = `${isDark ? 'dark' : 'light'}-${isRtl ? 'rtl' : 'ltr'}`;

    const totalVisitOptions = sparklineOptions('#009688', isDark);
    const paidVisitOptions = sparklineOptions('#e2a03f', isDark);
    const followersOptions = sparklineOptions('#4361ee', isDark, true);
    const referralOptions = sparklineOptions('#e7515a', isDark, true);
    const engagementOptions = sparklineOptions('#1abc9c', isDark, true);

    const uniqueVisitorOptions: ApexOptions = {
        chart: {
            height: 360,
            type: 'bar',
            fontFamily: 'Nunito, sans-serif',
            toolbar: { show: false },
            dropShadow: {
                enabled: true,
                blur: 3,
                color: '#515365',
                opacity: 0.4,
            },
        },
        dataLabels: { enabled: false },
        stroke: {
            width: 2,
            colors: ['transparent'],
        },
        colors: ['#5c1ac3', '#ffbb44'],
        plotOptions: {
            bar: {
                horizontal: false,
                columnWidth: '55%',
                borderRadius: 10,
            },
        },
        legend: {
            position: 'bottom',
            horizontalAlign: 'center',
            fontSize: '14px',
            itemMargin: {
                horizontal: 8,
                vertical: 8,
            },
        },
        grid: {
            borderColor: isDark ? '#191e3a' : '#e0e6ed',
            padding: { left: 20, right: 20 },
        },
        xaxis: {
            categories: MONTH_KEYS.map((key) => t(key)),
            axisBorder: {
                show: true,
                color: isDark ? '#3b3f5c' : '#e0e6ed',
            },
        },
        yaxis: {
            tickAmount: 6,
            opposite: isRtl,
            labels: {
                offsetX: isRtl ? -10 : 0,
            },
        },
        fill: {
            type: 'gradient',
            gradient: {
                shade: isDark ? 'dark' : 'light',
                type: 'vertical',
                shadeIntensity: 0.3,
                inverseColors: false,
                opacityFrom: 1,
                opacityTo: 0.8,
                stops: [0, 100],
            },
        },
        tooltip: {
            marker: { show: true },
            y: {
                formatter: (val: number) => `${val}`,
            },
        },
    };

    const activities: { key: string; iconClass: string; icon: ReactNode; title: ReactNode; date: string; line: boolean }[] = [
        {
            key: 'project',
            iconClass: 'bg-secondary text-white shadow shadow-secondary',
            icon: <IconPlus className="h-4 w-4" />,
            title: (
                <>
                    {t('dash_activity_project')} <span className="text-success">[VRISTO Admin Template]</span>
                </>
            ),
            date: '27 Feb, 2020',
            line: true,
        },
        {
            key: 'mail',
            iconClass: 'bg-success text-white shadow-success',
            icon: <IconMail className="h-4 w-4" />,
            title: (
                <>
                    {t('dash_activity_mail_lead')} <span className="text-white-dark">HR</span> {t('dash_activity_mail_and')} <span className="text-white-dark">Admin</span>
                </>
            ),
            date: '28 Feb, 2020',
            line: true,
        },
        {
            key: 'logs',
            iconClass: 'bg-primary text-white',
            icon: <IconChecks className="h-4 w-4" />,
            title: t('dash_activity_logs'),
            date: '27 Feb, 2020',
            line: true,
        },
        {
            key: 'task',
            iconClass: 'bg-danger text-white',
            icon: <IconChecks className="h-4 w-4" />,
            title: (
                <>
                    {t('dash_activity_task')} <span className="text-success">[Backup Files EOD]</span>
                </>
            ),
            date: '01 Mar, 2020',
            line: true,
        },
        {
            key: 'documents',
            iconClass: 'bg-warning text-white',
            icon: <IconFile className="h-4 w-4" />,
            title: (
                <>
                    {t('dash_activity_documents')} <span>Sara</span>
                </>
            ),
            date: '10 Mar, 2020',
            line: true,
        },
        {
            key: 'reboot',
            iconClass: 'bg-dark text-white',
            icon: <IconServer className="h-4 w-4" />,
            title: t('dash_activity_reboot'),
            date: '06 Apr, 2020',
            line: false,
        },
    ];

    return (
        <div>
            <ul className={`flex space-x-2 rtl:space-x-reverse ${showBreadcrumb ? '' : 'invisible'}`} aria-hidden={showBreadcrumb ? undefined : true}>
                <li>
                    <Link href="/" className="text-primary hover:underline">
                        {t('dashboard')}
                    </Link>
                </li>
                <li className="before:content-['/'] ltr:before:mr-1 rtl:before:ml-1">
                    <span>{t('analytics')}</span>
                </li>
            </ul>

            <div className="pt-5">
                <div className="mb-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                    <div className="panel h-full sm:col-span-2 lg:col-span-1">
                        <div className="mb-5 flex items-center justify-between dark:text-white-light">
                            <h5 className="text-lg font-semibold">{t('dash_statistics')}</h5>
                            <DotsMenu isRtl={isRtl} items={[t('dash_menu_this_week'), t('dash_menu_last_week'), t('dash_menu_this_month'), t('dash_menu_last_month')]} />
                        </div>
                        <div className="grid gap-8 text-sm font-bold text-[#515365] sm:grid-cols-2">
                            <div>
                                <div>
                                    <div>{t('dash_total_visits')}</div>
                                    <div className="text-lg text-[#f8538d]">423,964</div>
                                </div>
                                <div className="overflow-hidden">
                                    <DemoChart ready={isMounted} type="line" height={58} series={totalVisitSeries} options={totalVisitOptions} chartKey={`visits-${themeKey}`} />
                                </div>
                            </div>
                            <div>
                                <div>
                                    <div>{t('dash_paid_visits')}</div>
                                    <div className="text-lg text-[#f8538d]">7,929</div>
                                </div>
                                <div className="overflow-hidden">
                                    <DemoChart ready={isMounted} type="line" height={58} series={paidVisitSeries} options={paidVisitOptions} chartKey={`paid-${themeKey}`} />
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="panel h-full">
                        <div className="mb-5 flex items-center justify-between dark:text-white-light">
                            <h5 className="text-lg font-semibold">{t('dash_expenses')}</h5>
                            <DotsMenu isRtl={isRtl} items={[t('dash_menu_this_week'), t('dash_menu_last_week'), t('dash_menu_this_month'), t('dash_menu_last_month')]} />
                        </div>
                        <div className="my-10 text-3xl font-bold text-[#e95f2b]">
                            <span>$ 45,141</span>
                            <span className="text-sm text-black ltr:mr-1 rtl:ml-1 dark:text-white-light">{t('dash_this_week')} </span>
                            <IconTrendingUp className="inline h-5 w-5 text-success" />
                        </div>
                        <div className="flex items-center justify-between">
                            <div className="h-5 w-full overflow-hidden rounded-full bg-dark-light p-1 shadow-3xl dark:bg-dark-light/10 dark:shadow-none">
                                <div
                                    className="relative h-full w-full rounded-full bg-gradient-to-r from-[#4361ee] to-[#805dca] before:absolute before:inset-y-0 before:m-auto before:h-2 before:w-2 before:rounded-full before:bg-white ltr:before:right-0.5 rtl:before:left-0.5"
                                    style={{ width: '65%' }}
                                />
                            </div>
                            <span className="ltr:ml-5 rtl:mr-5 dark:text-white-light">57%</span>
                        </div>
                    </div>

                    <div
                        className="panel grid h-full grid-cols-1 content-between overflow-hidden before:absolute before:-right-44 before:bottom-0 before:top-0 before:m-auto before:h-96 before:w-96 before:rounded-full before:bg-[#1937cc]"
                        style={{ background: 'linear-gradient(0deg, #00c6fb -227%, #005bea)' }}
                    >
                        <div className="z-[7] mb-16 flex items-start justify-between text-white-light">
                            <h5 className="text-lg font-semibold">{t('dash_total_balance')}</h5>
                            <div className="relative whitespace-nowrap text-xl">
                                $ 41,741.42
                                <span className="mt-1 table rounded bg-[#4361ee] p-1 text-xs text-[#d3d3d3] ltr:ml-auto rtl:mr-auto">+ 2453</span>
                            </div>
                        </div>
                        <div className="z-10 flex items-center justify-between">
                            <div className="flex items-center justify-between">
                                <button type="button" className="place-content-center rounded p-1 text-white-light shadow-[0_0_2px_0_#bfc9d4] hover:bg-[#1937cc] ltr:mr-2 rtl:ml-2">
                                    <IconPlus className="h-5 w-5" />
                                </button>
                                <button type="button" className="grid place-content-center rounded p-1 text-white-light shadow-[0_0_2px_0_#bfc9d4] hover:bg-[#1937cc]">
                                    <IconCreditCard className="h-5 w-5" />
                                </button>
                            </div>
                            <button type="button" className="z-10 rounded p-1 text-white-light shadow-[0_0_2px_0_#bfc9d4] hover:bg-[#4361ee]">
                                {t('dash_upgrade')}
                            </button>
                        </div>
                    </div>
                </div>

                <div className="mb-6 grid gap-6 lg:grid-cols-3">
                    <div className="panel h-full p-0 lg:col-span-2">
                        <div className="mb-5 flex items-start justify-between border-b border-[#e0e6ed] p-5 dark:border-[#1b2e4b] dark:text-white-light">
                            <h5 className="text-lg font-semibold">{t('dash_unique_visitors')}</h5>
                            <DotsMenu isRtl={isRtl} items={[t('dash_menu_view'), t('dash_menu_update'), t('dash_menu_download')]} />
                        </div>
                        <div className="overflow-hidden">
                            <DemoChart
                                ready={isMounted}
                                type="bar"
                                height={360}
                                series={[
                                    { name: t('dash_direct'), data: directVisitorData },
                                    { name: t('dash_organic'), data: organicVisitorData },
                                ]}
                                options={uniqueVisitorOptions}
                                chartKey={`visitors-${themeKey}`}
                                className="min-h-[360px]"
                            />
                        </div>
                    </div>

                    <div className="panel h-full">
                        <div className="-mx-5 mb-5 flex items-start justify-between border-b border-[#e0e6ed] p-5 pt-0 dark:border-[#1b2e4b] dark:text-white-light">
                            <h5 className="text-lg font-semibold">{t('dash_activity_log')}</h5>
                            <DotsMenu isRtl={isRtl} items={[t('dash_view_all'), t('dash_mark_read')]} />
                        </div>
                        <PerfectScrollbar className="relative -mr-3 h-[360px] pr-3">
                            <div className="space-y-7">
                                {activities.map((item) => (
                                    <div className="flex" key={item.key}>
                                        <div
                                            className={`${item.line ? 'relative z-10 before:absolute before:left-4 before:top-10 before:h-[calc(100%-24px)] before:w-[2px] before:bg-white-dark/30' : ''} shrink-0 ltr:mr-2 rtl:ml-2`}
                                        >
                                            <div className={`flex h-8 w-8 items-center justify-center rounded-full ${item.iconClass}`}>{item.icon}</div>
                                        </div>
                                        <div>
                                            <h5 className="font-semibold dark:text-white-light">{item.title}</h5>
                                            <p className="text-xs text-white-dark">{item.date}</p>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </PerfectScrollbar>
                    </div>
                </div>

                <div className="mb-6 grid gap-6 sm:grid-cols-3 xl:grid-cols-5">
                    <div className="panel h-full sm:col-span-3 xl:col-span-2">
                        <div className="mb-5 flex items-start justify-between">
                            <h5 className="text-lg font-semibold dark:text-white-light">{t('dash_visitors_by_browser')}</h5>
                        </div>
                        <div className="flex flex-col space-y-5">
                            <BrowserRow
                                icon={<IconChrome className="h-5 w-5" />}
                                iconClass="bg-primary/10 text-primary dark:bg-primary dark:text-white-light"
                                name="Chrome"
                                percent="65%"
                                barClass="bg-gradient-to-r from-[#009ffd] to-[#2a2a72]"
                                width="65%"
                            />
                            <BrowserRow
                                icon={<IconSafari className="h-5 w-5" />}
                                iconClass="bg-danger/10 text-danger dark:bg-danger dark:text-white-light"
                                name="Safari"
                                percent="40%"
                                barClass="bg-gradient-to-r from-[#a71d31] to-[#3f0d12]"
                                width="40%"
                            />
                            <BrowserRow
                                icon={<IconGlobe className="h-5 w-5" />}
                                iconClass="bg-warning/10 text-warning dark:bg-warning dark:text-white-light"
                                name={t('dash_browser_others')}
                                percent="25%"
                                barClass="bg-gradient-to-r from-[#fe5f75] to-[#fc9842]"
                                width="25%"
                            />
                        </div>
                    </div>

                    <MetricChart
                        label={t('dash_followers')}
                        value="31.6K"
                        tone="bg-primary/10 text-primary dark:bg-primary dark:text-white-light"
                        icon={<IconUsersGroup className="h-5 w-5" />}
                        ready={isMounted}
                        series={followersSeries}
                        options={followersOptions}
                        chartKey={`followers-${themeKey}`}
                    />
                    <MetricChart
                        label={t('dash_referral')}
                        value="1,900"
                        tone="bg-danger/10 text-danger dark:bg-danger dark:text-white-light"
                        icon={<IconLink className="h-5 w-5" />}
                        ready={isMounted}
                        series={referralSeries}
                        options={referralOptions}
                        chartKey={`referral-${themeKey}`}
                    />
                    <MetricChart
                        label={t('dash_engagement')}
                        value="18.2%"
                        tone="bg-success/10 text-success dark:bg-success dark:text-white-light"
                        icon={<IconChatDots className="h-5 w-5" />}
                        ready={isMounted}
                        series={engagementSeries}
                        options={engagementOptions}
                        chartKey={`engagement-${themeKey}`}
                    />
                </div>

                <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
                    <div className="panel h-full">
                        <div className="-m-5 mb-5 flex items-start border-b border-[#e0e6ed] p-5 dark:border-[#1b2e4b]">
                            <div className="shrink-0 rounded-full ring-2 ring-white-light ltr:mr-4 rtl:ml-4 dark:ring-dark">
                                <img src="/assets/images/profile-1.jpeg" alt="Jimmy Turner" className="h-10 w-10 rounded-full object-cover" />
                            </div>
                            <div className="font-semibold">
                                <h6>Jimmy Turner</h6>
                                <p className="mt-1 text-xs text-white-dark">Monday, Nov 18</p>
                            </div>
                        </div>
                        <div>
                            <div className="pb-8 text-white-dark">
                                &quot;Duis aute irure dolor&quot; in reprehenderit in voluptate velit esse cillum &quot;dolore eu fugiat&quot; nulla pariatur. Excepteur sint occaecat cupidatat non
                                proident.
                            </div>
                            <div className="absolute bottom-0 -mx-5 flex w-full items-center justify-between p-5">
                                <div className="flex items-center">
                                    <IconThumbUp className="relative -top-0.5 inline h-5 w-5 text-info ltr:mr-1.5 rtl:ml-1.5" />
                                    <span className="dark:text-info">{t('dash_likes', { count: 551 })}</span>
                                </div>
                                <button type="button" className="flex items-center rounded-md bg-success/30 px-1.5 py-1 text-xs text-success hover:shadow-[0_10px_20px_-10px] hover:shadow-success">
                                    {t('dash_read_more')}
                                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 rtl:rotate-180 ltr:ml-1.5 rtl:mr-1.5">
                                        <path d="M11 19L17 12L11 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                                        <path opacity="0.5" d="M6.99976 19L12.9998 12L6.99976 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                                    </svg>
                                </button>
                            </div>
                        </div>
                    </div>

                    <div className="panel h-full">
                        <div className="-m-5 mb-5 flex items-center justify-between border-b border-[#e0e6ed] p-5 dark:border-[#1b2e4b]">
                            <div className="flex">
                                <div className="shrink-0 rounded-full ring-2 ring-white-light ltr:mr-4 rtl:ml-4 dark:ring-dark">
                                    <img src="/assets/images/g-8.png" alt="Dev Summit" className="h-10 w-10 rounded-full object-cover" />
                                </div>
                                <div className="font-semibold">
                                    <h6>Dev Summit - New York</h6>
                                    <p className="mt-1 text-xs text-white-dark">Bronx, NY</p>
                                </div>
                            </div>
                        </div>
                        <div className="pb-8 text-center font-semibold">
                            <div className="mb-4 text-primary">{t('dash_members_going', { count: 4 })}</div>
                            <div className="flex items-center justify-center gap-3 pb-8">
                                {['profile-1.jpeg', 'profile-2.jpeg', 'profile-3.jpeg', 'profile-4.jpeg'].map((file) => (
                                    <img
                                        key={file}
                                        className="h-10 w-10 overflow-hidden rounded-lg object-cover ring-2 ring-white-light dark:ring-dark"
                                        src={`/assets/images/${file}`}
                                        alt="Summit member"
                                    />
                                ))}
                            </div>
                            <div className="absolute bottom-0 -mx-5 flex w-full items-center justify-between p-5">
                                <button type="button" className="btn btn-secondary btn-lg w-full border-0 bg-gradient-to-r from-[#3d38e1] to-[#1e9afe]">
                                    {t('dash_view_details')}
                                </button>
                            </div>
                        </div>
                    </div>

                    <div className="panel h-full">
                        <div className="-m-5 mb-5 flex items-center justify-between border-b border-[#e0e6ed] p-5 dark:border-[#1b2e4b]">
                            <div className="flex font-semibold">
                                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-secondary text-white ltr:mr-4 rtl:ml-4">
                                    <span>FD</span>
                                </div>
                                <div>
                                    <h6>Figma Design</h6>
                                    <p className="mt-1 text-xs text-white-dark">Design Reset</p>
                                </div>
                            </div>
                            <DotsMenu isRtl={isRtl} items={[t('dash_view_project'), t('dash_edit_project'), t('dash_mark_done')]} />
                        </div>
                        <div className="group">
                            <div className="mb-5 text-white-dark">Doloribus nisi vel suscipit modi, optio ex repudiandae voluptatibus officiis commodi. Nesciunt quas aut neque incidunt!</div>
                            <div className="mb-2 flex items-center justify-between font-semibold">
                                <div className="flex items-center">
                                    <IconSquareCheck className="h-4 w-4 text-success" />
                                    <div className="text-xs ltr:ml-2 rtl:mr-2">{t('dash_tasks', { count: 5 })}</div>
                                </div>
                                <p className="text-primary">65%</p>
                            </div>
                            <div className="mb-5 h-2.5 rounded-full bg-dark-light p-0.5 dark:bg-dark-light/10">
                                <div className="h-full rounded-full bg-gradient-to-r from-[#1e9afe] to-[#60dfcd]" style={{ width: '65%' }} />
                            </div>
                            <div className="flex items-end justify-between">
                                <div className="flex items-center rounded-full bg-danger/20 px-2 py-1 text-xs font-semibold text-danger">
                                    <IconClock className="h-3 w-3 ltr:mr-1 rtl:ml-1" />
                                    {t('dash_days_left', { count: 3 })}
                                </div>
                                <div className="flex items-center justify-center group-hover:-space-x-2 rtl:space-x-reverse rtl:group-hover:space-x-reverse">
                                    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#bfc9d4] font-semibold text-white opacity-0 transition-all duration-300 group-hover:opacity-100 dark:bg-dark">
                                        +6
                                    </span>
                                    {['profile-6.jpeg', 'profile-7.jpeg', 'profile-8.jpeg'].map((file) => (
                                        <img
                                            key={file}
                                            className="h-9 w-9 rounded-full border-2 border-white object-cover transition-all duration-300 dark:border-dark"
                                            src={`/assets/images/${file}`}
                                            alt="Project teammate"
                                        />
                                    ))}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};

function BrowserRow({ icon, iconClass, name, percent, barClass, width }: { icon: ReactNode; iconClass: string; name: string; percent: string; barClass: string; width: string }) {
    return (
        <div className="flex items-center">
            <div className="h-9 w-9">
                <div className={`flex h-9 w-9 items-center justify-center rounded-xl ${iconClass}`}>{icon}</div>
            </div>
            <div className="w-full flex-initial px-3">
                <div className="w-summary-info mb-1 flex justify-between font-semibold text-white-dark">
                    <h6>{name}</h6>
                    <p className="text-xs ltr:ml-auto rtl:mr-auto">{percent}</p>
                </div>
                <div className="h-5 w-full overflow-hidden rounded-full bg-dark-light p-1 shadow-3xl dark:bg-dark-light/10 dark:shadow-none">
                    <div
                        className={`relative h-full w-full rounded-full before:absolute before:inset-y-0 before:m-auto before:h-2 before:w-2 before:rounded-full before:bg-white ltr:before:right-0.5 rtl:before:left-0.5 ${barClass}`}
                        style={{ width }}
                    />
                </div>
            </div>
        </div>
    );
}

function MetricChart({
    label,
    value,
    tone,
    icon,
    ready,
    series,
    options,
    chartKey,
}: {
    label: string;
    value: string;
    tone: string;
    icon: ReactNode;
    ready: boolean;
    series: ApexOptions['series'];
    options: ApexOptions;
    chartKey: string;
}) {
    return (
        <div className="panel h-full p-0">
            <div className="flex p-5">
                <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${tone}`}>{icon}</div>
                <div className="font-semibold ltr:ml-3 rtl:mr-3">
                    <p className="text-xl dark:text-white-light">{value}</p>
                    <h5 className="text-xs text-[#506690]">{label}</h5>
                </div>
            </div>
            <div className="h-40 overflow-hidden">
                <div className="absolute bottom-0 w-full">
                    <DemoChart ready={ready} type="area" height={160} series={series} options={options} chartKey={chartKey} />
                </div>
            </div>
        </div>
    );
}

export default ComponentsDashboardAnalytics;
