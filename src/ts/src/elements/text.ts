import type { ColorInput } from '../core/color.js';
import { ContentDirection, TextHorizontalAlignment } from '../core/metadata.js';
import type { IPageContext } from '../core/pageContext.js';
import { SIZE_EPSILON, Size } from '../core/size.js';
import { SpacePlan } from '../core/spacePlan.js';
import { FontPosition, type ResolvedTextStyle, TextDirection, TextStyle } from '../core/textStyle.js';
import { Unit, toPoints } from '../core/unit.js';
import {
    Element,
    type IContentDirectionAware,
    type IPageContextAware,
    type IStateful,
    type ITextBlockDescriptor,
    type ITextDescriptor,
    type ITextPageNumberDescriptor,
    type ITextSpanDescriptor,
    type ITextStyleAware,
    type PageNumberFormatter,
} from './element.js';

export interface TextBlockItem {
    style: TextStyle;
    isDynamicPageNumber: boolean;
    getText(pageContext: IPageContext): string;
}

class TextBlockSpan implements TextBlockItem {
    readonly isDynamicPageNumber = false;
    style: TextStyle = TextStyle.Default;
    text: string;

    constructor(text: string) {
        this.text = text;
    }

    getText(): string {
        return this.text;
    }
}

class TextBlockPageNumber implements TextBlockItem {
    readonly isDynamicPageNumber = true;
    style: TextStyle = TextStyle.Default;
    source: (context: IPageContext) => string;

    constructor(source: (context: IPageContext) => string) {
        this.source = source;
    }

    getText(pageContext: IPageContext): string {
        return this.source(pageContext);
    }
}

interface Token {
    text: string;
    isWhitespace: boolean;
    style: ResolvedTextStyle;
    width: number;
    ascender: number;
    lineHeight: number;
}

interface LineFragment {
    text: string;
    style: ResolvedTextStyle;
    width: number;
    ascender: number;
    lineHeight: number;
    isWhitespace: boolean;
}

interface WrappedLine {
    fragments: LineFragment[];
    width: number;
    lineHeight: number;
    maxAscender: number;
    top: number;
    bottom: number;
    indent: number;
    isParagraphEnd: boolean;
}

const DEFAULT_LINE_CLAMP_ELLIPSIS = '…';

export class TextBlock
    extends Element
    implements IStateful, IPageContextAware, IContentDirectionAware, ITextStyleAware
{
    readonly items: TextBlockItem[] = [];

    alignment?: TextHorizontalAlignment;
    pageContext!: IPageContext;
    contentDirection?: ContentDirection = undefined;
    inheritedTextStyle: TextStyle = TextStyle.Default;

    lineClamp?: number;
    lineClampEllipsis = DEFAULT_LINE_CLAMP_ELLIPSIS;
    paragraphSpacing = 0;
    paragraphFirstLineIndentation = 0;

    private currentLineIndex = 0;
    private isRendered = false;

    private cachedWidth = -1;
    private cachedLines: WrappedLine[] = [];
    private cachedTotalWidth = 0;
    private hasDynamicPageNumbers?: boolean;

    private containsDynamicPageNumbers(): boolean {
        if (this.hasDynamicPageNumbers === undefined) {
            this.hasDynamicPageNumbers = this.items.some((item) => item.isDynamicPageNumber);
        }
        return this.hasDynamicPageNumbers;
    }

    override measure(availableSpace: Size): SpacePlan {
        if (this.items.length === 0 || this.isRendered) {
            return SpacePlan.empty();
        }
        if (availableSpace.isNegative()) {
            return SpacePlan.wrap('The available space is negative.');
        }

        const resolvedItems = this.items.map((item) => ({
            text: item.getText(this.pageContext),
            style: item.style.applyFallback(this.inheritedTextStyle).resolve(),
        }));

        const allText = resolvedItems.map((i) => i.text).join('');
        if (allText.length === 0) {
            return SpacePlan.empty();
        }

        if (allText.trim().length === 0) {
            const newlineCount = (allText.match(/\n/g) ?? []).length;
            const lineCount = Math.max(1, newlineCount);
            const fallbackStyle =
                resolvedItems[0]?.style ?? this.inheritedTextStyle.resolve();
            const metrics = this.canvas.measureFontMetrics(fallbackStyle);
            const requiredHeight = lineCount * metrics.lineHeight;
            return requiredHeight <= availableSpace.height + SIZE_EPSILON
                ? SpacePlan.fullRender(0, requiredHeight)
                : SpacePlan.wrap(
                      'The available vertical space is not sufficient to render whitespace lines.',
                  );
        }

        if (
            availableSpace.width < SIZE_EPSILON ||
            availableSpace.height < SIZE_EPSILON
        ) {
            return SpacePlan.wrap(
                'The available space is not sufficient to render even a single line of text.',
            );
        }

        this.ensureLayout(availableSpace.width, resolvedItems);

        if (this.cachedLines.length === 0) {
            return SpacePlan.fullRender(Size.Zero);
        }

        if (this.cachedTotalWidth > availableSpace.width + SIZE_EPSILON) {
            return SpacePlan.wrap(
                'The available space is not sufficient to fit the wrapped text width.',
            );
        }

        const { linesToDraw, takenHeight } = this.determineLinesToDraw(availableSpace.height);
        if (linesToDraw === 0) {
            return SpacePlan.wrap(
                'The available space is not sufficient to render even a single line of text.',
            );
        }

        const requiredSize = new Size(
            Math.min(this.cachedTotalWidth, availableSpace.width),
            Math.min(takenHeight, availableSpace.height),
        );

        if (this.currentLineIndex + linesToDraw < this.cachedLines.length) {
            return SpacePlan.partialRender(requiredSize);
        }

        return SpacePlan.fullRender(requiredSize);
    }

    override draw(availableSpace: Size): void {
        if (this.items.length === 0 || this.isRendered) {
            return;
        }

        const resolvedItems = this.items.map((item) => ({
            text: item.getText(this.pageContext),
            style: item.style.applyFallback(this.inheritedTextStyle).resolve(),
        }));
        const allText = resolvedItems.map((i) => i.text).join('');
        if (allText.trim().length === 0) {
            this.isRendered = true;
            return;
        }

        this.ensureLayout(availableSpace.width, resolvedItems);
        const { linesToDraw } = this.determineLinesToDraw(availableSpace.height);
        if (linesToDraw === 0) {
            return;
        }

        const firstLineTop = this.cachedLines[this.currentLineIndex].top;
        const align = this.resolveAlignment();

        for (let i = 0; i < linesToDraw; i++) {
            const line = this.cachedLines[this.currentLineIndex + i];
            const yOffset = line.top - firstLineTop;
            this.drawLine(line, yOffset, availableSpace.width, align);
        }

        this.currentLineIndex += linesToDraw;
        if (this.currentLineIndex >= this.cachedLines.length) {
            this.isRendered = true;
        }
    }

    resetState(): void {
        this.currentLineIndex = 0;
        this.isRendered = false;
        if (this.containsDynamicPageNumbers()) {
            this.cachedWidth = -1;
            this.cachedLines = [];
        }
    }

    private ensureLayout(
        maxWidth: number,
        resolvedItems: Array<{ text: string; style: ResolvedTextStyle }>,
    ): void {
        if (
            !this.containsDynamicPageNumbers() &&
            Math.abs(this.cachedWidth - maxWidth) <= SIZE_EPSILON &&
            this.cachedLines.length > 0
        ) {
            return;
        }

        this.cachedWidth = maxWidth;
        const paragraphs = this.splitIntoParagraphTokens(resolvedItems);
        const rawLines = this.wrapParagraphs(paragraphs, maxWidth);
        const clamped = this.applyLineClamp(rawLines, maxWidth);

        this.cachedLines = clamped;
        this.cachedTotalWidth = clamped.reduce(
            (max, line) => Math.max(max, line.width + line.indent),
            0,
        );
    }

    private splitIntoParagraphTokens(
        resolvedItems: Array<{ text: string; style: ResolvedTextStyle }>,
    ): Token[][] {
        const paragraphs: Token[][] = [];
        let currentParagraph: Token[] = [];

        for (const item of resolvedItems) {
            const normalized = item.text.replace(/\r\n/g, '\n');
            const parts = normalized.split('\n');
            const metrics = this.canvas.measureFontMetrics(item.style);

            for (let p = 0; p < parts.length; p++) {
                const segment = parts[p];
                if (segment.length > 0) {
                    const pieces = segment.match(/(\S+|\s+)/g) ?? [];
                    for (const piece of pieces) {
                        currentParagraph.push({
                            text: piece,
                            isWhitespace: /^\s+$/.test(piece),
                            style: item.style,
                            width: this.canvas.measureTextWidth(piece, item.style),
                            ascender: metrics.ascender,
                            lineHeight: metrics.lineHeight,
                        });
                    }
                }

                // Every '\n' ends the current paragraph.
                if (p < parts.length - 1) {
                    paragraphs.push(currentParagraph);
                    currentParagraph = [];
                }
            }
        }

        if (currentParagraph.length > 0 || paragraphs.length === 0) {
            paragraphs.push(currentParagraph);
        }

        return paragraphs;
    }

    private wrapParagraphs(paragraphs: Token[][], maxWidth: number): WrappedLine[] {
        const lines: WrappedLine[] = [];
        const fallbackMetrics = this.canvas.measureFontMetrics(this.inheritedTextStyle.resolve());
        let cursorY = 0;

        for (let pIdx = 0; pIdx < paragraphs.length; pIdx++) {
            const tokens = paragraphs[pIdx];
            if (pIdx > 0 && this.paragraphSpacing > 0) {
                cursorY += this.paragraphSpacing;
            }

            if (tokens.length === 0) {
                const lineHeight = fallbackMetrics.lineHeight;
                lines.push({
                    fragments: [],
                    width: 0,
                    lineHeight,
                    maxAscender: fallbackMetrics.ascender,
                    top: cursorY,
                    bottom: cursorY + lineHeight,
                    indent: 0,
                    isParagraphEnd: true,
                });
                cursorY += lineHeight;
                continue;
            }

            let isFirstLineOfParagraph = true;
            let currentTokens: Token[] = [];
            let currentLineWidth = 0;

            const flushLine = (isParagraphEnd: boolean): void => {
                // Trim trailing whitespace from wrapped lines so alignment is accurate.
                while (
                    currentTokens.length > 0 &&
                    currentTokens[currentTokens.length - 1].isWhitespace
                ) {
                    currentTokens.pop();
                }

                const fragments = mergeAdjacentFragments(currentTokens);
                const width = fragments.reduce((sum, f) => sum + f.width, 0);
                let lineHeight = fallbackMetrics.lineHeight;
                let maxAscender = fallbackMetrics.ascender;
                if (fragments.length > 0) {
                    lineHeight = Math.max(...fragments.map((f) => f.lineHeight));
                    maxAscender = Math.max(...fragments.map((f) => f.ascender));
                }

                const indent = isFirstLineOfParagraph
                    ? Math.min(this.paragraphFirstLineIndentation, Math.max(0, maxWidth - width))
                    : 0;

                lines.push({
                    fragments,
                    width,
                    lineHeight,
                    maxAscender,
                    top: cursorY,
                    bottom: cursorY + lineHeight,
                    indent,
                    isParagraphEnd,
                });

                cursorY += lineHeight;
                currentTokens = [];
                currentLineWidth = 0;
                isFirstLineOfParagraph = false;
            };

            const getLineLimit = (): number => {
                const indent = isFirstLineOfParagraph ? this.paragraphFirstLineIndentation : 0;
                return Math.max(0, maxWidth - indent);
            };

            for (const token of tokens) {
                const lineLimit = getLineLimit();

                if (token.isWhitespace) {
                    // Skip leading wrap-induced whitespace only after line wraps, not on explicit paragraph start.
                    if (currentTokens.length === 0 && !isFirstLineOfParagraph) {
                        continue;
                    }
                    if (currentLineWidth + token.width <= lineLimit + SIZE_EPSILON) {
                        currentTokens.push(token);
                        currentLineWidth += token.width;
                    } else if (currentTokens.length > 0) {
                        flushLine(false);
                    }
                    continue;
                }

                if (currentLineWidth + token.width <= lineLimit + SIZE_EPSILON) {
                    currentTokens.push(token);
                    currentLineWidth += token.width;
                    continue;
                }

                // Word doesn't fit on current line.
                if (currentTokens.length > 0) {
                    flushLine(false);
                }

                const freshLimit = getLineLimit();
                if (token.width <= freshLimit + SIZE_EPSILON) {
                    currentTokens.push(token);
                    currentLineWidth += token.width;
                    continue;
                }

                // Single word exceeds line width: break into character chunks.
                const charChunks = this.splitWordToFit(token, freshLimit);
                for (let c = 0; c < charChunks.length; c++) {
                    const chunk = charChunks[c];
                    if (currentLineWidth + chunk.width > getLineLimit() + SIZE_EPSILON && currentTokens.length > 0) {
                        flushLine(false);
                    }
                    currentTokens.push(chunk);
                    currentLineWidth += chunk.width;
                }
            }

            if (currentTokens.length > 0) {
                flushLine(true);
            } else if (lines.length > 0) {
                lines[lines.length - 1].isParagraphEnd = true;
            }
        }

        return lines;
    }

    private splitWordToFit(token: Token, maxWidth: number): Token[] {
        const result: Token[] = [];
        let buffer = '';
        let bufferWidth = 0;

        for (const ch of token.text) {
            const candidate = buffer + ch;
            const candidateWidth = this.canvas.measureTextWidth(candidate, token.style);
            if (candidateWidth > maxWidth + SIZE_EPSILON && buffer.length > 0) {
                result.push({
                    ...token,
                    text: buffer,
                    width: bufferWidth,
                });
                buffer = ch;
                bufferWidth = this.canvas.measureTextWidth(ch, token.style);
            } else {
                buffer = candidate;
                bufferWidth = candidateWidth;
            }
        }

        if (buffer.length > 0) {
            result.push({
                ...token,
                text: buffer,
                width: bufferWidth,
            });
        }

        return result;
    }

    private applyLineClamp(lines: WrappedLine[], maxWidth: number): WrappedLine[] {
        if (this.lineClamp === undefined) {
            return lines;
        }
        if (this.lineClamp <= 0) {
            return [];
        }
        if (lines.length <= this.lineClamp) {
            return lines;
        }

        const kept = lines.slice(0, this.lineClamp);
        const last = kept[kept.length - 1];
        const ellipsis = this.lineClampEllipsis;

        if (last.fragments.length > 0 && ellipsis.length > 0) {
            const lastFrag = last.fragments[last.fragments.length - 1];
            const ellipsisWidth = this.canvas.measureTextWidth(ellipsis, lastFrag.style);
            const otherWidth = last.fragments
                .slice(0, -1)
                .reduce((sum, f) => sum + f.width, 0);
            const availableForLast = Math.max(0, maxWidth - last.indent - otherWidth - ellipsisWidth);

            let trimmed = lastFrag.text;
            while (
                trimmed.length > 0 &&
                this.canvas.measureTextWidth(trimmed, lastFrag.style) > availableForLast + SIZE_EPSILON
            ) {
                trimmed = trimmed.slice(0, -1);
            }
            const nextText = trimmed.trimEnd() + ellipsis;
            const nextWidth = this.canvas.measureTextWidth(nextText, lastFrag.style);
            last.fragments[last.fragments.length - 1] = {
                ...lastFrag,
                text: nextText,
                width: nextWidth,
                isWhitespace: false,
            };
            last.width = otherWidth + nextWidth;
        }
        last.isParagraphEnd = true;
        return kept;
    }

    private determineLinesToDraw(availableHeight: number): {
        linesToDraw: number;
        takenHeight: number;
    } {
        if (this.currentLineIndex >= this.cachedLines.length) {
            return { linesToDraw: 0, takenHeight: 0 };
        }
        const firstLine = this.cachedLines[this.currentLineIndex];
        const limit = availableHeight + SIZE_EPSILON;
        let count = 0;

        for (let i = this.currentLineIndex; i < this.cachedLines.length; i++) {
            if (this.cachedLines[i].bottom - firstLine.top > limit) {
                break;
            }
            count++;
        }

        if (count === 0) {
            return { linesToDraw: 0, takenHeight: 0 };
        }

        const lastLine = this.cachedLines[this.currentLineIndex + count - 1];
        return {
            linesToDraw: count,
            takenHeight: lastLine.bottom - firstLine.top,
        };
    }

    private resolveAlignment(): TextHorizontalAlignment {
        const align = this.alignment ?? TextHorizontalAlignment.Start;
        const dir = this.contentDirection ?? ContentDirection.LeftToRight;
        if (align === TextHorizontalAlignment.Start) {
            return dir === ContentDirection.RightToLeft
                ? TextHorizontalAlignment.Right
                : TextHorizontalAlignment.Left;
        }
        if (align === TextHorizontalAlignment.End) {
            return dir === ContentDirection.RightToLeft
                ? TextHorizontalAlignment.Left
                : TextHorizontalAlignment.Right;
        }
        return align;
    }

    private drawLine(
        line: WrappedLine,
        yOffset: number,
        availableWidth: number,
        align: TextHorizontalAlignment,
    ): void {
        if (line.fragments.length === 0) {
            return;
        }

        let startX = line.indent;
        if (align === TextHorizontalAlignment.Center) {
            startX = Math.max(0, (availableWidth - line.width) / 2);
        } else if (align === TextHorizontalAlignment.Right) {
            startX = Math.max(0, availableWidth - line.width);
        }

        let extraSpacePerGap = 0;
        if (align === TextHorizontalAlignment.Justify && !line.isParagraphEnd) {
            const whitespaceCount = line.fragments.filter((f) => f.isWhitespace).length;
            const remaining = availableWidth - line.indent - line.width;
            if (whitespaceCount > 0 && remaining > SIZE_EPSILON) {
                extraSpacePerGap = remaining / whitespaceCount;
            }
        }

        let cursorX = startX;
        for (const fragment of line.fragments) {
            if (fragment.isWhitespace && extraSpacePerGap > 0) {
                cursorX += fragment.width + extraSpacePerGap;
                continue;
            }

            let yShift = line.maxAscender - fragment.ascender;
            if (fragment.style.fontPosition === FontPosition.Superscript) {
                yShift -= line.maxAscender * 0.25;
            } else if (fragment.style.fontPosition === FontPosition.Subscript) {
                yShift += line.maxAscender * 0.2;
            }

            this.canvas.drawTextFragment(
                fragment.text,
                cursorX,
                yOffset + yShift,
                fragment.style,
                fragment.width,
                fragment.lineHeight,
            );
            cursorX += fragment.width;
        }
    }
}

function mergeAdjacentFragments(tokens: Token[]): LineFragment[] {
    const fragments: LineFragment[] = [];
    for (const token of tokens) {
        const prev = fragments[fragments.length - 1];
        if (
            prev &&
            !prev.isWhitespace &&
            !token.isWhitespace &&
            prev.style === token.style
        ) {
            prev.text += token.text;
            prev.width += token.width;
        } else {
            fragments.push({
                text: token.text,
                style: token.style,
                width: token.width,
                ascender: token.ascender,
                lineHeight: token.lineHeight,
                isWhitespace: token.isWhitespace,
            });
        }
    }
    return fragments;
}

export class TextSpanDescriptor implements ITextSpanDescriptor {
    constructor(protected readonly span: TextBlockItem) {}

    style(styleOrUpdater: TextStyle | ((style: TextStyle) => TextStyle)): this {
        this.span.style =
            typeof styleOrUpdater === 'function'
                ? styleOrUpdater(this.span.style)
                : styleOrUpdater;
        return this;
    }

    fontColor(color: ColorInput): this {
        this.span.style = this.span.style.fontColor(color);
        return this;
    }

    backgroundColor(color: ColorInput): this {
        this.span.style = this.span.style.backgroundColor(color);
        return this;
    }

    fontFamily(...families: string[]): this {
        this.span.style = this.span.style.fontFamily(...families);
        return this;
    }

    fontSize(value: number): this {
        this.span.style = this.span.style.fontSize(value);
        return this;
    }

    lineHeight(factor: number): this {
        this.span.style = this.span.style.lineHeight(factor);
        return this;
    }

    letterSpacing(value: number): this {
        this.span.style = this.span.style.letterSpacing(value);
        return this;
    }

    italic(value = true): this {
        this.span.style = this.span.style.italic(value);
        return this;
    }

    breakAnywhere(value = true): this {
        this.span.style = this.span.style.breakAnywhere(value);
        return this;
    }

    underline(value = true): this {
        this.span.style = this.span.style.underline(value);
        return this;
    }

    strikethrough(value = true): this {
        this.span.style = this.span.style.strikethrough(value);
        return this;
    }

    decorationColor(color: ColorInput): this {
        this.span.style = this.span.style.decorationColor(color);
        return this;
    }

    decorationThickness(factor: number): this {
        this.span.style = this.span.style.decorationThickness(factor);
        return this;
    }

    bold(): this {
        this.span.style = this.span.style.bold();
        return this;
    }

    semiBold(): this {
        this.span.style = this.span.style.semiBold();
        return this;
    }

    medium(): this {
        this.span.style = this.span.style.medium();
        return this;
    }

    light(): this {
        this.span.style = this.span.style.light();
        return this;
    }

    thin(): this {
        this.span.style = this.span.style.thin();
        return this;
    }

    extraLight(): this {
        this.span.style = this.span.style.extraLight();
        return this;
    }

    extraBold(): this {
        this.span.style = this.span.style.extraBold();
        return this;
    }

    black(): this {
        this.span.style = this.span.style.black();
        return this;
    }

    normalWeight(): this {
        this.span.style = this.span.style.normalWeight();
        return this;
    }

    subscript(): this {
        this.span.style = this.span.style.subscript();
        return this;
    }

    superscript(): this {
        this.span.style = this.span.style.superscript();
        return this;
    }

    normalPosition(): this {
        this.span.style = this.span.style.normalPosition();
        return this;
    }

    hyperlink(url: string): this {
        this.span.style = this.span.style.hyperlink(url);
        return this;
    }
}

export class TextPageNumberDescriptor
    extends TextSpanDescriptor
    implements ITextPageNumberDescriptor
{
    constructor(
        private readonly pageNumberItem: TextBlockPageNumber,
        private readonly extractor: (context: IPageContext) => number | null | undefined,
    ) {
        super(pageNumberItem);
    }

    format(formatter: PageNumberFormatter): this {
        this.pageNumberItem.source = (ctx) => formatter(this.extractor(ctx) ?? null);
        return this;
    }
}

export class TextBlockDescriptor extends TextSpanDescriptor implements ITextBlockDescriptor {
    constructor(
        private readonly textBlock: TextBlock,
        span: TextBlockItem,
    ) {
        super(span);
    }

    alignLeft(): this {
        this.textBlock.alignment = TextHorizontalAlignment.Left;
        return this;
    }

    alignCenter(): this {
        this.textBlock.alignment = TextHorizontalAlignment.Center;
        return this;
    }

    alignRight(): this {
        this.textBlock.alignment = TextHorizontalAlignment.Right;
        return this;
    }

    justify(): this {
        this.textBlock.alignment = TextHorizontalAlignment.Justify;
        return this;
    }

    alignStart(): this {
        this.textBlock.alignment = TextHorizontalAlignment.Start;
        return this;
    }

    alignEnd(): this {
        this.textBlock.alignment = TextHorizontalAlignment.End;
        return this;
    }

    clampLines(maxLines: number, ellipsis = DEFAULT_LINE_CLAMP_ELLIPSIS): this {
        if (maxLines < 0) {
            throw new RangeError('Line clamp must be greater than or equal to zero.');
        }
        this.textBlock.lineClamp = maxLines;
        this.textBlock.lineClampEllipsis = ellipsis;
        return this;
    }

    paragraphSpacing(value: number, unit: Unit = Unit.Point): this {
        if (value < 0) {
            throw new RangeError('Paragraph spacing must be greater than or equal to zero.');
        }
        this.textBlock.paragraphSpacing = toPoints(value, unit);
        return this;
    }

    paragraphFirstLineIndentation(value: number, unit: Unit = Unit.Point): this {
        if (value < 0) {
            throw new RangeError('Paragraph indentation must be greater than or equal to zero.');
        }
        this.textBlock.paragraphFirstLineIndentation = toPoints(value, unit);
        return this;
    }
}

export class TextDescriptor implements ITextDescriptor {
    readonly textBlock = new TextBlock();
    private blockDefaultStyle?: TextStyle;

    private applyBlockDefault(span: TextBlockItem): void {
        if (this.blockDefaultStyle) {
            span.style = span.style.applyFallback(this.blockDefaultStyle);
        }
    }

    finalize(): TextBlock {
        if (this.blockDefaultStyle) {
            for (const item of this.textBlock.items) {
                item.style = item.style.applyFallback(this.blockDefaultStyle);
            }
        }
        return this.textBlock;
    }

    defaultTextStyle(styleOrUpdater: TextStyle | ((style: TextStyle) => TextStyle)): void {
        this.blockDefaultStyle =
            typeof styleOrUpdater === 'function'
                ? styleOrUpdater(TextStyle.Default)
                : styleOrUpdater;
    }

    alignLeft(): void {
        this.textBlock.alignment = TextHorizontalAlignment.Left;
    }

    alignCenter(): void {
        this.textBlock.alignment = TextHorizontalAlignment.Center;
    }

    alignRight(): void {
        this.textBlock.alignment = TextHorizontalAlignment.Right;
    }

    justify(): void {
        this.textBlock.alignment = TextHorizontalAlignment.Justify;
    }

    alignStart(): void {
        this.textBlock.alignment = TextHorizontalAlignment.Start;
    }

    alignEnd(): void {
        this.textBlock.alignment = TextHorizontalAlignment.End;
    }

    clampLines(maxLines: number, ellipsis = DEFAULT_LINE_CLAMP_ELLIPSIS): void {
        if (maxLines < 0) {
            throw new RangeError('Line clamp must be greater than or equal to zero.');
        }
        this.textBlock.lineClamp = maxLines;
        this.textBlock.lineClampEllipsis = ellipsis;
    }

    paragraphSpacing(value: number, unit: Unit = Unit.Point): void {
        if (value < 0) {
            throw new RangeError('Paragraph spacing must be greater than or equal to zero.');
        }
        this.textBlock.paragraphSpacing = toPoints(value, unit);
    }

    paragraphFirstLineIndentation(value: number, unit: Unit = Unit.Point): void {
        if (value < 0) {
            throw new RangeError('Paragraph indentation must be greater than or equal to zero.');
        }
        this.textBlock.paragraphFirstLineIndentation = toPoints(value, unit);
    }

    span(text: string | number | null | undefined): ITextSpanDescriptor {
        if (text === null || text === undefined) {
            return new TextSpanDescriptor(new TextBlockSpan(''));
        }
        const span = new TextBlockSpan(String(text));
        this.applyBlockDefault(span);
        this.textBlock.items.push(span);
        return new TextSpanDescriptor(span);
    }

    line(text?: string | number | null): ITextSpanDescriptor {
        const value = text === null || text === undefined ? '' : String(text);
        return this.span(`${value}\n`);
    }

    emptyLine(): ITextSpanDescriptor {
        return this.span('\n');
    }

    hyperlink(text: string, url: string): ITextSpanDescriptor {
        return this.span(text).hyperlink(url);
    }

    private pageNumber(
        extractor: (context: IPageContext) => number | null | undefined,
    ): ITextPageNumberDescriptor {
        const item = new TextBlockPageNumber((ctx) => {
            const value = extractor(ctx);
            return value === null || value === undefined ? '1' : String(value);
        });
        this.applyBlockDefault(item);
        this.textBlock.items.push(item);
        return new TextPageNumberDescriptor(item, extractor);
    }

    currentPageNumber(): ITextPageNumberDescriptor {
        return this.pageNumber((ctx) => ctx.currentPage);
    }

    totalPages(): ITextPageNumberDescriptor {
        return this.pageNumber((ctx) =>
            ctx.isInitialRenderingPhase ? null : ctx.documentLength,
        );
    }

    beginPageNumberOfSection(sectionName: string): ITextPageNumberDescriptor {
        return this.pageNumber((ctx) =>
            ctx.isInitialRenderingPhase ? null : ctx.getLocation(sectionName)?.pageStart,
        );
    }

    endPageNumberOfSection(sectionName: string): ITextPageNumberDescriptor {
        return this.pageNumber((ctx) =>
            ctx.isInitialRenderingPhase ? null : ctx.getLocation(sectionName)?.pageEnd,
        );
    }

    pageNumberWithinSection(sectionName: string): ITextPageNumberDescriptor {
        return this.pageNumber((ctx) => {
            if (ctx.isInitialRenderingPhase) return null;
            const loc = ctx.getLocation(sectionName);
            return loc ? ctx.currentPage - loc.pageStart + 1 : null;
        });
    }
}
