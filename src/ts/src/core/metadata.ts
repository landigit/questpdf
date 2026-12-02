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

export enum ImageScaling {
    Resize = 'Resize',
    FitWidth = 'FitWidth',
    FitHeight = 'FitHeight',
    FitArea = 'FitArea',
    FitUnproportionally = 'FitUnproportionally',
}

export enum AspectRatioOption {
    FitWidth = 'FitWidth',
    FitHeight = 'FitHeight',
    FitArea = 'FitArea',
}

export interface DocumentMetadata {
    title?: string;
    author?: string;
    subject?: string;
    keywords?: string;
    creator?: string;
    producer?: string;
    creationDate?: Date;
    modifiedDate?: Date;
}

export interface DocumentSettings {
    compressDocument?: boolean;
    contentDirection?: ContentDirection;
    pdfVersion?: '1.3' | '1.4' | '1.5' | '1.6' | '1.7';
}

export const DEFAULT_DOCUMENT_SETTINGS: Required<DocumentSettings> = {
    compressDocument: true,
    contentDirection: ContentDirection.LeftToRight,
    pdfVersion: '1.7',
};
