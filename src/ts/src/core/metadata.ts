import type { Color } from './color.js';

export enum ContentDirection {
    LeftToRight = 'LeftToRight',
    RightToLeft = 'RightToLeft',
}

export enum HorizontalAlignment {
    Left = 'Left',
    Center = 'Center',
    Right = 'Right',
}

export enum VerticalAlignment {
    Top = 'Top',
    Middle = 'Middle',
    Bottom = 'Bottom',
}

export enum TextHorizontalAlignment {
    Left = 'Left',
    Center = 'Center',
    Right = 'Right',
    Justify = 'Justify',
    Start = 'Start',
    End = 'End',
}

export enum TextDecorationStyle {
    Solid = 'Solid',
    Double = 'Double',
    Dotted = 'Dotted',
    Dashed = 'Dashed',
    Wavy = 'Wavy',
}

export enum TextInjectedElementAlignment {
    AboveBaseline = 'AboveBaseline',
    Middle = 'Middle',
    BelowBaseline = 'BelowBaseline',
}

export enum InlinedAlignment {
    Left = 'Left',
    Center = 'Center',
    Right = 'Right',
    Justify = 'Justify',
    SpaceAround = 'SpaceAround',
}

export enum ImageScaling {
    Resize = 'Resize',
    FitWidth = 'FitWidth',
    FitHeight = 'FitHeight',
    FitArea = 'FitArea',
    FitUnproportionally = 'FitUnproportionally',
}

export enum ImageCompressionQuality {
    VeryLow = 'VeryLow',
    Low = 'Low',
    Medium = 'Medium',
    High = 'High',
    VeryHigh = 'VeryHigh',
    Best = 'Best',
}

export enum ImageFormat {
    Png = 'Png',
    Jpeg = 'Jpeg',
    Webp = 'Webp',
}

export interface ImageGenerationSettings {
    imageFormat?: ImageFormat;
    imageCompressionQuality?: ImageCompressionQuality;
    rasterDpi?: number;
    useTransparentBackground?: boolean;
}

export const DEFAULT_IMAGE_GENERATION_SETTINGS: Required<ImageGenerationSettings> = {
    imageFormat: ImageFormat.Png,
    imageCompressionQuality: ImageCompressionQuality.High,
    rasterDpi: 288,
    useTransparentBackground: false,
};

export function compressionQualityToPercent(quality: ImageCompressionQuality): number {
    switch (quality) {
        case ImageCompressionQuality.VeryLow:
            return 10;
        case ImageCompressionQuality.Low:
            return 25;
        case ImageCompressionQuality.Medium:
            return 50;
        case ImageCompressionQuality.High:
            return 75;
        case ImageCompressionQuality.VeryHigh:
            return 90;
        case ImageCompressionQuality.Best:
            return 100;
    }
}

export enum AspectRatioOption {
    FitWidth = 'FitWidth',
    FitHeight = 'FitHeight',
    FitArea = 'FitArea',
}

export enum PDFA_Conformance {
    None = 'None',
    PDFA_1B = '1B',
    PDFA_2B = '2B',
    PDFA_2U = '2U',
    PDFA_3B = '3B',
    PDFA_3U = '3U',
}

export enum PDFUA_Conformance {
    None = 'None',
    PDFUA_1 = 'PDFUA_1',
}

export interface BoxShadowStyle {
    offsetX?: number;
    offsetY?: number;
    spread?: number;
    blur?: number;
    color?: Color;
}

export interface DocumentMetadata {
    title?: string;
    author?: string;
    subject?: string;
    keywords?: string;
    creator?: string;
    producer?: string;
    language?: string;
    creationDate?: Date;
    modifiedDate?: Date;
}

export interface DocumentSettings {
    compressDocument?: boolean;
    contentDirection?: ContentDirection;
    pdfVersion?: '1.3' | '1.4' | '1.5' | '1.6' | '1.7';
    pdfaConformance?: PDFA_Conformance;
    pdfuaConformance?: PDFUA_Conformance;
    imageCompressionQuality?: ImageCompressionQuality;
    imageRasterDpi?: number;
}

export const DEFAULT_DOCUMENT_SETTINGS: Required<DocumentSettings> = {
    compressDocument: true,
    contentDirection: ContentDirection.LeftToRight,
    pdfVersion: '1.7',
    pdfaConformance: PDFA_Conformance.None,
    pdfuaConformance: PDFUA_Conformance.None,
    imageCompressionQuality: ImageCompressionQuality.High,
    imageRasterDpi: 288,
};
