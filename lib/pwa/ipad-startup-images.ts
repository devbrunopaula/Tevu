export const IPAD_SPLASH_BACKGROUND = '#001C56';

export type AppleStartupImage = {
    url: string;
    width: number;
    height: number;
    media: string;
};

/** @deprecated Use AppleStartupImage. Kept so existing imports stay valid. */
export type IpadStartupImage = AppleStartupImage;

type StartupScreen = {
    id: string;
    deviceWidth: number;
    deviceHeight: number;
    pixelRatio: 2 | 3;
};

/**
 * Modern iPad logical points in portrait. Pixel size is 2x.
 * device-width and device-height stay in the portrait orientation; the
 * orientation media feature selects the matching image.
 *
 * iPadOS has shipped both portrait-ordered and orientation-swapped
 * device-width/device-height values. Each landscape image is therefore
 * registered twice as separate link tags — iOS startup matching does not
 * reliably honor comma-separated media lists.
 */
const IPAD_SCREENS: readonly StartupScreen[] = [
    { id: 'ipad-9.7', deviceWidth: 768, deviceHeight: 1024, pixelRatio: 2 },
    { id: 'ipad-mini-8.3', deviceWidth: 744, deviceHeight: 1133, pixelRatio: 2 },
    { id: 'ipad-10.2', deviceWidth: 810, deviceHeight: 1080, pixelRatio: 2 },
    { id: 'ipad-10.5', deviceWidth: 834, deviceHeight: 1112, pixelRatio: 2 },
    { id: 'ipad-10.9', deviceWidth: 820, deviceHeight: 1180, pixelRatio: 2 },
    { id: 'ipad-11', deviceWidth: 834, deviceHeight: 1194, pixelRatio: 2 },
    { id: 'ipad-11-m4', deviceWidth: 834, deviceHeight: 1210, pixelRatio: 2 },
    { id: 'ipad-12.9', deviceWidth: 1024, deviceHeight: 1366, pixelRatio: 2 },
    { id: 'ipad-13', deviceWidth: 1032, deviceHeight: 1376, pixelRatio: 2 },
    { id: 'ipad-11-more-space', deviceWidth: 954, deviceHeight: 1373, pixelRatio: 2 },
    { id: 'ipad-11-m4-more-space', deviceWidth: 954, deviceHeight: 1384, pixelRatio: 2 },
    { id: 'ipad-12.9-more-space', deviceWidth: 1192, deviceHeight: 1590, pixelRatio: 2 },
    { id: 'ipad-13-more-space', deviceWidth: 1202, deviceHeight: 1602, pixelRatio: 2 },
];

const IPHONE_SCREENS: readonly StartupScreen[] = [
    { id: 'iphone-se', deviceWidth: 320, deviceHeight: 568, pixelRatio: 2 },
    { id: 'iphone-8', deviceWidth: 375, deviceHeight: 667, pixelRatio: 2 },
    { id: 'iphone-8-plus', deviceWidth: 414, deviceHeight: 736, pixelRatio: 3 },
    { id: 'iphone-x', deviceWidth: 375, deviceHeight: 812, pixelRatio: 3 },
    { id: 'iphone-xr', deviceWidth: 414, deviceHeight: 896, pixelRatio: 2 },
    { id: 'iphone-xs-max', deviceWidth: 414, deviceHeight: 896, pixelRatio: 3 },
    { id: 'iphone-12-mini', deviceWidth: 360, deviceHeight: 780, pixelRatio: 3 },
    { id: 'iphone-12', deviceWidth: 390, deviceHeight: 844, pixelRatio: 3 },
    { id: 'iphone-12-pro-max', deviceWidth: 428, deviceHeight: 926, pixelRatio: 3 },
    { id: 'iphone-14-pro', deviceWidth: 393, deviceHeight: 852, pixelRatio: 3 },
    { id: 'iphone-14-pro-max', deviceWidth: 430, deviceHeight: 932, pixelRatio: 3 },
    { id: 'iphone-16-pro', deviceWidth: 402, deviceHeight: 874, pixelRatio: 3 },
    { id: 'iphone-16-pro-max', deviceWidth: 440, deviceHeight: 956, pixelRatio: 3 },
];

function startupMedia(deviceWidth: number, deviceHeight: number, pixelRatio: number, orientation: 'portrait' | 'landscape') {
    return `screen and (device-width: ${deviceWidth}px) and (device-height: ${deviceHeight}px) and (-webkit-device-pixel-ratio: ${pixelRatio}) and (orientation: ${orientation})`;
}

function imagesForScreens(screens: readonly StartupScreen[]): AppleStartupImage[] {
    return screens.flatMap((screen) => {
        const portraitWidth = screen.deviceWidth * screen.pixelRatio;
        const portraitHeight = screen.deviceHeight * screen.pixelRatio;
        const portrait: AppleStartupImage = {
            url: `/splash/${screen.id}-portrait.png`,
            width: portraitWidth,
            height: portraitHeight,
            media: startupMedia(screen.deviceWidth, screen.deviceHeight, screen.pixelRatio, 'portrait'),
        };
        const landscapePortraitOrdered: AppleStartupImage = {
            url: `/splash/${screen.id}-landscape.png`,
            width: portraitHeight,
            height: portraitWidth,
            media: startupMedia(screen.deviceWidth, screen.deviceHeight, screen.pixelRatio, 'landscape'),
        };
        const landscapeSwapped: AppleStartupImage = {
            url: `/splash/${screen.id}-landscape.png`,
            width: portraitHeight,
            height: portraitWidth,
            media: startupMedia(screen.deviceHeight, screen.deviceWidth, screen.pixelRatio, 'landscape'),
        };
        return [portrait, landscapePortraitOrdered, landscapeSwapped];
    });
}

export const IPAD_STARTUP_IMAGES: readonly AppleStartupImage[] = imagesForScreens(IPAD_SCREENS);
export const IPHONE_STARTUP_IMAGES: readonly AppleStartupImage[] = imagesForScreens(IPHONE_SCREENS);
export const APPLE_STARTUP_IMAGES: readonly AppleStartupImage[] = [...IPAD_STARTUP_IMAGES, ...IPHONE_STARTUP_IMAGES];

export const IPAD_SPLASH_SCREENS = IPAD_SCREENS;
export const IPHONE_SPLASH_SCREENS = IPHONE_SCREENS;
