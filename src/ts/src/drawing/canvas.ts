import type { Color } from '../core/color.js';
import type { BoxShadowStyle, ImageCompressionQuality } from '../core/metadata.js';
import type { Position, Size } from '../core/size.js';
import type { ResolvedTextStyle } from '../core/textStyle.js';

export interface ImageDrawOptions {
    useOriginalImage?: boolean;
    targetDpi?: number;
    compressionQuality?: ImageCompressionQuality;
}

export interface FontMetrics {
    ascender: number;
    descender: number;
    lineHeight: number;
}

export interface ImageDimensions {
    width: number;
    height: number;
}

export interface SemanticTagOptions {
    alt?: string;
    lang?: string;
    title?: string;
}

export interface CanvasMatrix {
    x: number;
    y: number;
    scaleX: number;
    scaleY: number;
}

/**
 * Tracks 2D affine transforms in QuestPDF top-left point space across both rendering passes.
 */
export class TransformTracker {
    private m: [number, number, number, number, number, number] = [1, 0, 0, 1, 0, 0];
    private readonly stack: Array<[number, number, number, number, number, number]> = [];

    save(): void {
        this.stack.push([...this.m]);
    }

    restore(): void {
        const prev = this.stack.pop();
        if (prev) {
            this.m = prev;
        }
    }

    translate(dx: number, dy: number): void {
        const [a, b, c, d, e, f] = this.m;
        this.m = [a, b, c, d, e + a * dx + c * dy, f + b * dx + d * dy];
    }

    scale(sx: number, sy: number): void {
        const [a, b, c, d, e, f] = this.m;
        this.m = [a * sx, b * sx, c * sy, d * sy, e, f];
    }

    rotate(angleDegrees: number): void {
        const rad = (angleDegrees * Math.PI) / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        const [a, b, c, d, e, f] = this.m;
        this.m = [
            a * cos + c * sin,
            b * cos + d * sin,
            a * -sin + c * cos,
            b * -sin + d * cos,
            e,
            f,
        ];
    }

    getCurrentMatrix(): CanvasMatrix {
        const [a, b, c, d, e, f] = this.m;
        return {
            x: e,
            y: f,
            scaleX: Math.hypot(a, b),
            scaleY: Math.hypot(c, d),
        };
    }
}

export interface IDrawingCanvas {
    readonly isSemanticActive?: boolean;
    createDiscardCanvas(): IDrawingCanvas;
    save(): void;
    restore(): void;
    translate(position: Position): void;
    scale(scaleX: number, scaleY: number): void;
    rotate(angleDegrees: number): void;
    getCurrentMatrix(): CanvasMatrix;
    beginSemanticScope(tagType: string, options?: SemanticTagOptions): void;
    endSemanticScope(): void;
    beginArtifactScope(): void;
    endArtifactScope(): void;
    clipRoundedRectangle(
        position: Position,
        size: Size,
        radiusTopLeft: number,
        radiusTopRight: number,
        radiusBottomRight: number,
        radiusBottomLeft: number,
    ): void;
    drawRectangle(position: Position, size: Size, fillColor: Color): void;
    drawLinearGradientRectangle(
        position: Position,
        size: Size,
        angle: number,
        colors: readonly Color[],
        radii?: readonly [number, number, number, number],
    ): void;
    drawStrokeRectangle(
        position: Position,
        size: Size,
        strokeColor: Color,
        strokeWidth: number,
    ): void;
    drawRoundedRectangle(
        position: Position,
        size: Size,
        radii: readonly [number, number, number, number],
        fillColor?: Color,
        strokeColor?: Color,
        strokeWidth?: number,
    ): void;
    drawLinearGradientBorder(
        position: Position,
        size: Size,
        angle: number,
        colors: readonly Color[],
        radii: readonly [number, number, number, number],
        strokeWidth: number,
    ): void;
    drawShadow(
        position: Position,
        size: Size,
        shadow: BoxShadowStyle,
        radii?: readonly [number, number, number, number],
    ): void;
    drawLine(
        start: Position,
        end: Position,
        color: Color,
        thickness: number,
        dashPattern?: readonly number[],
        gradientColors?: readonly Color[],
    ): void;
    drawHyperlink(position: Position, size: Size, url: string): void;
    registerSectionDestination(name: string): void;
    drawSectionLink(position: Position, size: Size, sectionName: string): void;
    drawImage(
        source: Buffer | string,
        position: Position,
        size: Size,
        options?: ImageDrawOptions,
    ): void;
    measureImage(source: Buffer | string): ImageDimensions;
    drawSvg(svgContent: string, position: Position, size: Size): void;
    measureSvg(svgContent: string): ImageDimensions;
    drawSvgPath(pathData: string, fillColor: Color): void;
    measureFontMetrics(style: ResolvedTextStyle): FontMetrics;
    measureTextWidth(text: string, style: ResolvedTextStyle): number;
    drawTextFragment(
        text: string,
        x: number,
        y: number,
        style: ResolvedTextStyle,
        renderedWidth: number,
        lineHeight: number,
    ): void;
}

export interface IDocumentCanvas {
    readonly drawingCanvas: IDrawingCanvas;
    beginDocument(): void;
    beginPage(size: Size): void;
    endPage(): void;
    endDocument(): void;
}
