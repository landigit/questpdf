import type { Color } from '../core/color.js';
import type { BoxShadowStyle } from '../core/metadata.js';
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
    createDiscardCanvas(): IDrawingCanvas;
    save(): void;
    restore(): void;
    translate(position: Position): void;
    scale(scaleX: number, scaleY: number): void;
    rotate(angleDegrees: number): void;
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
    drawImage(source: Buffer | string, position: Position, size: Size): void;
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
