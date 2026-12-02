/**
 * Global configuration mirroring QuestPDF.Settings.
 */
export const Settings = {
    /**
     * Enables discovering and using OS-installed system fonts in addition to registered fonts.
     * Disabled by default for reproducible cloud/container PDFs.
     */
    useSystemFonts: false,

    /**
     * Optional directory scanned recursively for `.ttf` / `.otf` files when FontManager initializes.
     */
    fontDiscoveryPath: null as string | null,

    /**
     * Throws when a requested font family is neither registered nor available on the system.
     */
    throwOnMissingFontFamilies: false,

    /**
     * Enables detailed debug pointer traces on layout errors.
     */
    enableDetailedLayoutErrors: false,
};
