export const IPAD_SPLASH_BACKGROUND = '#ffffff';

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
] as const;

function startupMedia(deviceWidth: number, deviceHeight: number, orientation: 'portrait' | 'landscape') {
    return `screen and (device-width: ${deviceWidth}px) and (device-height: ${deviceHeight}px) and (-webkit-device-pixel-ratio: 2) and (orientation: ${orientation})`;
}

export const IPAD_STARTUP_IMAGES: readonly IpadStartupImage[] = IPAD_SCREENS.flatMap((screen) => {
    const portraitWidth = screen.deviceWidth * 2;
    const portraitHeight = screen.deviceHeight * 2;
    return [
        {
            url: `/splash/${screen.id}-portrait.png`,
            width: portraitWidth,
            height: portraitHeight,
            media: startupMedia(screen.deviceWidth, screen.deviceHeight, 'portrait'),
        },
        {
            url: `/splash/${screen.id}-landscape.png`,
            width: portraitHeight,
            height: portraitWidth,
            media: startupMedia(screen.deviceWidth, screen.deviceHeight, 'landscape'),
        },
    ];
});
