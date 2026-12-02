import fs from 'node:fs';
import { Writable } from 'node:stream';
import { Image as SkiaImage, createCanvas as createSkiaCanvas } from '@napi-rs/canvas';
import PDFDocument from 'pdfkit';
import SVGtoPDF from 'svg-to-pdfkit';
import { Color } from '../core/color.js';
import { Colors } from '../core/colors.js';
import { FontManager } from '../core/fontManager.js';
import {
    type BoxShadowStyle,
    DEFAULT_DOCUMENT_SETTINGS,
    type DocumentMetadata,
    type DocumentSettings,
    ImageCompressionQuality,
    PDFUA_Conformance,
    TextDecorationStyle,
    compressionQualityToPercent,
} from '../core/metadata.js';
import { Position, Size } from '../core/size.js';
import type { ResolvedTextStyle } from '../core/textStyle.js';
import {
    type CanvasMatrix,
    type FontMetrics,
    type IDocumentCanvas,
    type IDrawingCanvas,
    type ImageDimensions,
    type ImageDrawOptions,
    type SemanticTagOptions,
    TransformTracker,
} from './canvas.js';

interface InternalPdfFont {
    ascender?: number;
    descender?: number;
}

type SvgToPdfFn = (
    doc: PDFKit.PDFDocument,
    svg: string,
    x?: number,
    y?: number,
    options?: Record<string, unknown>,
) => void;

const renderSvgToPdf = SVGtoPDF as unknown as SvgToPdfFn;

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

function parseSvgNumericAttr(svg: string, attrName: string): number | null {
    const match = svg.match(new RegExp(`<svg\\b[^>]*\\b${attrName}\\s*=\\s*["']\\s*([0-9.]+)(px|pt)?\\s*["']`, 'i'));
    if (!match) return null;
    const val = parseFloat(match[1]);
    if (!Number.isFinite(val) || val <= 0) return null;
    return match[2]?.toLowerCase() === 'px' ? val * 0.75 : val;
}

function parseSvgDimensions(svgContent: string): ImageDimensions {
    const viewBoxMatch = svgContent.match(
        /<svg\b[^>]*\bviewBox\s*=\s*["']\s*[-+0-9.]+\s+[-+0-9.]+\s+([0-9.]+)\s+([0-9.]+)\s*["']/i,
    );
    const widthAttr = parseSvgNumericAttr(svgContent, 'width');
    const heightAttr = parseSvgNumericAttr(svgContent, 'height');
    if (widthAttr && heightAttr) {
        return { width: widthAttr, height: heightAttr };
    }
    if (viewBoxMatch) {
        const vw = parseFloat(viewBoxMatch[1]);
        const vh = parseFloat(viewBoxMatch[2]);
        if (vw > 0 && vh > 0) {
            if (widthAttr) return { width: widthAttr, height: widthAttr * (vh / vw) };
            if (heightAttr) return { width: heightAttr * (vw / vh), height: heightAttr };
            return { width: vw, height: vh };
        }
    }
    return { width: 100, height: 100 };
}

function addGradientStops(
    grad: PDFKit.PDFLinearGradient,
    colors: readonly Color[],
): void {
    if (colors.length === 1) {
        const hex = colors[0].toHexString(false);
        grad.stop(0, hex, colors[0].alphaRatio);
        grad.stop(1, hex, colors[0].alphaRatio);
        return;
    }
    for (let i = 0; i < colors.length; i++) {
        grad.stop(i / (colors.length - 1), colors[i].toHexString(false), colors[i].alphaRatio);
    }
}

function buildLinearGradient(
    doc: PDFKit.PDFDocument,
    x: number,
    y: number,
    w: number,
    h: number,
    angleDegrees: number,
    colors: readonly Color[],
): PDFKit.PDFLinearGradient {
    const rad = (angleDegrees * Math.PI) / 180;
    const ux = Math.cos(rad);
    const uy = Math.sin(rad);
    const cx = x + w / 2;
    const cy = y + h / 2;
    const halfSpan = (Math.abs(w * ux) + Math.abs(h * uy)) / 2;

    const grad = doc.linearGradient(
        cx - ux * halfSpan,
        cy - uy * halfSpan,
        cx + ux * halfSpan,
        cy + uy * halfSpan,
    );
    addGradientStops(grad, colors);
    return grad;
}

/**
 * Shared measurement & font-resolution logic backed by a PDFKit instance.
 */
class PdfMetricsProvider {
    private readonly imageCache = new Map<string | Buffer, ImageDimensions>();
    private readonly svgCache = new Map<string, ImageDimensions>();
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

    measureSvg(svgContent: string): ImageDimensions {
        const cached = this.svgCache.get(svgContent);
        if (cached) {
            return cached;
        }
        const dims = parseSvgDimensions(svgContent);
        this.svgCache.set(svgContent, dims);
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
        const widthOpts: PDFKit.Mixins.TextOptions = {
            characterSpacing: charSpacing,
        };
        if (style.fontFeatures.length > 0) {
            widthOpts.features = style.fontFeatures as PDFKit.Mixins.OpenTypeFeatures[];
        }
        const baseWidth = this.doc.widthOfString(text, widthOpts);
        if (style.wordSpacing !== 0) {
            const spaceCount = (text.match(/ /g) ?? []).length;
            return baseWidth + spaceCount * style.wordSpacing * style.size;
        }
        return baseWidth;
    }
}

export class MeasureDrawingCanvas extends PdfMetricsProvider implements IDrawingCanvas {
    private readonly tracker = new TransformTracker();

    createDiscardCanvas(): IDrawingCanvas {
        return new MeasureDrawingCanvas(this.doc);
    }
    save(): void {
        this.tracker.save();
    }
    restore(): void {
        this.tracker.restore();
    }
    translate(position: Position): void {
        this.tracker.translate(position.x, position.y);
    }
    scale(scaleX: number, scaleY: number): void {
        this.tracker.scale(scaleX, scaleY);
    }
    rotate(angleDegrees: number): void {
        this.tracker.rotate(angleDegrees);
    }
    getCurrentMatrix(): CanvasMatrix {
        return this.tracker.getCurrentMatrix();
    }
    beginSemanticScope(): void {}
    endSemanticScope(): void {}
    beginArtifactScope(): void {}
    endArtifactScope(): void {}
    clipRoundedRectangle(): void {}
    drawRectangle(): void {}
    drawLinearGradientRectangle(): void {}
    drawStrokeRectangle(): void {}
    drawRoundedRectangle(): void {}
    drawLinearGradientBorder(): void {}
    drawShadow(): void {}
    drawLine(): void {}
    drawHyperlink(): void {}
    registerSectionDestination(): void {}
    drawSectionLink(): void {}
    drawImage(): void {}
    drawSvg(): void {}
    drawSvgPath(): void {}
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
    private readonly registeredDestinations = new Set<string>();
    private readonly tracker = new TransformTracker();
    private readonly structStack: Array<{
        elem: PDFKit.PDFStructureElement;
        tagType: string;
    }> = [];
    private artifactDepth = 0;
    private isInsideMarking = false;
    private discardCanvas?: MeasureDrawingCanvas;

    constructor(
        doc: PDFKit.PDFDocument,
        private readonly settings: DocumentSettings = DEFAULT_DOCUMENT_SETTINGS,
    ) {
        super(doc);
    }

    get isSemanticActive(): boolean {
        return this.structStack.length > 0 && this.artifactDepth === 0;
    }

    createDiscardCanvas(): IDrawingCanvas {
        this.discardCanvas ??= new MeasureDrawingCanvas(this.doc);
        return this.discardCanvas;
    }

    save(): void {
        this.tracker.save();
        this.doc.save();
    }

    restore(): void {
        this.tracker.restore();
        this.doc.restore();
    }

    translate(position: Position): void {
        if (position.x !== 0 || position.y !== 0) {
            this.tracker.translate(position.x, position.y);
            this.doc.translate(position.x, position.y);
        }
    }

    scale(scaleX: number, scaleY: number): void {
        if (scaleX !== 1 || scaleY !== 1) {
            this.tracker.scale(scaleX, scaleY);
            this.doc.scale(scaleX, scaleY);
        }
    }

    rotate(angleDegrees: number): void {
        if (angleDegrees !== 0) {
            this.tracker.rotate(angleDegrees);
            this.doc.rotate(angleDegrees);
        }
    }

    getCurrentMatrix(): CanvasMatrix {
        return this.tracker.getCurrentMatrix();
    }

    beginSemanticScope(tagType: string, options?: SemanticTagOptions): void {
        (
            this.doc as unknown as {
                getMarkInfoDictionary(): { data: { Marked?: boolean } };
            }
        ).getMarkInfoDictionary().data.Marked = true;

        const elemOptions: PDFKit.Mixins.StructureElementOptions = {};
        if (options?.title) elemOptions.title = options.title;
        if (options?.alt) elemOptions.alt = options.alt;
        if (options?.lang) elemOptions.lang = options.lang;

        const elem = this.doc.struct(tagType, elemOptions);
        if (this.structStack.length === 0) {
            this.doc.addStructure(elem);
        } else {
            this.structStack[this.structStack.length - 1].elem.add(elem);
        }
        this.structStack.push({ elem, tagType });
    }

    endSemanticScope(): void {
        const entry = this.structStack.pop();
        entry?.elem.end();
    }

    beginArtifactScope(): void {
        this.artifactDepth++;
    }

    endArtifactScope(): void {
        if (this.artifactDepth > 0) {
            this.artifactDepth--;
        }
    }

    private withMarking(fn: () => void): void {
        if (this.isInsideMarking || (this.artifactDepth === 0 && this.structStack.length === 0)) {
            fn();
            return;
        }
        this.isInsideMarking = true;
        try {
            if (this.artifactDepth > 0) {
                this.doc.markContent('Artifact');
                try {
                    fn();
                } finally {
                    this.doc.endMarkedContent();
                }
                return;
            }
            const top = this.structStack[this.structStack.length - 1];
            const content = this.doc.markStructureContent(top.tagType);
            top.elem.add(content);
            try {
                fn();
            } finally {
                this.doc.endMarkedContent();
            }
        } finally {
            this.isInsideMarking = false;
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
        this.withMarking(() => {
            this.doc.save();
            this.doc.fillColor(fillColor.toRgbTuple(), fillColor.alphaRatio);
            this.doc.rect(position.x, position.y, size.width, size.height).fill();
            this.doc.restore();
        });
    }

    drawLinearGradientRectangle(
        position: Position,
        size: Size,
        angle: number,
        colors: readonly Color[],
        radii: readonly [number, number, number, number] = [0, 0, 0, 0],
    ): void {
        if (colors.length === 0 || size.width <= 0 || size.height <= 0) {
            return;
        }
        this.withMarking(() => {
            this.doc.save();
            const grad = buildLinearGradient(
                this.doc,
                position.x,
                position.y,
                size.width,
                size.height,
                angle,
                colors,
            );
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
            this.doc.fill(grad);
            this.doc.restore();
        });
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
        this.withMarking(() => {
            this.doc.save();
            this.doc.strokeColor(strokeColor.toRgbTuple(), strokeColor.alphaRatio);
            this.doc.lineWidth(strokeWidth);
            this.doc.rect(position.x, position.y, size.width, size.height).stroke();
            this.doc.restore();
        });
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

        this.withMarking(() => {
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
        });
    }

    drawLinearGradientBorder(
        position: Position,
        size: Size,
        angle: number,
        colors: readonly Color[],
        radii: readonly [number, number, number, number],
        strokeWidth: number,
    ): void {
        if (colors.length === 0 || strokeWidth <= 0 || size.width <= 0 || size.height <= 0) {
            return;
        }
        this.withMarking(() => {
            this.doc.save();
            const grad = buildLinearGradient(
                this.doc,
                position.x,
                position.y,
                size.width,
                size.height,
                angle,
                colors,
            );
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
            this.doc.lineWidth(strokeWidth);
            this.doc.stroke(grad);
            this.doc.restore();
        });
    }

    drawShadow(
        position: Position,
        size: Size,
        shadow: BoxShadowStyle,
        radii: readonly [number, number, number, number] = [0, 0, 0, 0],
    ): void {
        const color = shadow.color ?? Colors.Grey.Medium;
        if (color.isTransparent || size.width <= 0 || size.height <= 0) {
            return;
        }
        const offsetX = shadow.offsetX ?? 0;
        const offsetY = shadow.offsetY ?? 0;
        const spread = shadow.spread ?? 0;
        const blur = Math.max(0, shadow.blur ?? 0);

        const baseX = position.x + offsetX - spread;
        const baseY = position.y + offsetY - spread;
        const baseW = Math.max(0, size.width + spread * 2);
        const baseH = Math.max(0, size.height + spread * 2);

        if (blur <= 0.1) {
            this.drawRoundedRectangle(
                new Position(baseX, baseY),
                new Size(baseW, baseH),
                radii,
                color,
            );
            return;
        }

        this.withMarking(() => {
            const scale = 2;
            const margin = Math.ceil(blur * 2.5);
            const cw = Math.max(1, Math.ceil((baseW + margin * 2) * scale));
            const ch = Math.max(1, Math.ceil((baseH + margin * 2) * scale));
            const offscreen = createSkiaCanvas(cw, ch);
            const ctx = offscreen.getContext('2d');
            const farOffset = 10_000;
            ctx.shadowColor = `rgba(${color.red}, ${color.green}, ${color.blue}, ${color.alphaRatio})`;
            ctx.shadowBlur = blur * scale;
            ctx.shadowOffsetX = (margin + farOffset) * scale;
            ctx.shadowOffsetY = (margin + farOffset) * scale;
            ctx.fillStyle = '#000000';
            ctx.beginPath();
            ctx.roundRect(
                -farOffset * scale,
                -farOffset * scale,
                baseW * scale,
                baseH * scale,
                radii.map((r) => r * scale),
            );
            ctx.fill();
            const shadowPng = offscreen.toBuffer('image/png');
            this.doc.image(shadowPng, baseX - margin, baseY - margin, {
                width: baseW + margin * 2,
                height: baseH + margin * 2,
            });
        });
    }

    drawLine(
        start: Position,
        end: Position,
        color: Color,
        thickness: number,
        dashPattern?: readonly number[],
        gradientColors?: readonly Color[],
    ): void {
        const hasGradient = gradientColors !== undefined && gradientColors.length > 0;
        if ((!hasGradient && color.isTransparent) || thickness <= 0) {
            return;
        }
        this.withMarking(() => {
            this.doc.save();
            this.doc.lineWidth(thickness);
            if (dashPattern && dashPattern.length > 0) {
                const dashLen = dashPattern[0];
                const spaceLen = dashPattern.length > 1 ? dashPattern[1] : dashLen;
                this.doc.dash(dashLen, { space: spaceLen });
            }
            if (hasGradient) {
                const grad = this.doc.linearGradient(start.x, start.y, end.x, end.y);
                addGradientStops(grad, gradientColors);
                this.doc.moveTo(start.x, start.y).lineTo(end.x, end.y).stroke(grad);
            } else {
                this.doc.strokeColor(color.toRgbTuple(), color.alphaRatio);
                this.doc.moveTo(start.x, start.y).lineTo(end.x, end.y).stroke();
            }
            this.doc.restore();
        });
    }

    drawHyperlink(position: Position, size: Size, url: string): void {
        if (!url || size.width <= 0 || size.height <= 0) {
            return;
        }
        this.doc.link(position.x, position.y, size.width, size.height, url);
    }

    registerSectionDestination(name: string): void {
        if (!name || this.registeredDestinations.has(name)) {
            return;
        }
        this.registeredDestinations.add(name);
        (
            this.doc as unknown as { addNamedDestination(dest: string): void }
        ).addNamedDestination(name);
    }

    drawSectionLink(position: Position, size: Size, sectionName: string): void {
        if (!sectionName || size.width <= 0 || size.height <= 0) {
            return;
        }
        this.doc.goTo(position.x, position.y, size.width, size.height, sectionName);
    }

    drawImage(
        source: Buffer | string,
        position: Position,
        size: Size,
        options?: ImageDrawOptions,
    ): void {
        if (size.width <= 0 || size.height <= 0) {
            return;
        }
        let finalSource: Buffer | string = source;
        if (!options?.useOriginalImage) {
            const dpi = options?.targetDpi ?? this.settings.imageRasterDpi;
            const quality = options?.compressionQuality ?? this.settings.imageCompressionQuality;
            const customDpiOrQuality =
                options?.targetDpi !== undefined ||
                options?.compressionQuality !== undefined ||
                (this.settings.imageRasterDpi !== undefined &&
                    this.settings.imageRasterDpi !== DEFAULT_DOCUMENT_SETTINGS.imageRasterDpi) ||
                (this.settings.imageCompressionQuality !== undefined &&
                    this.settings.imageCompressionQuality !==
                        DEFAULT_DOCUMENT_SETTINGS.imageCompressionQuality);

            if (customDpiOrQuality && dpi && dpi > 0) {
                try {
                    const bytes = typeof source === 'string' ? fs.readFileSync(source) : source;
                    const img = new SkiaImage();
                    img.src = bytes;
                    const targetW = Math.max(
                        1,
                        Math.min(img.width, Math.round((size.width / 72) * dpi)),
                    );
                    const targetH = Math.max(
                        1,
                        Math.min(img.height, Math.round((size.height / 72) * dpi)),
                    );
                    if (
                        img.width > 0 &&
                        img.height > 0 &&
                        (targetW < img.width || targetH < img.height || quality !== undefined)
                    ) {
                        const offscreen = createSkiaCanvas(targetW, targetH);
                        const ctx = offscreen.getContext('2d');
                        ctx.drawImage(img, 0, 0, targetW, targetH);
                        const pixels = ctx.getImageData(0, 0, targetW, targetH).data;
                        let hasAlpha = false;
                        for (let i = 3; i < pixels.length; i += 4) {
                            if (pixels[i] < 255) {
                                hasAlpha = true;
                                break;
                            }
                        }
                        if (
                            !hasAlpha &&
                            quality !== undefined &&
                            quality !== ImageCompressionQuality.Best
                        ) {
                            finalSource = offscreen.toBuffer(
                                'image/jpeg',
                                compressionQualityToPercent(quality),
                            );
                        } else if (targetW < img.width || targetH < img.height) {
                            finalSource = offscreen.toBuffer('image/png');
                        }
                    }
                } catch {
                    finalSource = source;
                }
            }
        }
        this.withMarking(() => {
            this.doc.image(finalSource, position.x, position.y, {
                width: size.width,
                height: size.height,
            });
        });
    }

    drawSvg(svgContent: string, position: Position, size: Size): void {
        if (!svgContent || size.width <= 0 || size.height <= 0) {
            return;
        }
        this.withMarking(() => {
            this.doc.save();
            renderSvgToPdf(this.doc, svgContent, position.x, position.y, {
                width: size.width,
                height: size.height,
                assumePt: true,
                preserveAspectRatio: 'none',
            });
            this.doc.restore();
        });
    }

    drawSvgPath(pathData: string, fillColor: Color): void {
        if (!pathData || fillColor.isTransparent) {
            return;
        }
        this.withMarking(() => {
            this.doc.save();
            this.doc.fillColor(fillColor.toRgbTuple(), fillColor.alphaRatio);
            this.doc.path(pathData).fill();
            this.doc.restore();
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

        this.withMarking(() => {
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
            const wordSpacing = style.wordSpacing !== 0 ? style.wordSpacing * style.size : 0;
            const textOpts: PDFKit.Mixins.TextOptions = {
                lineBreak: false,
                characterSpacing: charSpacing,
                wordSpacing,
            };
            if (style.fontFeatures.length > 0) {
                textOpts.features = style.fontFeatures as PDFKit.Mixins.OpenTypeFeatures[];
            }

            this.doc.save();
            this.doc.fillColor(style.color.toRgbTuple(), style.color.alphaRatio);
            this.doc.text(text, x, y, textOpts);
            this.doc.restore();

            const metrics = this.measureFontMetrics(style);
            const decoThickness = Math.max(0.5, (style.size / 14) * style.decorationThickness);

            if (renderedWidth > 0 && !style.decorationColor.isTransparent) {
                if (style.hasUnderline) {
                    const underlineY = y + metrics.ascender + Math.max(1.2, style.size * 0.1);
                    this.drawStyledDecorationLine(
                        x,
                        underlineY,
                        renderedWidth,
                        style.decorationColor,
                        decoThickness,
                        style.decorationStyle,
                    );
                }
                if (style.hasStrikethrough) {
                    const strikeY = y + metrics.ascender * 0.65;
                    this.drawStyledDecorationLine(
                        x,
                        strikeY,
                        renderedWidth,
                        style.decorationColor,
                        decoThickness,
                        style.decorationStyle,
                    );
                }
                if (style.hasOverline) {
                    const overlineY = y + Math.max(0.5, decoThickness / 2);
                    this.drawStyledDecorationLine(
                        x,
                        overlineY,
                        renderedWidth,
                        style.decorationColor,
                        decoThickness,
                        style.decorationStyle,
                    );
                }
            }

            if (style.hyperlink && renderedWidth > 0) {
                this.doc.link(x, y, renderedWidth, lineHeight, style.hyperlink);
            }
        });
    }

    private drawStyledDecorationLine(
        x: number,
        y: number,
        width: number,
        color: Color,
        thickness: number,
        style: TextDecorationStyle,
    ): void {
        if (style === TextDecorationStyle.Double) {
            this.drawLine(new Position(x, y - thickness), new Position(x + width, y - thickness), color, thickness);
            this.drawLine(new Position(x, y + thickness), new Position(x + width, y + thickness), color, thickness);
            return;
        }
        if (style === TextDecorationStyle.Dotted) {
            this.drawLine(new Position(x, y), new Position(x + width, y), color, thickness, [thickness, thickness * 1.5]);
            return;
        }
        if (style === TextDecorationStyle.Dashed) {
            this.drawLine(new Position(x, y), new Position(x + width, y), color, thickness, [thickness * 3.5, thickness * 2]);
            return;
        }
        if (style === TextDecorationStyle.Wavy) {
            this.doc.save();
            this.doc.strokeColor(color.toRgbTuple(), color.alphaRatio).lineWidth(thickness);
            const step = Math.max(2, thickness * 2.5);
            const amp = Math.max(0.8, thickness * 1.2);
            this.doc.moveTo(x, y);
            let cur = 0;
            let sign = 1;
            while (cur < width) {
                const next = Math.min(width, cur + step);
                this.doc.quadraticCurveTo(x + (cur + next) / 2, y + amp * sign, x + next, y);
                cur = next;
                sign *= -1;
            }
            this.doc.stroke();
            this.doc.restore();
            return;
        }
        this.drawLine(new Position(x, y), new Position(x + width, y), color, thickness);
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

        const isPdfUa = mergedSettings.pdfuaConformance !== PDFUA_Conformance.None;
        this.doc = new PDFDocument({
            autoFirstPage: false,
            margin: 0,
            compress: mergedSettings.compressDocument,
            pdfVersion: mergedSettings.pdfVersion,
            tagged: isPdfUa,
            lang: metadata.language,
            displayTitle: Boolean(metadata.title),
            info,
        });
        this.doc.pipe(outputStream);
        FontManager.registerAllOnDocument(this.doc);
        this.drawingCanvas = new PdfDrawingCanvas(this.doc, mergedSettings);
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
