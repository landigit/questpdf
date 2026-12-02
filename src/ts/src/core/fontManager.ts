import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type PDFKit from 'pdfkit';

export enum FontWeight {
    Thin = 100,
    ExtraLight = 200,
    Light = 300,
    Normal = 400,
    Medium = 500,
    SemiBold = 600,
    Bold = 700,
    ExtraBold = 800,
    Black = 900,
    ExtraBlack = 950,
}

export interface FontRegistrationOptions {
    family: string;
    source: string | Buffer;
    weight?: FontWeight;
    italic?: boolean;
}

interface RegisteredFontFace {
    id: string;
    family: string;
    weight: number;
    italic: boolean;
    source: string | Buffer;
}

const STANDARD_FONT_MAP: Record<string, { normal: string; bold: string; italic: string; boldItalic: string }> = {
    helvetica: {
        normal: 'Helvetica',
        bold: 'Helvetica-Bold',
        italic: 'Helvetica-Oblique',
        boldItalic: 'Helvetica-BoldOblique',
    },
    arial: {
        normal: 'Helvetica',
        bold: 'Helvetica-Bold',
        italic: 'Helvetica-Oblique',
        boldItalic: 'Helvetica-BoldOblique',
    },
    'sans-serif': {
        normal: 'Helvetica',
        bold: 'Helvetica-Bold',
        italic: 'Helvetica-Oblique',
        boldItalic: 'Helvetica-BoldOblique',
    },
    times: {
        normal: 'Times-Roman',
        bold: 'Times-Bold',
        italic: 'Times-Italic',
        boldItalic: 'Times-BoldItalic',
    },
    'times new roman': {
        normal: 'Times-Roman',
        bold: 'Times-Bold',
        italic: 'Times-Italic',
        boldItalic: 'Times-BoldItalic',
    },
    serif: {
        normal: 'Times-Roman',
        bold: 'Times-Bold',
        italic: 'Times-Italic',
        boldItalic: 'Times-BoldItalic',
    },
    courier: {
        normal: 'Courier',
        bold: 'Courier-Bold',
        italic: 'Courier-Oblique',
        boldItalic: 'Courier-BoldOblique',
    },
    'courier new': {
        normal: 'Courier',
        bold: 'Courier-Bold',
        italic: 'Courier-Oblique',
        boldItalic: 'Courier-BoldOblique',
    },
    monospace: {
        normal: 'Courier',
        bold: 'Courier-Bold',
        italic: 'Courier-Oblique',
        boldItalic: 'Courier-BoldOblique',
    },
};

const LATO_FILES: Array<{ file: string; weight: FontWeight; italic: boolean }> = [
    { file: 'Lato-Thin.ttf', weight: FontWeight.Thin, italic: false },
    { file: 'Lato-ThinItalic.ttf', weight: FontWeight.Thin, italic: true },
    { file: 'Lato-ExtraLight.ttf', weight: FontWeight.ExtraLight, italic: false },
    { file: 'Lato-ExtraLightItalic.ttf', weight: FontWeight.ExtraLight, italic: true },
    { file: 'Lato-Light.ttf', weight: FontWeight.Light, italic: false },
    { file: 'Lato-LightItalic.ttf', weight: FontWeight.Light, italic: true },
    { file: 'Lato-Regular.ttf', weight: FontWeight.Normal, italic: false },
    { file: 'Lato-Italic.ttf', weight: FontWeight.Normal, italic: true },
    { file: 'Lato-Medium.ttf', weight: FontWeight.Medium, italic: false },
    { file: 'Lato-MediumItalic.ttf', weight: FontWeight.Medium, italic: true },
    { file: 'Lato-SemiBold.ttf', weight: FontWeight.SemiBold, italic: false },
    { file: 'Lato-SemiBoldItalic.ttf', weight: FontWeight.SemiBold, italic: true },
    { file: 'Lato-Bold.ttf', weight: FontWeight.Bold, italic: false },
    { file: 'Lato-BoldItalic.ttf', weight: FontWeight.Bold, italic: true },
    { file: 'Lato-ExtraBold.ttf', weight: FontWeight.ExtraBold, italic: false },
    { file: 'Lato-ExtraBoldItalic.ttf', weight: FontWeight.ExtraBold, italic: true },
    { file: 'Lato-Black.ttf', weight: FontWeight.Black, italic: false },
    { file: 'Lato-BlackItalic.ttf', weight: FontWeight.Black, italic: true },
];

function resolveBundledLatoDirectory(): string | null {
    const currentFile = fileURLToPath(import.meta.url);
    const currentDir = path.dirname(currentFile);
    const candidates = [
        path.resolve(currentDir, '../../assets/fonts/lato'),
        path.resolve(currentDir, '../../../assets/fonts/lato'),
    ];
    for (const candidate of candidates) {
        if (fs.existsSync(candidate)) {
            return candidate;
        }
    }
    return null;
}

class FontRegistry {
    private readonly faces = new Map<string, RegisteredFontFace[]>();
    private initialized = false;

    initialize(): void {
        if (this.initialized) {
            return;
        }
        this.initialized = true;

        const latoDir = resolveBundledLatoDirectory();
        if (!latoDir) {
            return;
        }

        for (const entry of LATO_FILES) {
            const fullPath = path.join(latoDir, entry.file);
            if (fs.existsSync(fullPath)) {
                this.registerFont({
                    family: 'Lato',
                    source: fullPath,
                    weight: entry.weight,
                    italic: entry.italic,
                });
            }
        }
    }

    registerFont(options: FontRegistrationOptions): void {
        const familyKey = options.family.trim().toLowerCase();
        const weight = options.weight ?? FontWeight.Normal;
        const italic = options.italic ?? false;
        const id = `${familyKey}:${weight}:${italic ? 'italic' : 'normal'}`;

        const face: RegisteredFontFace = {
            id,
            family: familyKey,
            weight,
            italic,
            source: options.source,
        };

        const list = this.faces.get(familyKey) ?? [];
        const existingIndex = list.findIndex((f) => f.id === id);
        if (existingIndex >= 0) {
            list[existingIndex] = face;
        } else {
            list.push(face);
        }
        this.faces.set(familyKey, list);
    }

    registerAllOnDocument(doc: PDFKit.PDFDocument): void {
        this.initialize();
        for (const list of this.faces.values()) {
            for (const face of list) {
                doc.registerFont(face.id, face.source);
            }
        }
    }

    resolveFontName(families: readonly string[], weight: FontWeight, italic: boolean): string {
        this.initialize();

        for (const rawFamily of families) {
            const key = rawFamily.trim().toLowerCase();
            const faces = this.faces.get(key);
            if (faces && faces.length > 0) {
                return pickClosestFace(faces, weight, italic).id;
            }

            const std = STANDARD_FONT_MAP[key];
            if (std) {
                const isBold = weight >= FontWeight.SemiBold;
                if (isBold && italic) return std.boldItalic;
                if (isBold) return std.bold;
                if (italic) return std.italic;
                return std.normal;
            }
        }

        // Standard PDF fallback if Lato files are unavailable
        const isBold = weight >= FontWeight.SemiBold;
        if (isBold && italic) return 'Helvetica-BoldOblique';
        if (isBold) return 'Helvetica-Bold';
        if (italic) return 'Helvetica-Oblique';
        return 'Helvetica';
    }

    getRegisteredFonts(): string[] {
        this.initialize();
        return Array.from(this.faces.keys());
    }
}

export const Fonts = {
    Arial: 'Arial',
    Calibri: 'Calibri',
    Cambria: 'Cambria',
    Candara: 'Candara',
    ComicSans: 'Comic Sans MS',
    Consolas: 'Consolas',
    Corbel: 'Corbel',
    Courier: 'Courier',
    CourierNew: 'Courier New',
    Georgia: 'Georgia',
    Helvetica: 'Helvetica',
    Impact: 'Impact',
    Lato: 'Lato',
    LucidaConsole: 'Lucida Console',
    SegoeSD: 'Segoe SD',
    SegoeUI: 'Segoe UI',
    Tahoma: 'Tahoma',
    TimesNewRoman: 'Times New Roman',
    TimesRoman: 'Times Roman',
    Trebuchet: 'Trebuchet MS',
    Verdana: 'Verdana',
} as const;

function pickClosestFace(faces: RegisteredFontFace[], targetWeight: number, targetItalic: boolean): RegisteredFontFace {
    const exactStyle = faces.filter((f) => f.italic === targetItalic);
    const pool = exactStyle.length > 0 ? exactStyle : faces;

    let best = pool[0];
    let bestDiff = Math.abs(best.weight - targetWeight);
    for (let i = 1; i < pool.length; i++) {
        const diff = Math.abs(pool[i].weight - targetWeight);
        if (diff < bestDiff) {
            best = pool[i];
            bestDiff = diff;
        }
    }
    return best;
}

export const FontManager = new FontRegistry();
