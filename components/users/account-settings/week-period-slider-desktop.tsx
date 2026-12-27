'use client';

import {
    WEEK_SLIDER_MARKS,
    sliderIndexToWeekStartDay,
    weekEndSliderIndex,
    weekStartDayToSliderIndex,
    type WeekStartDay,
} from '@/lib/account/week-definition';
import { MantineProvider, Slider, createTheme } from '@mantine/core';
import '@mantine/core/styles.layer.css';

const WEEK_PERIOD_MANTINE_THEME = createTheme({
    primaryColor: 'vristo',
    colors: {
        vristo: ['#eaf1ff', '#d4e2ff', '#a8c4ff', '#7ca5ff', '#5087ff', '#4361ee', '#3b56d6', '#3149b8', '#283c9a', '#1f2f7c'],
    },
});

const WEEK_END_MARKER_COLOR = '#e2a03f';

function WeekPeriodLegend() {
    return (
        <div className="mb-2 flex flex-wrap items-center gap-4 text-xs font-semibold">
            <span className="inline-flex items-center gap-2 text-black dark:text-white-light">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#4361ee]" aria-hidden />
                Starts
            </span>
            <span className="inline-flex items-center gap-2 text-black dark:text-white-light">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: WEEK_END_MARKER_COLOR }} aria-hidden />
                Ends
            </span>
        </div>
    );
}

function WeekEndMarker({ left }: { left: string }) {
    return (
        <div
            className="pointer-events-none absolute top-[14px] z-[1] h-4 w-4 -translate-x-1/2 rounded-full border-2 border-white shadow-sm dark:border-[#0e1726]"
            style={{ left, backgroundColor: WEEK_END_MARKER_COLOR }}
            aria-hidden
        />
    );
}

export function WeekPeriodSliderDesktop({
    weekStartDay,
    colorScheme,
    onChange,
}: {
    weekStartDay: WeekStartDay;
    colorScheme: 'light' | 'dark';
    onChange: (day: WeekStartDay) => void;
}) {
    const sliderValue = weekStartDayToSliderIndex(weekStartDay);
    const endMarkerIndex = weekEndSliderIndex(sliderValue);
    const endMarkerLeft = `${(endMarkerIndex / 6) * 100}%`;

    return (
        <MantineProvider theme={WEEK_PERIOD_MANTINE_THEME} forceColorScheme={colorScheme}>
            <div className="px-1 pb-1 pt-0">
                <WeekPeriodLegend />
                <div className="relative mt-6 px-2 pb-8 mb-2">
                    <WeekEndMarker left={endMarkerLeft} />
                    <Slider
                        aria-label="Week start day"
                        min={0}
                        max={6}
                        step={1}
                        value={sliderValue}
                        marks={[...WEEK_SLIDER_MARKS]}
                        restrictToMarks
                        label="Starts"
                        color="vristo"
                        styles={{
                            markLabel: {
                                marginTop: 10,
                                fontSize: 11,
                                fontWeight: 600,
                            },
                            thumb: {
                                borderWidth: 2,
                                boxShadow: '0 1px 4px rgba(0,0,0,0.18)',
                            },
                        }}
                        onChange={(value) => {
                            const next = sliderIndexToWeekStartDay(value);
                            if (next) {
                                onChange(next);
                            }
                        }}
                    />
                </div>
            </div>
        </MantineProvider>
    );
}