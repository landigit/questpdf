import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    Image as SkiaImage,
    Path2D,
    type SKRSContext2D,
    SvgExportFlag,
    createCanvas,
} from '@napi-rs/canvas';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { Color } from '../core/color.js';
import { FontManager } from '../core/fontManager.js';
import {
    type BoxShadowStyle,
    DEFAULT_IMAGE_GENERATION_SETTINGS,
    ImageFormat,
    type ImageGenerationSettings,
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
    TransformTracker,
} from './canvas.js';

function colorToCssRgba(color: Color): string {
    return `rgba(${color.red},${color.green},${color.blue},${color.alphaRatio})`;
}

function resolvePdfJsStandardFontsUrl(): string | undefined {
    const currentDir = path.dirname(fileURLToPath(import.meta.url));
    const candidates = [
        path.resolve(currentDir, '../../node_modules/pdfjs-dist/standard_fonts'),
        path.resolve(currentDir, '../../../node_modules/pdfjs-dist/standard_fonts'),
    ];
    for (const dir of candidates) {
        if (fs.existsSync(dir)) {
            return dir.endsWith(path.sep) ? dir : `${dir}${path.sep}`;
        }
    }
    return undefined;
}

function buildSkiaGradient(
    ctx: SKRSContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    angleDegrees: number,
    colors: readonly Color[],
) {
    const rad = (angleDegrees * Math.PI) / 180;
    const ux = Math.cos(rad);
    const uy = Math.sin(rad);
    const cx = x + w / 2;
    const cy = y + h / 2;
    const halfSpan = (Math.abs(w * ux) + Math.abs(h * uy)) / 2;
    const grad = ctx.createLinearGradient(
        cx - ux * halfSpan,
        cy - uy * halfSpan,
        cx + ux * halfSpan,
        cy + uy * halfSpan,
    );
    if (colors.length === 1) {
        const c = colorToCssRgba(colors[0]);
        grad.addColorStop(0, c);
        grad.addColorStop(1, c);
    } else {
        for (let i = 0; i < colors.length; i++) {
            grad.addColorStop(i / (colors.length - 1), colorToCssRgba(colors[i]));
        }
    }
    return grad;
}

/**
 * Renders every page of a compiled PDF buffer into raster PNG, JPEG, or WebP buffers using pdfjs-dist + Skia (@napi-rs/canvas).
 */
export async function renderPdfToImages(
    pdfBuffer: Buffer,
    settings: ImageGenerationSettings = {},
): Promise<Buffer[]> {
    const opts = { ...DEFAULT_IMAGE_GENERATION_SETTINGS, ...settings };
    if (!Number.isFinite(opts.rasterDpi) || opts.rasterDpi <= 0) {
        throw new RangeError('Raster DPI must be greater than 0.');
    }

    const scale = opts.rasterDpi / 72;
    const standardFontDataUrl = resolvePdfJsStandardFontsUrl();

    const loadingTask = pdfjs.getDocument({
        data: new Uint8Array(pdfBuffer),
        standardFontDataUrl,
        useSystemFonts: true,
    });

    try {
        const pdfDoc = await loadingTask.promise;
        const images: Buffer[] = [];
        const opaqueBg = opts.imageFormat === ImageFormat.Jpeg || !opts.useTransparentBackground;
        const qualityPercent = compressionQualityToPercent(opts.imageCompressionQuality);

        for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
            const page = await pdfDoc.getPage(pageNum);
            try {
                const viewport = page.getViewport({ scale });
                const width = Math.max(1, Math.ceil(viewport.width));
                const height = Math.max(1, Math.ceil(viewport.height));
                const canvas = createCanvas(width, height);
                const ctx = canvas.getContext('2d');

                if (opaqueBg) {
                    ctx.fillStyle = '#ffffff';
                    ctx.fillRect(0, 0, width, height);
                }

                await page.render({
                    canvasContext: ctx as never,
                    canvas: canvas as never,
                    viewport,
                    background: opaqueBg ? 'white' : 'rgba(0,0,0,0)',
                }).promise;

                if (opts.imageFormat === ImageFormat.Jpeg) {
                    images.push(canvas.toBuffer('image/jpeg', qualityPercent));
                } else if (opts.imageFormat === ImageFormat.Webp) {
                    images.push(canvas.toBuffer('image/webp', qualityPercent));
                } else {
                    images.push(canvas.toBuffer('image/png'));
                }
            } finally {
                page.cleanup();
            }
        }

        return images;
    } finally {
        await loadingTask.destroy();
    }
}

/**
 * Vector SVG drawing canvas backed by Skia's SVGCanvas (`@napi-rs/canvas`).
 */
export class SkiaSvgDrawingCanvas implements IDrawingCanvas {
    private ctx!: SKRSContext2D;
    private readonly tracker = new TransformTracker();

    constructor(private readonly metricsProvider: IDrawingCanvas) {}

    setContext(ctx: SKRSContext2D): void {
        this.ctx = ctx;
    }

    createDiscardCanvas(): IDrawingCanvas {
        return this.metricsProvider.createDiscardCanvas();
    }

    save(): void {
        this.tracker.save();
        this.ctx.save();
    }

    restore(): void {
        this.tracker.restore();
        this.ctx.restore();
    }

    translate(position: Position): void {
        if (position.x !== 0 || position.y !== 0) {
            this.tracker.translate(position.x, position.y);
            this.ctx.translate(position.x, position.y);
        }
    }

    scale(scaleX: number, scaleY: number): void {
        if (scaleX !== 1 || scaleY !== 1) {
            this.tracker.scale(scaleX, scaleY);
            this.ctx.scale(scaleX, scaleY);
        }
    }

    rotate(angleDegrees: number): void {
        if (angleDegrees !== 0) {
            this.tracker.rotate(angleDegrees);
            this.ctx.rotate((angleDegrees * Math.PI) / 180);
        }
    }

    getCurrentMatrix(): CanvasMatrix {
        return this.tracker.getCurrentMatrix();
    }

    beginSemanticScope(): void {}
    endSemanticScope(): void {}
    beginArtifactScope(): void {}
    endArtifactScope(): void {}

    clipRoundedRectangle(
        position: Position,
        size: Size,
        radiusTopLeft: number,
        radiusTopRight: number,
        radiusBottomRight: number,
        radiusBottomLeft: number,
    ): void {
        this.ctx.beginPath();
        this.ctx.roundRect(position.x, position.y, size.width, size.height, [
            radiusTopLeft,
            radiusTopRight,
            radiusBottomRight,
            radiusBottomLeft,
        ]);
        this.ctx.clip();
    }

    drawRectangle(position: Position, size: Size, fillColor: Color): void {
        if (fillColor.isTransparent || size.width <= 0 || size.height <= 0) return;
        this.ctx.save();
        this.ctx.fillStyle = colorToCssRgba(fillColor);
        this.ctx.fillRect(position.x, position.y, size.width, size.height);
        this.ctx.restore();
    }

    drawLinearGradientRectangle(
        position: Position,
        size: Size,
        angle: number,
        colors: readonly Color[],
        radii: readonly [number, number, number, number] = [0, 0, 0, 0],
    ): void {
        if (colors.length === 0 || size.width <= 0 || size.height <= 0) return;
        this.ctx.save();
        this.ctx.fillStyle = buildSkiaGradient(
            this.ctx,
            position.x,
            position.y,
            size.width,
            size.height,
            angle,
            colors,
        );
        this.ctx.beginPath();
        this.ctx.roundRect(position.x, position.y, size.width, size.height, [...radii]);
        this.ctx.fill();
        this.ctx.restore();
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
        this.ctx.save();
        this.ctx.strokeStyle = colorToCssRgba(strokeColor);
        this.ctx.lineWidth = strokeWidth;
        this.ctx.strokeRect(position.x, position.y, size.width, size.height);
        this.ctx.restore();
    }

    drawRoundedRectangle(
        position: Position,
        size: Size,
        radii: readonly [number, number, number, number],
        fillColor?: Color,
        strokeColor?: Color,
        strokeWidth = 0,
    ): void {
        if (size.width <= 0 || size.height <= 0) return;
        const hasFill = fillColor !== undefined && !fillColor.isTransparent;
        const hasStroke =
            strokeColor !== undefined && !strokeColor.isTransparent && strokeWidth > 0;
        if (!hasFill && !hasStroke) return;

        this.ctx.save();
        this.ctx.beginPath();
        this.ctx.roundRect(position.x, position.y, size.width, size.height, [...radii]);
        if (hasFill) {
            this.ctx.fillStyle = colorToCssRgba(fillColor);
            this.ctx.fill();
        }
        if (hasStroke) {
            this.ctx.strokeStyle = colorToCssRgba(strokeColor);
            this.ctx.lineWidth = strokeWidth;
            this.ctx.stroke();
        }
        this.ctx.restore();
    }

    drawLinearGradientBorder(
        position: Position,
        size: Size,
        angle: number,
        colors: readonly Color[],
        radii: readonly [number, number, number, number],
        strokeWidth: number,
    ): void {
        if (colors.length === 0 || strokeWidth <= 0 || size.width <= 0 || size.height <= 0) return;
        this.ctx.save();
        this.ctx.strokeStyle = buildSkiaGradient(
            this.ctx,
            position.x,
            position.y,
            size.width,
            size.height,
            angle,
            colors,
        );
        this.ctx.lineWidth = strokeWidth;
        this.ctx.beginPath();
        this.ctx.roundRect(position.x, position.y, size.width, size.height, [...radii]);
        this.ctx.stroke();
        this.ctx.restore();
    }

    drawShadow(
        position: Position,
        size: Size,
        shadow: BoxShadowStyle,
        radii: readonly [number, number, number, number] = [0, 0, 0, 0],
    ): void {
        const color = shadow.color;
        if (!color || color.isTransparent || size.width <= 0 || size.height <= 0) return;
        const spread = shadow.spread ?? 0;
        const blur = Math.max(0, shadow.blur ?? 0);
        const baseX = position.x - spread;
        const baseY = position.y - spread;
        const baseW = Math.max(0, size.width + spread * 2);
        const baseH = Math.max(0, size.height + spread * 2);

        this.ctx.save();
        const farOffset = 10_000;
        this.ctx.shadowColor = colorToCssRgba(color);
        this.ctx.shadowBlur = blur;
        this.ctx.shadowOffsetX = (shadow.offsetX ?? 0) + farOffset;
        this.ctx.shadowOffsetY = (shadow.offsetY ?? 0) + farOffset;
        this.ctx.fillStyle = '#000000';
        this.ctx.beginPath();
        this.ctx.roundRect(baseX - farOffset, baseY - farOffset, baseW, baseH, [...radii]);
        this.ctx.fill();
        this.ctx.restore();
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
        if ((!hasGradient && color.isTransparent) || thickness <= 0) return;
        this.ctx.save();
        this.ctx.lineWidth = thickness;
        if (dashPattern && dashPattern.length > 0) {
            this.ctx.setLineDash([...dashPattern]);
        }
        if (hasGradient) {
            const grad = this.ctx.createLinearGradient(start.x, start.y, end.x, end.y);
            if (gradientColors.length === 1) {
                const c = colorToCssRgba(gradientColors[0]);
                grad.addColorStop(0, c);
                grad.addColorStop(1, c);
            } else {
                for (let i = 0; i < gradientColors.length; i++) {
                    grad.addColorStop(
                        i / (gradientColors.length - 1),
                        colorToCssRgba(gradientColors[i]),
                    );
                }
            }
            this.ctx.strokeStyle = grad;
        } else {
            this.ctx.strokeStyle = colorToCssRgba(color);
        }
        this.ctx.beginPath();
        this.ctx.moveTo(start.x, start.y);
        this.ctx.lineTo(end.x, end.y);
        this.ctx.stroke();
        this.ctx.restore();
    }

    drawHyperlink(): void {}
    registerSectionDestination(): void {}
    drawSectionLink(): void {}

    drawImage(source: Buffer | string, position: Position, size: Size): void {
        if (size.width <= 0 || size.height <= 0) return;
        const img = new SkiaImage();
        img.src = typeof source === 'string' ? fs.readFileSync(source) : source;
        this.ctx.drawImage(img, position.x, position.y, size.width, size.height);
    }

    measureImage(source: Buffer | string): ImageDimensions {
        return this.metricsProvider.measureImage(source);
    }

    drawSvg(svgContent: string, position: Position, size: Size): void {
        if (!svgContent || size.width <= 0 || size.height <= 0) return;
        const img = new SkiaImage();
        img.src = Buffer.from(svgContent, 'utf8');
        this.ctx.drawImage(img, position.x, position.y, size.width, size.height);
    }

    measureSvg(svgContent: string): ImageDimensions {
        return this.metricsProvider.measureSvg(svgContent);
    }

    drawSvgPath(pathData: string, fillColor: Color): void {
        if (!pathData || fillColor.isTransparent) return;
        this.ctx.save();
        this.ctx.fillStyle = colorToCssRgba(fillColor);
        this.ctx.fill(new Path2D(pathData));
        this.ctx.restore();
    }

    measureFontMetrics(style: ResolvedTextStyle): FontMetrics {
        return this.metricsProvider.measureFontMetrics(style);
    }

    measureTextWidth(text: string, style: ResolvedTextStyle): number {
        return this.metricsProvider.measureTextWidth(text, style);
    }

    drawTextFragment(
        text: string,
        x: number,
        y: number,
        style: ResolvedTextStyle,
        renderedWidth: number,
        lineHeight: number,
    ): void {
        if (text.length === 0) return;

        if (!style.backgroundColor.isTransparent && renderedWidth > 0) {
            this.ctx.save();
            this.ctx.fillStyle = colorToCssRgba(style.backgroundColor);
            this.ctx.fillRect(x, y, renderedWidth, lineHeight);
            this.ctx.restore();
        }

        const metrics = this.metricsProvider.measureFontMetrics(style);
        const family = FontManager.resolveSkiaFontFamily(style.fontFamilies);

        this.ctx.save();
        this.ctx.font = `${style.isItalic ? 'italic ' : ''}${style.fontWeight} ${style.size}px "${family}"`;
        this.ctx.fillStyle = colorToCssRgba(style.color);
        this.ctx.textBaseline = 'alphabetic';
        this.ctx.fillText(text, x, y + metrics.ascender);
        this.ctx.restore();

        const decoThickness = Math.max(0.5, (style.size / 14) * style.decorationThickness);
        if (renderedWidth > 0 && !style.decorationColor.isTransparent) {
            if (style.hasUnderline) {
                const underlineY = y + metrics.ascender + Math.max(1.2, style.size * 0.1);
                this.drawDecoLine(x, underlineY, renderedWidth, style.decorationColor, decoThickness, style.decorationStyle);
            }
            if (style.hasStrikethrough) {
                const strikeY = y + metrics.ascender * 0.65;
                this.drawDecoLine(x, strikeY, renderedWidth, style.decorationColor, decoThickness, style.decorationStyle);
            }
            if (style.hasOverline) {
                const overlineY = y + Math.max(0.5, decoThickness / 2);
                this.drawDecoLine(x, overlineY, renderedWidth, style.decorationColor, decoThickness, style.decorationStyle);
            }
        }
    }

    private drawDecoLine(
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
        this.drawLine(new Position(x, y), new Position(x + width, y), color, thickness);
    }
}

/**
 * Multi-page vector SVG document canvas backed by `@napi-rs/canvas` Skia SVGCanvas.
 */
export class SkiaSvgDocumentCanvas implements IDocumentCanvas {
    readonly drawingCanvas: SkiaSvgDrawingCanvas;
    readonly pages: string[] = [];
    private currentPageCanvas?: ReturnType<typeof createCanvas>;

    constructor(metricsCanvas: IDrawingCanvas) {
        this.drawingCanvas = new SkiaSvgDrawingCanvas(metricsCanvas);
    }

    beginDocument(): void {
        FontManager.registerAllOnSkia();
    }

    beginPage(size: Size): void {
        const w = Math.max(1, Math.ceil(size.width));
        const h = Math.max(1, Math.ceil(size.height));
        const canvas = createCanvas(w, h, SvgExportFlag.ConvertTextToPaths);
        this.currentPageCanvas = canvas;
        this.drawingCanvas.setContext(canvas.getContext('2d'));
    }

    endPage(): void {
        if (this.currentPageCanvas && 'getContent' in this.currentPageCanvas) {
            const content = (
                this.currentPageCanvas as unknown as { getContent(): Buffer }
            ).getContent();
            this.pages.push(content.toString('utf8'));
            this.currentPageCanvas = undefined;
        }
    }

    endDocument(): void {}
}
