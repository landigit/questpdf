import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GlobalFonts } from '@napi-rs/canvas';
import type PDFKit from 'pdfkit';
import { DocumentComposeError } from './errors.js';
import { Settings } from './settings.js';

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

export interface SystemFontInfo {
    family: string;
    styles: Array<{ weight: number; width: string; style: string }>;
}

interface RegisteredFontFace {
    id: string;
    family: string;
    weight: number;
    italic: boolean;
    source: string | Buffer;
}

const STANDARD_FONT_MAP: Record<
    string,
    { normal: string; bold: string; italic: string; boldItalic: string }
> = {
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

function parseOpenTypeMetadata(
    buf: Buffer,
): { family: string; weight: number; italic: boolean } | null {
    if (buf.length < 12) return null;
    const sfnt = buf.subarray(0, 4).toString('latin1');
    if (sfnt !== '\x00\x01\x00\x00' && sfnt !== 'OTTO' && sfnt !== 'true') {
        return null;
    }

    const numTables = buf.readUInt16BE(4);
    let nameOffset = -1;
    let os2Offset = -1;
    for (let i = 0; i < numTables && 12 + (i + 1) * 16 <= buf.length; i++) {
        const rec = 12 + i * 16;
        const tag = buf.subarray(rec, rec + 4).toString('latin1');
        const offset = buf.readUInt32BE(rec + 8);
        if (tag === 'name') nameOffset = offset;
        else if (tag === 'OS/2') os2Offset = offset;
    }

    let family = '';
    if (nameOffset >= 0 && nameOffset + 6 <= buf.length) {
        const count = buf.readUInt16BE(nameOffset + 2);
        const storage = nameOffset + buf.readUInt16BE(nameOffset + 4);
        let fallbackFamily = '';
        for (let i = 0; i < count; i++) {
            const rec = nameOffset + 6 + i * 12;
            if (rec + 12 > buf.length) break;
            const platformID = buf.readUInt16BE(rec);
            const nameID = buf.readUInt16BE(rec + 6);
            const len = buf.readUInt16BE(rec + 8);
            const strStart = storage + buf.readUInt16BE(rec + 10);
            if ((nameID !== 1 && nameID !== 16) || strStart + len > buf.length) continue;

            const slice = buf.subarray(strStart, strStart + len);
            let decoded = '';
            if (platformID === 3 || platformID === 0) {
                const chars: number[] = [];
                for (let j = 0; j + 1 < slice.length; j += 2) {
                    chars.push((slice[j] << 8) | slice[j + 1]);
                }
                decoded = String.fromCharCode(...chars);
            } else if (platformID === 1) {
                decoded = slice.toString('latin1');
            }
            if (decoded && nameID === 16) {
                family = decoded.trim();
                break;
            }
            if (decoded && !fallbackFamily) {
                fallbackFamily = decoded.trim();
            }
        }
        if (!family) family = fallbackFamily;
    }

    let weight = FontWeight.Normal;
    let italic = false;
    if (os2Offset >= 0 && os2Offset + 64 <= buf.length) {
        const usWeight = buf.readUInt16BE(os2Offset + 4);
        if (usWeight >= 100 && usWeight <= 1000) weight = usWeight;
        const fsSelection = buf.readUInt16BE(os2Offset + 62);
        italic = (fsSelection & 0x01) !== 0;
    }

    return family ? { family, weight, italic } : null;
}

function loadSkiaSystemFonts(): void {
    (
        GlobalFonts as unknown as { loadSystemFonts?: () => number }
    ).loadSystemFonts?.();
}

function getSystemFontDirectories(): string[] {
    if (process.platform === 'win32') {
        const windir = process.env.WINDIR ?? 'C:\\Windows';
        return [
            path.join(windir, 'Fonts'),
            path.join(os.homedir(), 'AppData', 'Local', 'Microsoft', 'Windows', 'Fonts'),
        ];
    }
    if (process.platform === 'darwin') {
        return [
            '/System/Library/Fonts',
            '/Library/Fonts',
            path.join(os.homedir(), 'Library', 'Fonts'),
        ];
    }
    return [
        '/usr/share/fonts',
        '/usr/local/share/fonts',
        path.join(os.homedir(), '.fonts'),
        path.join(os.homedir(), '.local', 'share', 'fonts'),
    ];
}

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
    private systemFontsLoaded = false;

    initialize(): void {
        if (this.initialized) {
            return;
        }
        this.initialized = true;

        const latoDir = resolveBundledLatoDirectory();
        if (latoDir) {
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

        if (Settings.fontDiscoveryPath && fs.existsSync(Settings.fontDiscoveryPath)) {
            this.registerFontsFromDirectory(Settings.fontDiscoveryPath, true);
        }
    }

    private ensureSystemFontsRegistered(): void {
        if (!Settings.useSystemFonts || this.systemFontsLoaded) {
            return;
        }
        this.systemFontsLoaded = true;
        loadSkiaSystemFonts();
        for (const dir of getSystemFontDirectories()) {
            if (fs.existsSync(dir)) {
                this.registerFontsFromDirectory(dir, true);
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
            family: options.family.trim(),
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

    registerFontFromFile(filePath: string): void {
        const buf = fs.readFileSync(filePath);
        const meta = parseOpenTypeMetadata(buf);
        const fallbackName = path.basename(filePath, path.extname(filePath));
        this.registerFont({
            family: meta?.family ?? fallbackName,
            source: filePath,
            weight: meta?.weight,
            italic: meta?.italic,
        });
    }

    registerFontFromBuffer(buffer: Buffer, fallbackFamily = 'CustomFont'): void {
        const meta = parseOpenTypeMetadata(buffer);
        this.registerFont({
            family: meta?.family ?? fallbackFamily,
            source: buffer,
            weight: meta?.weight,
            italic: meta?.italic,
        });
    }

    registerFontsFromDirectory(dirPath: string, recursive = true): void {
        if (!fs.existsSync(dirPath)) {
            return;
        }
        for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
            const fullPath = path.join(dirPath, entry.name);
            if (entry.isDirectory() && recursive) {
                this.registerFontsFromDirectory(fullPath, true);
            } else if (entry.isFile()) {
                const ext = path.extname(entry.name).toLowerCase();
                if (ext === '.ttf' || ext === '.otf') {
                    try {
                        this.registerFontFromFile(fullPath);
                    } catch {
                        // Ignore unreadable or non-standard system font files
                    }
                }
            }
        }
    }

    registerAllOnDocument(doc: PDFKit.PDFDocument): void {
        this.initialize();
        this.ensureSystemFontsRegistered();
        for (const list of this.faces.values()) {
            for (const face of list) {
                doc.registerFont(face.id, face.source);
            }
        }
    }

    registerAllOnSkia(): void {
        this.initialize();
        if (Settings.useSystemFonts) {
            loadSkiaSystemFonts();
        }
        for (const list of this.faces.values()) {
            for (const face of list) {
                try {
                    if (typeof face.source === 'string') {
                        GlobalFonts.registerFromPath(face.source, face.family);
                    } else {
                        GlobalFonts.register(face.source, face.family);
                    }
                } catch {
                    // Ignore already-registered or unsupported face formats in Skia
                }
            }
        }
    }

    resolveFontName(families: readonly string[], weight: FontWeight, italic: boolean): string {
        this.initialize();
        this.ensureSystemFontsRegistered();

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

        if (Settings.throwOnMissingFontFamilies && families.length > 0) {
            throw new DocumentComposeError(
                `Font family '${families.join(', ')}' could not be found among registered or system fonts.`,
            );
        }

        const isBold = weight >= FontWeight.SemiBold;
        if (isBold && italic) return 'Helvetica-BoldOblique';
        if (isBold) return 'Helvetica-Bold';
        if (italic) return 'Helvetica-Oblique';
        return 'Helvetica';
    }

    resolveSkiaFontFamily(families: readonly string[]): string {
        this.initialize();
        if (Settings.useSystemFonts) {
            this.ensureSystemFontsRegistered();
        }
        const sysNames = Settings.useSystemFonts
            ? new Set(GlobalFonts.families.map((f) => f.family.toLowerCase()))
            : null;

        for (const rawFamily of families) {
            const trimmed = rawFamily.trim();
            const key = trimmed.toLowerCase();
            const reg = this.faces.get(key);
            if (reg && reg.length > 0) {
                return reg[0].family;
            }
            if (sysNames?.has(key) || STANDARD_FONT_MAP[key]) {
                return trimmed;
            }
        }
        return 'Lato';
    }

    getRegisteredFonts(): string[] {
        this.initialize();
        return Array.from(this.faces.keys());
    }

    getSystemFonts(): SystemFontInfo[] {
        loadSkiaSystemFonts();
        return GlobalFonts.families.map((f) => ({
            family: f.family,
            styles: f.styles.map((s) => ({
                weight: s.weight,
                width: s.width,
                style: s.style,
            })),
        }));
    }
}

function pickClosestFace(
    faces: RegisteredFontFace[],
    targetWeight: number,
    targetItalic: boolean,
): RegisteredFontFace {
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
