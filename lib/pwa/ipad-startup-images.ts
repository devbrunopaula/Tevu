export const IPAD_SPLASH_BACKGROUND = '#001C56';

export type IpadStartupImage = {
    url: string;
    width: number;
    height: number;
    media: string;
};

/**
 * Modern iPad logical points in portrait. Pixel size is 2x.
 * device-width and device-height stay in the portrait orientation; the
 * orientation media feature selects the matching image.
 */
const IPAD_SCREENS = [
    { id: 'ipad-mini-8.3', deviceWidth: 744, deviceHeight: 1133 },
    { id: 'ipad-10.2', deviceWidth: 810, deviceHeight: 1080 },
    { id: 'ipad-10.9', deviceWidth: 820, deviceHeight: 1180 },
    { id: 'ipad-11', deviceWidth: 834, deviceHeight: 1194 },
    { id: 'ipad-11-m4', deviceWidth: 834, deviceHeight: 1210 },
    { id: 'ipad-12.9', deviceWidth: 1024, deviceHeight: 1366 },
    { id: 'ipad-13', deviceWidth: 1032, deviceHeight: 1376 },
    { id: 'ipad-11-more-space', deviceWidth: 954, deviceHeight: 1373 },
    { id: 'ipad-11-m4-more-space', deviceWidth: 954, deviceHeight: 1384 },
    { id: 'ipad-12.9-more-space', deviceWidth: 1192, deviceHeight: 1590 },
    { id: 'ipad-13-more-space', deviceWidth: 1202, deviceHeight: 1602 },
] as const;

function portraitStartupMedia(deviceWidth: number, deviceHeight: number) {
    return `screen and (device-width: ${deviceWidth}px) and (device-height: ${deviceHeight}px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)`;
}

function landscapeStartupMedia(deviceWidth: number, deviceHeight: number) {
    const portraitOrdered = `screen and (device-width: ${deviceWidth}px) and (device-height: ${deviceHeight}px) and (-webkit-device-pixel-ratio: 2) and (orientation: landscape)`;
    const swapped = `screen and (device-width: ${deviceHeight}px) and (device-height: ${deviceWidth}px) and (-webkit-device-pixel-ratio: 2) and (orientation: landscape)`;
    return `${portraitOrdered}, ${swapped}`;
}

export const IPAD_STARTUP_IMAGES: readonly IpadStartupImage[] = IPAD_SCREENS.flatMap((screen) => {
    const portraitWidth = screen.deviceWidth * 2;
    const portraitHeight = screen.deviceHeight * 2;
    return [
        {
            url: `/splash/${screen.id}-portrait.png`,
            width: portraitWidth,
            height: portraitHeight,
            media: portraitStartupMedia(screen.deviceWidth, screen.deviceHeight),
        },
        {
            url: `/splash/${screen.id}-landscape.png`,
            width: portraitHeight,
            height: portraitWidth,
            media: landscapeStartupMedia(screen.deviceWidth, screen.deviceHeight),
        },
    ];
});
