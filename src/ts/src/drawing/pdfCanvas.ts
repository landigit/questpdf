import { Writable } from 'node:stream';
import PDFDocument from 'pdfkit';
import type { Color } from '../core/color.js';
import { FontManager } from '../core/fontManager.js';
import type { DocumentMetadata, DocumentSettings } from '../core/metadata.js';
import { DEFAULT_DOCUMENT_SETTINGS } from '../core/metadata.js';
import { Position, type Size } from '../core/size.js';
import type { ResolvedTextStyle } from '../core/textStyle.js';
import type {
    FontMetrics,
    IDocumentCanvas,
    IDrawingCanvas,
    ImageDimensions,
} from './canvas.js';

interface InternalPdfFont {
    ascender?: number;
    descender?: number;
}

function getPdfDocumentFont(doc: PDFKit.PDFDocument): InternalPdfFont {
    return ((doc as unknown as { _font?: InternalPdfFont })._font ?? {}) as InternalPdfFont;
}

function traceRoundedRectPath(
    doc: PDFKit.PDFDocument,
    x: number,
    y: number,
    w: number,
    h: number,
    tl: number,
    tr: number,
    br: number,
    bl: number,
): void {
    const maxR = Math.min(w, h) / 2;
    const rtl = Math.max(0, Math.min(tl, maxR));
    const rtr = Math.max(0, Math.min(tr, maxR));
    const rbr = Math.max(0, Math.min(br, maxR));
    const rbl = Math.max(0, Math.min(bl, maxR));

    if (rtl === rtr && rtr === rbr && rbr === rbl) {
        if (rtl <= 0) {
            doc.rect(x, y, w, h);
        } else {
            doc.roundedRect(x, y, w, h, rtl);
        }
        return;
    }

    doc.moveTo(x + rtl, y)
        .lineTo(x + w - rtr, y)
        .quadraticCurveTo(x + w, y, x + w, y + rtr)
        .lineTo(x + w, y + h - rbr)
        .quadraticCurveTo(x + w, y + h, x + w - rbr, y + h)
        .lineTo(x + rbl, y + h)
        .quadraticCurveTo(x, y + h, x, y + h - rbl)
        .lineTo(x, y + rtl)
        .quadraticCurveTo(x, y, x + rtl, y)
        .closePath();
}

/**
 * Shared measurement & font-resolution logic backed by a PDFKit instance.
 */
class PdfMetricsProvider {
    private readonly imageCache = new Map<string | Buffer, ImageDimensions>();
    private readonly fontMetricsCache = new Map<string, FontMetrics>();

    constructor(protected readonly doc: PDFKit.PDFDocument) {}

    protected applyFont(style: ResolvedTextStyle): string {
        const fontId = FontManager.resolveFontName(
            style.fontFamilies,
            style.fontWeight,
            style.isItalic,
        );
        this.doc.font(fontId).fontSize(style.size);
        return fontId;
    }

    measureImage(source: Buffer | string): ImageDimensions {
        const cached = this.imageCache.get(source);
        if (cached) {
            return cached;
        }
        const opened = (
            this.doc as unknown as {
                openImage(src: Buffer | string): { width: number; height: number };
            }
        ).openImage(source);
        const dims = { width: opened.width, height: opened.height };
        this.imageCache.set(source, dims);
        return dims;
    }

    measureFontMetrics(style: ResolvedTextStyle): FontMetrics {
        const fontId = this.applyFont(style);
        const key = `${fontId}:${style.size}:${style.lineHeight}`;
        const cached = this.fontMetricsCache.get(key);
        if (cached) {
            return cached;
        }

        const internalFont = getPdfDocumentFont(this.doc);
        const ascender = ((internalFont.ascender ?? 750) / 1000) * style.size;
        const descender = ((internalFont.descender ?? -250) / 1000) * style.size;
        const naturalHeight = this.doc.currentLineHeight(true);
        const lineHeight =
            style.lineHeight > 0 ? style.size * style.lineHeight : naturalHeight;

        const metrics: FontMetrics = { ascender, descender, lineHeight };
        this.fontMetricsCache.set(key, metrics);
        return metrics;
    }

    measureTextWidth(text: string, style: ResolvedTextStyle): number {
        if (text.length === 0) {
            return 0;
        }
        this.applyFont(style);
        const charSpacing = style.letterSpacing !== 0 ? style.letterSpacing * style.size : 0;
        return this.doc.widthOfString(text, {
            characterSpacing: charSpacing,
        });
    }
}

export class MeasureDrawingCanvas extends PdfMetricsProvider implements IDrawingCanvas {
    save(): void {}
    restore(): void {}
    translate(_position: Position): void {}
    clipRoundedRectangle(): void {}
    drawRectangle(): void {}
    drawStrokeRectangle(): void {}
    drawRoundedRectangle(): void {}
    drawLine(): void {}
    drawHyperlink(): void {}
    drawImage(): void {}
    drawTextFragment(): void {}
}

/**
 * Pass-1 measurement canvas that uses PDFKit metrics without producing output bytes.
 */
export class MeasureDocumentCanvas implements IDocumentCanvas {
    private doc!: PDFKit.PDFDocument;
    private _drawingCanvas!: MeasureDrawingCanvas;

    get drawingCanvas(): IDrawingCanvas {
        return this._drawingCanvas;
    }

    beginDocument(): void {
        this.doc = new PDFDocument({
            autoFirstPage: true,
            size: [595, 842],
            margin: 0,
            compress: false,
        });
        // Drain emitted PDF bytes into a blackhole stream so PDFKit never stalls.
        this.doc.pipe(
            new Writable({
                write(_chunk, _encoding, cb) {
                    cb();
                },
            }),
        );
        FontManager.registerAllOnDocument(this.doc);
        this._drawingCanvas = new MeasureDrawingCanvas(this.doc);
    }

    beginPage(_size: Size): void {}
    endPage(): void {}

    endDocument(): void {
        if (this.doc) {
            this.doc.end();
        }
    }
}

export class PdfDrawingCanvas extends PdfMetricsProvider implements IDrawingCanvas {
    save(): void {
        this.doc.save();
    }

    restore(): void {
        this.doc.restore();
    }

    translate(position: Position): void {
        if (position.x !== 0 || position.y !== 0) {
            this.doc.translate(position.x, position.y);
        }
    }

    clipRoundedRectangle(
        position: Position,
        size: Size,
        radiusTopLeft: number,
        radiusTopRight: number,
        radiusBottomRight: number,
        radiusBottomLeft: number,
    ): void {
        traceRoundedRectPath(
            this.doc,
            position.x,
            position.y,
            size.width,
            size.height,
            radiusTopLeft,
            radiusTopRight,
            radiusBottomRight,
            radiusBottomLeft,
        );
        this.doc.clip();
    }

    drawRectangle(position: Position, size: Size, fillColor: Color): void {
        if (fillColor.isTransparent || size.width <= 0 || size.height <= 0) {
            return;
        }
        this.doc.save();
        this.doc.fillColor(fillColor.toRgbTuple(), fillColor.alphaRatio);
        this.doc.rect(position.x, position.y, size.width, size.height).fill();
        this.doc.restore();
    }

    drawStrokeRectangle(
        position: Position,
        size: Size,
        strokeColor: Color,
        strokeWidth: number,
    ): void {
        if (strokeColor.isTransparent || strokeWidth <= 0 || size.width <= 0 || size.height <= 0) {
            return;
        }
        this.doc.save();
        this.doc.strokeColor(strokeColor.toRgbTuple(), strokeColor.alphaRatio);
        this.doc.lineWidth(strokeWidth);
        this.doc.rect(position.x, position.y, size.width, size.height).stroke();
        this.doc.restore();
    }

    drawRoundedRectangle(
        position: Position,
        size: Size,
        radii: readonly [number, number, number, number],
        fillColor?: Color,
        strokeColor?: Color,
        strokeWidth = 0,
    ): void {
        if (size.width <= 0 || size.height <= 0) {
            return;
        }
        const hasFill = fillColor !== undefined && !fillColor.isTransparent;
        const hasStroke =
            strokeColor !== undefined && !strokeColor.isTransparent && strokeWidth > 0;
        if (!hasFill && !hasStroke) {
            return;
        }

        this.doc.save();
        traceRoundedRectPath(
            this.doc,
            position.x,
            position.y,
            size.width,
            size.height,
            radii[0],
            radii[1],
            radii[2],
            radii[3],
        );

        if (hasFill && hasStroke) {
            this.doc.fillColor(fillColor.toRgbTuple(), fillColor.alphaRatio);
            this.doc.strokeColor(strokeColor.toRgbTuple(), strokeColor.alphaRatio);
            this.doc.lineWidth(strokeWidth);
            this.doc.fillAndStroke();
        } else if (hasFill) {
            this.doc.fillColor(fillColor.toRgbTuple(), fillColor.alphaRatio);
            this.doc.fill();
        } else if (hasStroke) {
            this.doc.strokeColor(strokeColor.toRgbTuple(), strokeColor.alphaRatio);
            this.doc.lineWidth(strokeWidth);
            this.doc.stroke();
        }
        this.doc.restore();
    }

    drawLine(
        start: Position,
        end: Position,
        color: Color,
        thickness: number,
        dashPattern?: readonly number[],
    ): void {
        if (color.isTransparent || thickness <= 0) {
            return;
        }
        this.doc.save();
        this.doc.strokeColor(color.toRgbTuple(), color.alphaRatio);
        this.doc.lineWidth(thickness);
        if (dashPattern && dashPattern.length > 0) {
            // PDFKit accepts [dash, space] tuples; normalize single or longer arrays safely.
            const dashLen = dashPattern[0];
            const spaceLen = dashPattern.length > 1 ? dashPattern[1] : dashLen;
            this.doc.dash(dashLen, { space: spaceLen });
        }
        this.doc.moveTo(start.x, start.y).lineTo(end.x, end.y).stroke();
        this.doc.restore();
    }

    drawHyperlink(position: Position, size: Size, url: string): void {
        if (!url || size.width <= 0 || size.height <= 0) {
            return;
        }
        this.doc.link(position.x, position.y, size.width, size.height, url);
    }

    drawImage(source: Buffer | string, position: Position, size: Size): void {
        if (size.width <= 0 || size.height <= 0) {
            return;
        }
        this.doc.image(source, position.x, position.y, {
            width: size.width,
            height: size.height,
        });
    }

    drawTextFragment(
        text: string,
        x: number,
        y: number,
        style: ResolvedTextStyle,
        renderedWidth: number,
        lineHeight: number,
    ): void {
        if (text.length === 0) {
            return;
        }

        if (!style.backgroundColor.isTransparent && renderedWidth > 0) {
            this.doc.save();
            this.doc.fillColor(
                style.backgroundColor.toRgbTuple(),
                style.backgroundColor.alphaRatio,
            );
            this.doc.rect(x, y, renderedWidth, lineHeight).fill();
            this.doc.restore();
        }

        this.applyFont(style);
        const charSpacing = style.letterSpacing !== 0 ? style.letterSpacing * style.size : 0;

        this.doc.save();
        this.doc.fillColor(style.color.toRgbTuple(), style.color.alphaRatio);
        this.doc.text(text, x, y, {
            lineBreak: false,
            characterSpacing: charSpacing,
        });
        this.doc.restore();

        const metrics = this.measureFontMetrics(style);
        const decoThickness = Math.max(0.5, (style.size / 14) * style.decorationThickness);

        if (style.hasUnderline && renderedWidth > 0 && !style.decorationColor.isTransparent) {
            const underlineY = y + metrics.ascender + Math.max(1.2, style.size * 0.1);
            this.drawLine(
                new Position(x, underlineY),
                new Position(x + renderedWidth, underlineY),
                style.decorationColor,
                decoThickness,
            );
        }

        if (style.hasStrikethrough && renderedWidth > 0 && !style.decorationColor.isTransparent) {
            const strikeY = y + metrics.ascender * 0.65;
            this.drawLine(
                new Position(x, strikeY),
                new Position(x + renderedWidth, strikeY),
                style.decorationColor,
                decoThickness,
            );
        }

        if (style.hyperlink && renderedWidth > 0) {
            this.doc.link(x, y, renderedWidth, lineHeight, style.hyperlink);
        }
    }
}

export class PdfDocumentCanvas implements IDocumentCanvas {
    readonly doc: PDFKit.PDFDocument;
    readonly drawingCanvas: PdfDrawingCanvas;

    constructor(
        outputStream: NodeJS.WritableStream,
        metadata: DocumentMetadata = {},
        settings: DocumentSettings = {},
    ) {
        const mergedSettings = { ...DEFAULT_DOCUMENT_SETTINGS, ...settings };
        const info: PDFKit.DocumentInfo = {};

        if (metadata.title) info.Title = metadata.title;
        if (metadata.author) info.Author = metadata.author;
        if (metadata.subject) info.Subject = metadata.subject;
        if (metadata.keywords) info.Keywords = metadata.keywords;
        if (metadata.creator) info.Creator = metadata.creator;
        if (metadata.producer) info.Producer = metadata.producer;
        if (metadata.creationDate) info.CreationDate = metadata.creationDate;
        if (metadata.modifiedDate) info.ModDate = metadata.modifiedDate;

        this.doc = new PDFDocument({
            autoFirstPage: false,
            margin: 0,
            compress: mergedSettings.compressDocument,
            pdfVersion: mergedSettings.pdfVersion,
            info,
        });
        this.doc.pipe(outputStream);
        FontManager.registerAllOnDocument(this.doc);
        this.drawingCanvas = new PdfDrawingCanvas(this.doc);
    }

    beginDocument(): void {}

    beginPage(size: Size): void {
        this.doc.addPage({
            size: [size.width, size.height],
            margins: { top: 0, bottom: 0, left: 0, right: 0 },
        });
    }

    endPage(): void {}

    endDocument(): void {
        this.doc.end();
    }
}
