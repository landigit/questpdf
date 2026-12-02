import type { Color } from '../core/color.js';
import type { Position, Size } from '../core/size.js';
import type { ResolvedTextStyle } from '../core/textStyle.js';

export interface FontMetrics {
    ascender: number;
    descender: number;
    lineHeight: number;
}

export interface ImageDimensions {
    width: number;
    height: number;
}

export interface IDrawingCanvas {
    save(): void;
    restore(): void;
    translate(position: Position): void;
    clipRoundedRectangle(
        position: Position,
        size: Size,
        radiusTopLeft: number,
        radiusTopRight: number,
        radiusBottomRight: number,
        radiusBottomLeft: number,
    ): void;
    drawRectangle(position: Position, size: Size, fillColor: Color): void;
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
    drawLine(
        start: Position,
        end: Position,
        color: Color,
        thickness: number,
        dashPattern?: readonly number[],
    ): void;
    drawHyperlink(position: Position, size: Size, url: string): void;
    drawImage(source: Buffer | string, position: Position, size: Size): void;
    measureImage(source: Buffer | string): ImageDimensions;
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
