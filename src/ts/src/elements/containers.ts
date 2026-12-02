import { Color, type ColorInput } from '../core/color.js';
import { Colors } from '../core/colors.js';
import { DocumentComposeError } from '../core/errors.js';
import {
    AspectRatioOption,
    type BoxShadowStyle,
    ContentDirection,
    HorizontalAlignment,
    ImageScaling,
    VerticalAlignment,
} from '../core/metadata.js';
import type { IPageContext } from '../core/pageContext.js';
import { Position, SIZE_EPSILON, Size } from '../core/size.js';
import { SpacePlan, SpacePlanType } from '../core/spacePlan.js';
import { TextStyle } from '../core/textStyle.js';
import { Unit, toPoints } from '../core/unit.js';
import {
    BaseContainer,
    type DynamicContext,
    type DynamicImageContext,
    Element,
    Empty,
    type IColumnDescriptor,
    type IComponent,
    type IContainer,
    type IContentDirectionAware,
    type IDecorationDescriptor,
    type IDynamicComponent,
    type IDynamicImageDescriptor,
    type IGridDescriptor,
    type IImageDescriptor,
    type IInlinedDescriptor,
    type ILayerElement,
    type ILayersDescriptor,
    type ILineDescriptor,
    type IMultiColumnDescriptor,
    type IPageContextAware,
    type IRowDescriptor,
    type IRowItemElement,
    type IStateful,
    type ISvgDescriptor,
    type ITableCellContainer,
    type ITableCellElement,
    type ITableDescriptor,
    type ITextBlockDescriptor,
    type ITextDescriptor,
    type ITextStyleAware,
    RowItemType,
    type ShowIfContext,
    applyContentDirection,
    applyInheritedTextStyle,
    injectDependencies,
    isEmptyElement,
    registerElementFactories,
    resetAllStates,
    visitChildren,
} from './element.js';
import {
    AspectRatioElement,
    AutoAspectRatioMedia,
    DynamicImageDescriptor,
    DynamicMediaElement,
    ImageElement,
    MediaAspectRatioDescriptor,
    SvgImageElement,
    SvgPathElement,
} from './image.js';
import {
    ColumnDescriptor,
    DecorationDescriptor,
    GridDescriptor,
    InlinedDescriptor,
    LayersDescriptor,
    MultiColumnDescriptor,
    RowDescriptor,
} from './layout.js';
import { LineDescriptor, LineElement, LineType } from './line.js';
import { TableDescriptor } from './table.js';
import { TextBlock, TextBlockDescriptor, TextDescriptor } from './text.js';

export abstract class FluentContainer extends BaseContainer implements IContainer {
    element<T extends Element>(child: T): T {
        if (this.child !== Empty.instance) {
            throw new DocumentComposeError(
                'Cannot assign multiple child elements to a single-child container. ' +
                    'Use column(), row(), table(), or layers() to group multiple items.',
            );
        }
        if ((this as Element) !== (child as Element)) {
            this.child = child;
        }
        return child;
    }

    compose(handler: (container: IContainer) => void): void {
        const container = new Container();
        this.element(container);
        handler(container);
    }

    component(component: IComponent): void {
        const container = new Container();
        this.element(container);
        component.compose(container);
    }

    style(handler: (container: IContainer) => IContainer): IContainer {
        return handler(this);
    }

    styleIf(condition: boolean, handler: (container: IContainer) => IContainer): IContainer {
        return condition ? handler(this) : this;
    }

    // --- Padding ---

    private applyPadding(top = 0, bottom = 0, left = 0, right = 0): IContainer {
        const padding = this instanceof PaddingElement ? this : this.element(new PaddingElement());
        padding.top += top;
        padding.bottom += bottom;
        padding.left += left;
        padding.right += right;
        return padding;
    }

    padding(value: number, unit: Unit = Unit.Point): IContainer {
        const pts = toPoints(value, unit);
        return this.applyPadding(pts, pts, pts, pts);
    }

    paddingHorizontal(value: number, unit: Unit = Unit.Point): IContainer {
        const pts = toPoints(value, unit);
        return this.applyPadding(0, 0, pts, pts);
    }

    paddingVertical(value: number, unit: Unit = Unit.Point): IContainer {
        const pts = toPoints(value, unit);
        return this.applyPadding(pts, pts, 0, 0);
    }

    paddingTop(value: number, unit: Unit = Unit.Point): IContainer {
        return this.applyPadding(toPoints(value, unit), 0, 0, 0);
    }

    paddingBottom(value: number, unit: Unit = Unit.Point): IContainer {
        return this.applyPadding(0, toPoints(value, unit), 0, 0);
    }

    paddingLeft(value: number, unit: Unit = Unit.Point): IContainer {
        return this.applyPadding(0, 0, toPoints(value, unit), 0);
    }

    paddingRight(value: number, unit: Unit = Unit.Point): IContainer {
        return this.applyPadding(0, 0, 0, toPoints(value, unit));
    }

    // --- StyledBox (Background, Border, Corner Radius) ---

    private getOrWrapStyledBox(): StyledBoxElement {
        return this instanceof StyledBoxElement ? this : this.element(new StyledBoxElement());
    }

    private applyBorder(
        top?: number,
        bottom?: number,
        left?: number,
        right?: number,
    ): IContainer {
        const box = this.getOrWrapStyledBox();
        if (box.borderColorValue.isTransparent) {
            box.borderColorValue = Colors.Black;
        }
        if (top !== undefined) {
            if (top < 0) throw new RangeError('Top border thickness cannot be negative.');
            box.borderTopValue = top;
        }
        if (bottom !== undefined) {
            if (bottom < 0) throw new RangeError('Bottom border thickness cannot be negative.');
            box.borderBottomValue = bottom;
        }
        if (left !== undefined) {
            if (left < 0) throw new RangeError('Left border thickness cannot be negative.');
            box.borderLeftValue = left;
        }
        if (right !== undefined) {
            if (right < 0) throw new RangeError('Right border thickness cannot be negative.');
            box.borderRightValue = right;
        }
        return box;
    }

    background(color: ColorInput): IContainer {
        const box = this.getOrWrapStyledBox();
        box.backgroundColorValue = Color.parse(color);
        box.backgroundGradientColors = undefined;
        return box;
    }

    backgroundLinearGradient(angle: number, colors: ColorInput[]): IContainer {
        if (colors.length === 0) {
            throw new RangeError('Linear gradient requires at least one color.');
        }
        const box = this.getOrWrapStyledBox();
        box.backgroundGradientColors = colors.map((c) => Color.parse(c));
        box.backgroundGradientAngle = angle;
        return box;
    }

    border(value: number, unit?: Unit): IContainer;
    border(all: number, color: ColorInput): IContainer;
    border(value: number, unitOrColor?: Unit | ColorInput): IContainer {
        if (
            unitOrColor !== undefined &&
            typeof unitOrColor === 'string' &&
            Object.values(Unit).includes(unitOrColor as Unit)
        ) {
            const pts = toPoints(value, unitOrColor as Unit);
            return this.applyBorder(pts, pts, pts, pts);
        }
        if (unitOrColor !== undefined) {
            const pts = toPoints(value, Unit.Point);
            return this.applyBorder(pts, pts, pts, pts).borderColor(unitOrColor as ColorInput);
        }
        const pts = toPoints(value, Unit.Point);
        return this.applyBorder(pts, pts, pts, pts);
    }

    borderVertical(value: number, unit: Unit = Unit.Point): IContainer {
        const pts = toPoints(value, unit);
        return this.applyBorder(undefined, undefined, pts, pts);
    }

    borderHorizontal(value: number, unit: Unit = Unit.Point): IContainer {
        const pts = toPoints(value, unit);
        return this.applyBorder(pts, pts, undefined, undefined);
    }

    borderTop(value: number, unit: Unit = Unit.Point): IContainer {
        return this.applyBorder(toPoints(value, unit));
    }

    borderBottom(value: number, unit: Unit = Unit.Point): IContainer {
        return this.applyBorder(undefined, toPoints(value, unit));
    }

    borderLeft(value: number, unit: Unit = Unit.Point): IContainer {
        return this.applyBorder(undefined, undefined, toPoints(value, unit));
    }

    borderRight(value: number, unit: Unit = Unit.Point): IContainer {
        return this.applyBorder(undefined, undefined, undefined, toPoints(value, unit));
    }

    borderColor(color: ColorInput): IContainer {
        const box = this.getOrWrapStyledBox();
        box.borderColorValue = Color.parse(color);
        box.borderGradientColors = undefined;
        return box;
    }

    borderLinearGradient(angle: number, colors: ColorInput[]): IContainer {
        if (colors.length === 0) {
            throw new RangeError('Linear gradient border requires at least one color.');
        }
        const box = this.getOrWrapStyledBox();
        box.borderGradientColors = colors.map((c) => Color.parse(c));
        box.borderGradientAngle = angle;
        return box;
    }

    borderAlignmentInside(): IContainer {
        const box = this.getOrWrapStyledBox();
        box.borderAlignmentValue = 0;
        return box;
    }

    borderAlignmentMiddle(): IContainer {
        const box = this.getOrWrapStyledBox();
        box.borderAlignmentValue = 0.5;
        return box;
    }

    borderAlignmentOutside(): IContainer {
        const box = this.getOrWrapStyledBox();
        box.borderAlignmentValue = 1;
        return box;
    }

    private applyCornerRadius(
        topLeft?: number,
        topRight?: number,
        bottomRight?: number,
        bottomLeft?: number,
    ): IContainer {
        const box = this.getOrWrapStyledBox();
        if (topLeft !== undefined) {
            if (topLeft < 0) throw new RangeError('Corner radius cannot be negative.');
            box.radiusTopLeft = topLeft;
        }
        if (topRight !== undefined) {
            if (topRight < 0) throw new RangeError('Corner radius cannot be negative.');
            box.radiusTopRight = topRight;
        }
        if (bottomRight !== undefined) {
            if (bottomRight < 0) throw new RangeError('Corner radius cannot be negative.');
            box.radiusBottomRight = bottomRight;
        }
        if (bottomLeft !== undefined) {
            if (bottomLeft < 0) throw new RangeError('Corner radius cannot be negative.');
            box.radiusBottomLeft = bottomLeft;
        }
        return box;
    }

    cornerRadius(value: number, unit: Unit = Unit.Point): IContainer {
        const pts = toPoints(value, unit);
        return this.applyCornerRadius(pts, pts, pts, pts);
    }

    cornerRadiusTopLeft(value: number, unit: Unit = Unit.Point): IContainer {
        return this.applyCornerRadius(toPoints(value, unit));
    }

    cornerRadiusTopRight(value: number, unit: Unit = Unit.Point): IContainer {
        return this.applyCornerRadius(undefined, toPoints(value, unit));
    }

    cornerRadiusBottomLeft(value: number, unit: Unit = Unit.Point): IContainer {
        return this.applyCornerRadius(undefined, undefined, undefined, toPoints(value, unit));
    }

    cornerRadiusBottomRight(value: number, unit: Unit = Unit.Point): IContainer {
        return this.applyCornerRadius(undefined, undefined, toPoints(value, unit));
    }

    shadow(style: BoxShadowStyle): IContainer {
        const box = this.getOrWrapStyledBox();
        box.shadowStyle = style;
        return box;
    }

    // --- Constrained & Extend & Shrink & AspectRatio ---

    private getOrWrapConstrained(): ConstrainedElement {
        return this instanceof ConstrainedElement
            ? this
            : this.element(new ConstrainedElement());
    }

    width(value: number, unit: Unit = Unit.Point): IContainer {
        const pts = toPoints(value, unit);
        if (pts < 0) throw new RangeError('Width cannot be negative.');
        const c = this.getOrWrapConstrained();
        c.minWidthValue = pts;
        c.maxWidthValue = pts;
        return c;
    }

    minWidth(value: number, unit: Unit = Unit.Point): IContainer {
        const pts = toPoints(value, unit);
        if (pts < 0) throw new RangeError('MinWidth cannot be negative.');
        const c = this.getOrWrapConstrained();
        c.minWidthValue = pts;
        return c;
    }

    maxWidth(value: number, unit: Unit = Unit.Point): IContainer {
        const pts = toPoints(value, unit);
        if (pts < 0) throw new RangeError('MaxWidth cannot be negative.');
        const c = this.getOrWrapConstrained();
        c.maxWidthValue = pts;
        return c;
    }

    height(value: number, unit: Unit = Unit.Point): IContainer {
        const pts = toPoints(value, unit);
        if (pts < 0) throw new RangeError('Height cannot be negative.');
        const c = this.getOrWrapConstrained();
        c.minHeightValue = pts;
        c.maxHeightValue = pts;
        return c;
    }

    minHeight(value: number, unit: Unit = Unit.Point): IContainer {
        const pts = toPoints(value, unit);
        if (pts < 0) throw new RangeError('MinHeight cannot be negative.');
        const c = this.getOrWrapConstrained();
        c.minHeightValue = pts;
        return c;
    }

    maxHeight(value: number, unit: Unit = Unit.Point): IContainer {
        const pts = toPoints(value, unit);
        if (pts < 0) throw new RangeError('MaxHeight cannot be negative.');
        const c = this.getOrWrapConstrained();
        c.maxHeightValue = pts;
        return c;
    }

    private getOrWrapExtend(): ExtendElement {
        return this instanceof ExtendElement ? this : this.element(new ExtendElement());
    }

    extend(): IContainer {
        const ext = this.getOrWrapExtend();
        ext.extendHorizontalFlag = true;
        ext.extendVerticalFlag = true;
        return ext;
    }

    extendHorizontal(): IContainer {
        const ext = this.getOrWrapExtend();
        ext.extendHorizontalFlag = true;
        return ext;
    }

    extendVertical(): IContainer {
        const ext = this.getOrWrapExtend();
        ext.extendVerticalFlag = true;
        return ext;
    }

    private applyShrink(horizontal?: boolean, vertical?: boolean): IContainer {
        const el = this instanceof ShrinkElement ? this : this.element(new ShrinkElement());
        if (horizontal !== undefined) el.shrinkHorizontalFlag = horizontal;
        if (vertical !== undefined) el.shrinkVerticalFlag = vertical;
        return el;
    }

    shrink(): IContainer {
        return this.applyShrink(true, true);
    }

    shrinkVertical(): IContainer {
        return this.applyShrink(undefined, true);
    }

    shrinkHorizontal(): IContainer {
        return this.applyShrink(true, undefined);
    }

    box(): IContainer {
        return this.shrink();
    }

    minimalBox(): IContainer {
        return this.shrink();
    }

    unconstrained(): IContainer {
        return this.element(new UnconstrainedElement());
    }

    aspectRatio(ratio: number, option: AspectRatioOption = AspectRatioOption.FitArea): IContainer {
        if (ratio <= 0) {
            throw new RangeError('Aspect ratio must be greater than zero.');
        }
        const el = new AspectRatioElement();
        el.ratio = ratio;
        el.option = option;
        const container = new Container();
        el.child = container;
        this.element(el);
        return container;
    }

    private getOrWrapScale(): ScaleElement {
        return this instanceof ScaleElement ? this : this.element(new ScaleElement());
    }

    scale(factor: number): IContainer {
        if (!Number.isFinite(factor) || Math.abs(factor) < SIZE_EPSILON) {
            throw new RangeError('Scale factor must be a finite non-zero number.');
        }
        const s = this.getOrWrapScale();
        s.scaleX *= factor;
        s.scaleY *= factor;
        return s;
    }

    scaleHorizontal(factor: number): IContainer {
        if (!Number.isFinite(factor) || Math.abs(factor) < SIZE_EPSILON) {
            throw new RangeError('Scale factor must be a finite non-zero number.');
        }
        const s = this.getOrWrapScale();
        s.scaleX *= factor;
        return s;
    }

    scaleVertical(factor: number): IContainer {
        if (!Number.isFinite(factor) || Math.abs(factor) < SIZE_EPSILON) {
            throw new RangeError('Scale factor must be a finite non-zero number.');
        }
        const s = this.getOrWrapScale();
        s.scaleY *= factor;
        return s;
    }

    scaleToFit(): IContainer {
        return this.element(new ScaleToFitElement());
    }

    flipHorizontal(): IContainer {
        return this.scaleHorizontal(-1);
    }

    flipVertical(): IContainer {
        return this.scaleVertical(-1);
    }

    flipOver(): IContainer {
        return this.scale(-1);
    }

    rotate(angle: number): IContainer {
        if (!Number.isFinite(angle)) {
            throw new RangeError('Rotation angle must be finite.');
        }
        const el = this instanceof RotateElement ? this : this.element(new RotateElement());
        el.angleValue += angle;
        return el;
    }

    private applyRotateLayout(turnsDelta: number): IContainer {
        const el =
            this instanceof RotateLayoutElement ? this : this.element(new RotateLayoutElement());
        el.turnCount += turnsDelta;
        return el;
    }

    rotateLayoutClockwise(): IContainer {
        return this.applyRotateLayout(1);
    }

    rotateLayoutCounterclockwise(): IContainer {
        return this.applyRotateLayout(-1);
    }

    rotateRight(): IContainer {
        return this.applyRotateLayout(1);
    }

    rotateLeft(): IContainer {
        return this.applyRotateLayout(-1);
    }

    private applyOffset(x: number, y: number): IContainer {
        const el = this instanceof OffsetElement ? this : this.element(new OffsetElement());
        el.offsetXValue += x;
        el.offsetYValue += y;
        return el;
    }

    translate(x: number, y: number, unit: Unit = Unit.Point): IContainer {
        return this.applyOffset(toPoints(x, unit), toPoints(y, unit));
    }

    translateX(value: number, unit: Unit = Unit.Point): IContainer {
        return this.applyOffset(toPoints(value, unit), 0);
    }

    translateY(value: number, unit: Unit = Unit.Point): IContainer {
        return this.applyOffset(0, toPoints(value, unit));
    }

    offsetX(value: number, unit: Unit = Unit.Point): IContainer {
        return this.translateX(value, unit);
    }

    offsetY(value: number, unit: Unit = Unit.Point): IContainer {
        return this.translateY(value, unit);
    }

    zIndex(depth: number): IContainer {
        if (!Number.isFinite(depth)) {
            throw new RangeError('zIndex depth must be a finite number.');
        }
        if (this instanceof LayerElement) {
            this.zIndexDepth = depth;
            return this;
        }
        const el = this instanceof ZIndexElement ? this : this.element(new ZIndexElement());
        el.zIndexDepth = depth;
        return el;
    }

    container(): IContainer {
        return this.element(new Container());
    }

    // --- Alignment ---

    private getOrWrapAlignment(): AlignmentElement {
        return this instanceof AlignmentElement ? this : this.element(new AlignmentElement());
    }

    alignLeft(): IContainer {
        const a = this.getOrWrapAlignment();
        a.horizontal = HorizontalAlignment.Left;
        return a;
    }

    alignCenter(): IContainer {
        const a = this.getOrWrapAlignment();
        a.horizontal = HorizontalAlignment.Center;
        return a;
    }

    alignRight(): IContainer {
        const a = this.getOrWrapAlignment();
        a.horizontal = HorizontalAlignment.Right;
        return a;
    }

    alignTop(): IContainer {
        const a = this.getOrWrapAlignment();
        a.vertical = VerticalAlignment.Top;
        return a;
    }

    alignMiddle(): IContainer {
        const a = this.getOrWrapAlignment();
        a.vertical = VerticalAlignment.Middle;
        return a;
    }

    alignBottom(): IContainer {
        const a = this.getOrWrapAlignment();
        a.vertical = VerticalAlignment.Bottom;
        return a;
    }

    // --- Text Style & Flow Controls ---

    defaultTextStyle(
        styleOrUpdater: TextStyle | ((style: TextStyle) => TextStyle),
    ): IContainer {
        const node = new DefaultTextStyleElement();
        node.inheritedTextStyle =
            typeof styleOrUpdater === 'function'
                ? styleOrUpdater(TextStyle.Default)
                : styleOrUpdater;
        return this.element(node);
    }

    showOnce(): IContainer {
        return this.element(new ShowOnceElement());
    }

    showOnlyFirstOccurrence(): IContainer {
        return this.showOnce();
    }

    skipOnce(): IContainer {
        return this.element(new SkipOnceElement());
    }

    skipFirstOccurrence(): IContainer {
        return this.skipOnce();
    }

    showEntire(): IContainer {
        return this.element(new ShowEntireElement());
    }

    showIf(conditionOrPredicate: boolean | ((context: ShowIfContext) => boolean)): IContainer {
        if (typeof conditionOrPredicate === 'boolean') {
            if (!conditionOrPredicate) {
                return new Container();
            }
            return this;
        }
        const node = new ShowIfElement(conditionOrPredicate);
        return this.element(node);
    }

    ensureSpace(minHeight = 150, unit: Unit = Unit.Point): IContainer {
        const pts = toPoints(minHeight, unit);
        if (pts < 0) throw new RangeError('EnsureSpace minHeight cannot be negative.');
        const node = new EnsureSpaceElement(pts);
        return this.element(node);
    }

    preventPageBreak(): IContainer {
        return this.keepTogether();
    }

    keepTogether(): IContainer {
        return this.element(new KeepTogetherElement());
    }

    stopPaging(): IContainer {
        return this.element(new StopPagingElement());
    }

    repeat(): IContainer {
        return this.element(new RepeatContentElement());
    }

    pageBreak(): void {
        this.element(new PageBreakElement());
    }

    externalLink(url: string): IContainer {
        return this.hyperlink(url);
    }

    hyperlink(url: string): IContainer {
        const node = new HyperlinkElement(url);
        return this.element(node);
    }

    location(name: string): IContainer {
        return this.section(name);
    }

    section(name: string): IContainer {
        const node = new SectionElement(name);
        return this.element(node);
    }

    internalLink(name: string): IContainer {
        return this.sectionLink(name);
    }

    sectionLink(sectionName: string): IContainer {
        const node = new SectionLinkElement(sectionName);
        return this.element(node);
    }

    contentFromLeftToRight(): IContainer {
        const node = new ContentDirectionSetterElement(ContentDirection.LeftToRight);
        return this.element(node);
    }

    contentFromRightToLeft(): IContainer {
        const node = new ContentDirectionSetterElement(ContentDirection.RightToLeft);
        return this.element(node);
    }

    lazy(handler: (container: IContainer) => void): void {
        this.element(new LazyElement(handler, false));
    }

    lazyWithCache(handler: (container: IContainer) => void): void {
        this.element(new LazyElement(handler, true));
    }

    dynamic<TState = unknown>(component: IDynamicComponent<TState>): void {
        this.element(new DynamicHostElement(component));
    }

    captureContentPosition(id: string): IContainer {
        return this.element(new ElementPositionLocatorElement(id));
    }

    debugArea(text?: string, color?: ColorInput): IContainer {
        const parsedColor = color !== undefined ? Color.parse(color) : Colors.Red.Medium;
        return this.element(new DebugAreaElement(text, parsedColor));
    }

    debugPointer(label: string): IContainer {
        return this.element(new DebugPointerElement(label));
    }

    // --- Semantic PDF/UA Tagging ---

    private applySemanticTag(tagType: string, alt?: string, lang?: string): IContainer {
        return this.element(new SemanticTagElement(tagType, alt, lang));
    }

    semanticIgnore(): IContainer {
        return this.element(new ArtifactTagElement());
    }

    semanticArticle(): IContainer {
        return this.applySemanticTag('Art');
    }

    semanticSection(): IContainer {
        return this.applySemanticTag('Sect');
    }

    semanticDivision(): IContainer {
        return this.applySemanticTag('Div');
    }

    semanticBlockQuotation(): IContainer {
        return this.applySemanticTag('BlockQuote');
    }

    semanticCaption(): IContainer {
        return this.applySemanticTag('Caption');
    }

    semanticIndex(): IContainer {
        return this.applySemanticTag('Index');
    }

    semanticLanguage(language: string): IContainer {
        return this.applySemanticTag('NonStruct', undefined, language);
    }

    semanticTableOfContents(): IContainer {
        return this.applySemanticTag('TOC');
    }

    semanticTableOfContentsItem(): IContainer {
        return this.applySemanticTag('TOCI');
    }

    semanticHeading1(): IContainer {
        return this.applySemanticTag('H1');
    }

    semanticHeading2(): IContainer {
        return this.applySemanticTag('H2');
    }

    semanticHeading3(): IContainer {
        return this.applySemanticTag('H3');
    }

    semanticHeading4(): IContainer {
        return this.applySemanticTag('H4');
    }

    semanticHeading5(): IContainer {
        return this.applySemanticTag('H5');
    }

    semanticHeading6(): IContainer {
        return this.applySemanticTag('H6');
    }

    semanticHeader1(): IContainer {
        return this.semanticHeading1();
    }

    semanticHeader2(): IContainer {
        return this.semanticHeading2();
    }

    semanticHeader3(): IContainer {
        return this.semanticHeading3();
    }

    semanticHeader4(): IContainer {
        return this.semanticHeading4();
    }

    semanticHeader5(): IContainer {
        return this.semanticHeading5();
    }

    semanticHeader6(): IContainer {
        return this.semanticHeading6();
    }

    semanticParagraph(): IContainer {
        return this.applySemanticTag('P');
    }

    semanticList(): IContainer {
        return this.applySemanticTag('L');
    }

    semanticListItem(): IContainer {
        return this.applySemanticTag('LI');
    }

    semanticListLabel(): IContainer {
        return this.applySemanticTag('Lbl');
    }

    semanticListItemBody(): IContainer {
        return this.applySemanticTag('LBody');
    }

    semanticTable(): IContainer {
        return this.applySemanticTag('Table');
    }

    semanticSpan(alternativeText?: string): IContainer {
        return this.applySemanticTag('Span', alternativeText);
    }

    semanticQuote(): IContainer {
        return this.applySemanticTag('Quote');
    }

    semanticCode(): IContainer {
        return this.applySemanticTag('Code');
    }

    semanticLink(alternativeText: string): IContainer {
        return this.applySemanticTag('Link', alternativeText);
    }

    semanticFigure(alternativeText: string): IContainer {
        return this.applySemanticTag('Figure', alternativeText);
    }

    semanticImage(alternativeText: string): IContainer {
        return this.semanticFigure(alternativeText);
    }

    semanticFormula(alternativeText: string): IContainer {
        return this.applySemanticTag('Formula', alternativeText);
    }

    // --- Leaf & Composite Content ---

    text(text: string | number | null | undefined): ITextBlockDescriptor;
    text(text: string | number | null | undefined, style: TextStyle): void;
    text(handler: (descriptor: ITextDescriptor) => void): void;
    text(
        textOrHandler: string | number | null | undefined | ((descriptor: ITextDescriptor) => void),
        style?: TextStyle,
    ): ITextBlockDescriptor | void {
        if (typeof textOrHandler === 'function') {
            const descriptor = new TextDescriptor();
            textOrHandler(descriptor);
            this.element(descriptor.finalize());
            return;
        }

        const descriptor = new TextDescriptor();
        const span = descriptor.span(textOrHandler);
        if (style) {
            span.style(style);
        }
        const block = descriptor.finalize();
        this.element(block);
        if (style) {
            return;
        }
        const blockItem = block.items[0] ?? {
            style: TextStyle.Default,
            isDynamicPageNumber: false,
            getText: () => '',
        };
        return new TextBlockDescriptor(block, blockItem);
    }

    private wrapMedia(mediaElement: ImageElement | SvgImageElement): MediaAspectRatioDescriptor {
        let defaultOption = AspectRatioOption.FitWidth;
        if (this instanceof ConstrainedElement) {
            if (this.hasWidthConstraint && this.hasHeightConstraint) {
                defaultOption = AspectRatioOption.FitArea;
            } else if (this.hasHeightConstraint) {
                defaultOption = AspectRatioOption.FitHeight;
            }
        }
        const wrapper = new AutoAspectRatioMedia(mediaElement, defaultOption);
        this.element(wrapper);
        return new MediaAspectRatioDescriptor(
            wrapper,
            mediaElement instanceof ImageElement ? mediaElement : undefined,
        );
    }

    image(source: Buffer | string): IImageDescriptor;
    image(source: Buffer | string, scaling: ImageScaling): void;
    image(source: (context: DynamicImageContext) => Buffer | string): IDynamicImageDescriptor;
    image(
        source: Buffer | string | ((context: DynamicImageContext) => Buffer | string),
        scaling?: ImageScaling,
    ): IImageDescriptor | IDynamicImageDescriptor | void {
        if (typeof source === 'function') {
            const dyn = new DynamicMediaElement('image', source);
            this.element(dyn);
            return new DynamicImageDescriptor(dyn);
        }
        const descriptor = this.wrapMedia(new ImageElement(source));
        if (scaling !== undefined) {
            if (scaling === ImageScaling.FitHeight) descriptor.fitHeight();
            else if (scaling === ImageScaling.FitArea) descriptor.fitArea();
            else if (scaling === ImageScaling.FitUnproportionally) descriptor.fitUnproportionally();
            else descriptor.fitWidth();
            return;
        }
        return descriptor;
    }

    svg(svgContentOrPath: string): ISvgDescriptor;
    svg(source: (context: DynamicImageContext) => string): void;
    svg(
        svgSource: string | ((context: DynamicImageContext) => string),
    ): ISvgDescriptor | void {
        if (typeof svgSource === 'function') {
            this.element(new DynamicMediaElement('svg', svgSource));
            return;
        }
        return this.wrapMedia(new SvgImageElement(svgSource));
    }

    svgPath(pathData: string, fillColor?: ColorInput): void {
        const color = fillColor !== undefined ? Color.parse(fillColor) : Colors.Black;
        this.element(new SvgPathElement(pathData, color));
    }

    lineHorizontal(thickness: number, unit: Unit = Unit.Point): ILineDescriptor {
        const pts = toPoints(thickness, unit);
        if (pts <= 0) throw new RangeError('Line thickness must be greater than zero.');
        const line = new LineElement();
        line.type = LineType.Horizontal;
        line.thickness = pts;
        this.element(line);
        return new LineDescriptor(line);
    }

    lineVertical(thickness: number, unit: Unit = Unit.Point): ILineDescriptor {
        const pts = toPoints(thickness, unit);
        if (pts <= 0) throw new RangeError('Line thickness must be greater than zero.');
        const line = new LineElement();
        line.type = LineType.Vertical;
        line.thickness = pts;
        this.element(line);
        return new LineDescriptor(line);
    }

    placeholder(text?: string): void {
        this.background(Colors.Grey.Lighten2)
            .padding(5)
            .alignMiddle()
            .alignCenter()
            .text(text ?? 'Image')
            .fontSize(12)
            .fontColor(Colors.Grey.Darken2);
    }

    stack(handler: (column: IColumnDescriptor) => void): void {
        this.column(handler);
    }

    column(handler: (column: IColumnDescriptor) => void): void {
        const descriptor = new ColumnDescriptor();
        handler(descriptor);
        this.element(descriptor.column);
    }

    row(handler: (row: IRowDescriptor) => void): void {
        const descriptor = new RowDescriptor();
        handler(descriptor);
        this.element(descriptor.row);
    }

    table(handler: (table: ITableDescriptor) => void): void {
        const descriptor = new TableDescriptor();
        handler(descriptor);
        this.element(descriptor.createElement());
    }

    decoration(handler: (decoration: IDecorationDescriptor) => void): void {
        const descriptor = new DecorationDescriptor();
        handler(descriptor);
        this.element(descriptor.decoration);
    }

    layers(handler: (layers: ILayersDescriptor) => void): void {
        const descriptor = new LayersDescriptor();
        handler(descriptor);
        this.element(descriptor.layers);
    }

    inlined(handler: (inlined: IInlinedDescriptor) => void): void {
        const descriptor = new InlinedDescriptor();
        handler(descriptor);
        this.element(descriptor.inlined);
    }

    multiColumn(handler: (multiColumn: IMultiColumnDescriptor) => void): void {
        const descriptor = new MultiColumnDescriptor();
        handler(descriptor);
        this.element(descriptor.multiColumn);
    }

    grid(handler: (grid: IGridDescriptor) => void): void {
        const descriptor = new GridDescriptor();
        handler(descriptor);
        this.element(descriptor.createElement());
    }
}

export class Container extends FluentContainer {}

export class PaddingElement extends FluentContainer {
    top = 0;
    right = 0;
    bottom = 0;
    left = 0;

    override measure(availableSpace: Size): SpacePlan {
        const internal = this.internalSpace(availableSpace);
        if (internal.isNegative()) {
            return isEmptyElement(this.child)
                ? SpacePlan.empty()
                : SpacePlan.wrap('The available space is negative.');
        }

        const measurement = super.measure(internal);
        if (
            measurement.type === SpacePlanType.Empty ||
            measurement.type === SpacePlanType.Wrap
        ) {
            return measurement;
        }

        const newSize = new Size(
            Math.max(0, measurement.width + this.left + this.right),
            Math.max(0, measurement.height + this.top + this.bottom),
        );

        return measurement.type === SpacePlanType.PartialRender
            ? SpacePlan.partialRender(newSize)
            : SpacePlan.fullRender(newSize);
    }

    override draw(availableSpace: Size): void {
        const internal = this.internalSpace(availableSpace);
        this.canvas.translate(new Position(this.left, this.top));
        super.draw(new Size(Math.max(0, internal.width), Math.max(0, internal.height)));
        this.canvas.translate(new Position(-this.left, -this.top));
    }

    private internalSpace(availableSpace: Size): Size {
        return new Size(
            availableSpace.width - this.left - this.right,
            availableSpace.height - this.top - this.bottom,
        );
    }
}

export class ConstrainedElement extends FluentContainer implements IContentDirectionAware {
    contentDirection?: ContentDirection = undefined;
    minWidthValue = 0;
    maxWidthValue = Number.POSITIVE_INFINITY;
    minHeightValue = 0;
    maxHeightValue = Number.POSITIVE_INFINITY;
    enforceSizeWhenEmpty = false;

    get hasWidthConstraint(): boolean {
        return this.minWidthValue > 0 || Number.isFinite(this.maxWidthValue);
    }

    get hasHeightConstraint(): boolean {
        return this.minHeightValue > 0 || Number.isFinite(this.maxHeightValue);
    }

    override measure(availableSpace: Size): SpacePlan {
        if (this.minWidthValue > this.maxWidthValue) {
            return SpacePlan.wrap(
                `Minimum width (${this.minWidthValue}) exceeds maximum width (${this.maxWidthValue}).`,
            );
        }
        if (this.minHeightValue > this.maxHeightValue) {
            return SpacePlan.wrap(
                `Minimum height (${this.minHeightValue}) exceeds maximum height (${this.maxHeightValue}).`,
            );
        }
        if (!this.enforceSizeWhenEmpty && isEmptyElement(this.child)) {
            return SpacePlan.empty();
        }
        if (this.minWidthValue > availableSpace.width + SIZE_EPSILON) {
            return SpacePlan.wrap(
                'The available horizontal space is less than the minimum width.',
            );
        }
        if (this.minHeightValue > availableSpace.height + SIZE_EPSILON) {
            return SpacePlan.wrap(
                'The available vertical space is less than the minimum height.',
            );
        }

        const constrainedAvailable = new Size(
            Math.min(this.maxWidthValue, availableSpace.width),
            Math.min(this.maxHeightValue, availableSpace.height),
        );

        const measurement = super.measure(constrainedAvailable);
        if (measurement.type === SpacePlanType.Wrap) {
            return measurement;
        }

        const actualSize = new Size(
            Math.max(this.minWidthValue, measurement.width),
            Math.max(this.minHeightValue, measurement.height),
        );

        if (measurement.type === SpacePlanType.Empty) {
            return this.enforceSizeWhenEmpty
                ? SpacePlan.fullRender(actualSize)
                : SpacePlan.empty();
        }

        return measurement.type === SpacePlanType.PartialRender
            ? SpacePlan.partialRender(actualSize)
            : SpacePlan.fullRender(actualSize);
    }

    override draw(availableSpace: Size): void {
        const size = new Size(
            Math.min(this.maxWidthValue, availableSpace.width),
            Math.min(this.maxHeightValue, availableSpace.height),
        );
        const dir = this.contentDirection ?? ContentDirection.LeftToRight;
        const offset =
            dir === ContentDirection.LeftToRight
                ? Position.Zero
                : new Position(availableSpace.width - size.width, 0);

        this.canvas.translate(offset);
        super.draw(size);
        this.canvas.translate(offset.reverse());
    }
}

export class AlignmentElement extends FluentContainer {
    horizontal?: HorizontalAlignment;
    vertical?: VerticalAlignment;

    override draw(availableSpace: Size): void {
        const childMeasurement = super.measure(availableSpace);
        if (
            childMeasurement.type === SpacePlanType.Empty ||
            childMeasurement.type === SpacePlanType.Wrap
        ) {
            return;
        }

        const childSize = new Size(
            this.horizontal !== undefined ? childMeasurement.width : availableSpace.width,
            this.vertical !== undefined ? childMeasurement.height : availableSpace.height,
        );

        const left = this.getLeftOffset(availableSpace, childSize);
        const top = this.getTopOffset(availableSpace, childSize);

        this.canvas.translate(new Position(left, top));
        super.draw(childSize);
        this.canvas.translate(new Position(-left, -top));
    }

    private getLeftOffset(available: Size, child: Size): number {
        const diff = available.width - child.width;
        switch (this.horizontal) {
            case HorizontalAlignment.Left:
                return 0;
            case HorizontalAlignment.Center:
                return diff / 2;
            case HorizontalAlignment.Right:
                return diff;
            default:
                return 0;
        }
    }

    private getTopOffset(available: Size, child: Size): number {
        const diff = available.height - child.height;
        switch (this.vertical) {
            case VerticalAlignment.Top:
                return 0;
            case VerticalAlignment.Middle:
                return diff / 2;
            case VerticalAlignment.Bottom:
                return diff;
            default:
                return 0;
        }
    }
}

export class ExtendElement extends FluentContainer {
    extendHorizontalFlag = false;
    extendVerticalFlag = false;
    enforceWhenEmpty = false;

    override measure(availableSpace: Size): SpacePlan {
        const childSize = super.measure(availableSpace);
        if (childSize.type === SpacePlanType.Wrap) {
            return childSize;
        }
        if (childSize.type === SpacePlanType.Empty) {
            if (this.enforceWhenEmpty) {
                return SpacePlan.fullRender(
                    this.extendHorizontalFlag ? availableSpace.width : 0,
                    this.extendVerticalFlag ? availableSpace.height : 0,
                );
            }
            return childSize;
        }

        const targetSize = new Size(
            this.extendHorizontalFlag ? availableSpace.width : childSize.width,
            this.extendVerticalFlag ? availableSpace.height : childSize.height,
        );

        return childSize.type === SpacePlanType.PartialRender
            ? SpacePlan.partialRender(targetSize)
            : SpacePlan.fullRender(targetSize);
    }
}

export class ShrinkElement extends FluentContainer {
    shrinkHorizontalFlag = false;
    shrinkVerticalFlag = false;

    override measure(availableSpace: Size): SpacePlan {
        return super.measure(availableSpace);
    }

    override draw(availableSpace: Size): void {
        const childPlan = super.measure(availableSpace);
        if (
            childPlan.type === SpacePlanType.Empty ||
            childPlan.type === SpacePlanType.Wrap
        ) {
            return;
        }
        const target = new Size(
            this.shrinkHorizontalFlag ? childPlan.width : availableSpace.width,
            this.shrinkVerticalFlag ? childPlan.height : availableSpace.height,
        );
        super.draw(target);
    }
}

export class StyledBoxElement extends FluentContainer {
    borderLeftValue = 0;
    borderTopValue = 0;
    borderRightValue = 0;
    borderBottomValue = 0;

    backgroundColorValue: Color = Colors.Transparent;
    backgroundGradientColors?: Color[];
    backgroundGradientAngle = 0;

    borderColorValue: Color = Colors.Transparent;
    borderGradientColors?: Color[];
    borderGradientAngle = 0;

    radiusTopLeft = 0;
    radiusTopRight = 0;
    radiusBottomRight = 0;
    radiusBottomLeft = 0;
    borderAlignmentValue?: number;
    shadowStyle?: BoxShadowStyle;

    private get hasBorder(): boolean {
        return (
            this.borderLeftValue > 0 ||
            this.borderTopValue > 0 ||
            this.borderRightValue > 0 ||
            this.borderBottomValue > 0
        );
    }

    private get hasUniformBorder(): boolean {
        return (
            this.borderLeftValue === this.borderRightValue &&
            this.borderTopValue === this.borderBottomValue &&
            this.borderLeftValue === this.borderTopValue
        );
    }

    private get hasRoundedCorners(): boolean {
        return (
            this.radiusTopLeft > 0 ||
            this.radiusTopRight > 0 ||
            this.radiusBottomRight > 0 ||
            this.radiusBottomLeft > 0
        );
    }

    override draw(availableSpace: Size): void {
        if (availableSpace.height <= SIZE_EPSILON && isEmptyElement(this.child)) {
            return;
        }

        const radii: [number, number, number, number] = [
            this.radiusTopLeft,
            this.radiusTopRight,
            this.radiusBottomRight,
            this.radiusBottomLeft,
        ];

        if (this.shadowStyle) {
            this.canvas.drawShadow(Position.Zero, availableSpace, this.shadowStyle, radii);
        }

        const alignment =
            this.borderAlignmentValue ?? (this.hasRoundedCorners ? 0 : 0.5);

        if (this.hasRoundedCorners) {
            this.canvas.save();
            this.canvas.clipRoundedRectangle(
                Position.Zero,
                availableSpace,
                this.radiusTopLeft,
                this.radiusTopRight,
                this.radiusBottomRight,
                this.radiusBottomLeft,
            );
        }

        if (this.backgroundGradientColors && this.backgroundGradientColors.length > 0) {
            this.canvas.drawLinearGradientRectangle(
                Position.Zero,
                availableSpace,
                this.backgroundGradientAngle,
                this.backgroundGradientColors,
                radii,
            );
        } else if (!this.backgroundColorValue.isTransparent) {
            this.canvas.drawRectangle(Position.Zero, availableSpace, this.backgroundColorValue);
        }

        super.draw(availableSpace);

        if (this.hasRoundedCorners) {
            this.canvas.restore();
        }

        const hasBorderPaint =
            (this.borderGradientColors && this.borderGradientColors.length > 0) ||
            !this.borderColorValue.isTransparent;
        if (!this.hasBorder || !hasBorderPaint) {
            return;
        }

        if (this.hasUniformBorder) {
            const t = this.borderLeftValue;
            const offset = t * (0.5 - alignment);
            const rectPos = new Position(offset, offset);
            const rectSize = new Size(
                Math.max(0, availableSpace.width - 2 * offset),
                Math.max(0, availableSpace.height - 2 * offset),
            );
            const borderRadii: [number, number, number, number] = [
                Math.max(0, this.radiusTopLeft - offset),
                Math.max(0, this.radiusTopRight - offset),
                Math.max(0, this.radiusBottomRight - offset),
                Math.max(0, this.radiusBottomLeft - offset),
            ];
            if (this.borderGradientColors && this.borderGradientColors.length > 0) {
                this.canvas.drawLinearGradientBorder(
                    rectPos,
                    rectSize,
                    this.borderGradientAngle,
                    this.borderGradientColors,
                    borderRadii,
                    t,
                );
            } else if (this.hasRoundedCorners) {
                this.canvas.drawRoundedRectangle(
                    rectPos,
                    rectSize,
                    borderRadii,
                    undefined,
                    this.borderColorValue,
                    t,
                );
            } else {
                this.canvas.drawStrokeRectangle(rectPos, rectSize, this.borderColorValue, t);
            }
            return;
        }

        const w = availableSpace.width;
        const h = availableSpace.height;
        const leftOut = this.borderLeftValue * alignment;
        const rightOut = this.borderRightValue * alignment;
        const topOut = this.borderTopValue * alignment;
        const bottomOut = this.borderBottomValue * alignment;
        const drawStrip = (pos: Position, size: Size): void => {
            if (this.borderGradientColors && this.borderGradientColors.length > 0) {
                this.canvas.drawLinearGradientRectangle(
                    pos,
                    size,
                    this.borderGradientAngle,
                    this.borderGradientColors,
                );
            } else {
                this.canvas.drawRectangle(pos, size, this.borderColorValue);
            }
        };

        if (this.borderTopValue > 0) {
            drawStrip(
                new Position(-leftOut, -topOut),
                new Size(w + leftOut + rightOut, this.borderTopValue),
            );
        }
        if (this.borderBottomValue > 0) {
            drawStrip(
                new Position(-leftOut, h - this.borderBottomValue + bottomOut),
                new Size(w + leftOut + rightOut, this.borderBottomValue),
            );
        }
        if (this.borderLeftValue > 0) {
            drawStrip(
                new Position(-leftOut, -topOut),
                new Size(this.borderLeftValue, h + topOut + bottomOut),
            );
        }
        if (this.borderRightValue > 0) {
            drawStrip(
                new Position(w - this.borderRightValue + rightOut, -topOut),
                new Size(this.borderRightValue, h + topOut + bottomOut),
            );
        }
    }
}

export class DefaultTextStyleElement extends FluentContainer implements ITextStyleAware {
    inheritedTextStyle: TextStyle = TextStyle.Default;
}

export class ContentDirectionSetterElement
    extends FluentContainer
    implements IContentDirectionAware
{
    contentDirection: ContentDirection;

    constructor(direction: ContentDirection) {
        super();
        this.contentDirection = direction;
    }
}

export class ShowOnceElement extends FluentContainer implements IStateful {
    private isRendered = false;

    override measure(availableSpace: Size): SpacePlan {
        if (this.isRendered) {
            return SpacePlan.empty();
        }
        return super.measure(availableSpace);
    }

    override draw(availableSpace: Size): void {
        if (this.isRendered) {
            return;
        }
        const measurement = super.measure(availableSpace);
        if (
            measurement.type === SpacePlanType.Empty ||
            measurement.type === SpacePlanType.FullRender
        ) {
            this.isRendered = true;
        }
        super.draw(availableSpace);
    }

    resetState(hardReset = false): void {
        if (hardReset) {
            this.isRendered = false;
        }
    }

    getState(): boolean {
        return this.isRendered;
    }

    setState(state: unknown): void {
        this.isRendered = Boolean(state);
    }
}

export class SkipOnceElement extends FluentContainer implements IStateful {
    private firstPageWasSkipped = false;

    override measure(availableSpace: Size): SpacePlan {
        if (!this.firstPageWasSkipped) {
            return SpacePlan.empty();
        }
        return super.measure(availableSpace);
    }

    override draw(availableSpace: Size): void {
        if (this.firstPageWasSkipped) {
            super.draw(availableSpace);
        }
        this.firstPageWasSkipped = true;
    }

    resetState(hardReset = false): void {
        if (hardReset) {
            this.firstPageWasSkipped = false;
        }
    }

    getState(): boolean {
        return this.firstPageWasSkipped;
    }

    setState(state: unknown): void {
        this.firstPageWasSkipped = Boolean(state);
    }
}

export class ShowEntireElement extends FluentContainer {
    override measure(availableSpace: Size): SpacePlan {
        const measurement = super.measure(availableSpace);
        if (measurement.type === SpacePlanType.Wrap) {
            return SpacePlan.wrap('Child element does not fit (even partially) on the page.');
        }
        if (measurement.type === SpacePlanType.PartialRender) {
            return SpacePlan.wrap('Child element fits only partially on the page.');
        }
        return measurement;
    }
}

export class ShowIfElement extends FluentContainer implements IPageContextAware {
    pageContext!: IPageContext;
    private readonly predicate: (context: ShowIfContext) => boolean;

    constructor(predicate: (context: ShowIfContext) => boolean) {
        super();
        this.predicate = predicate;
    }

    private isVisible(): boolean {
        return this.predicate({
            pageNumber: this.pageContext.currentPage,
            totalPages: this.pageContext.isInitialRenderingPhase
                ? null
                : this.pageContext.documentLength,
        });
    }

    override measure(availableSpace: Size): SpacePlan {
        if (!this.isVisible()) {
            return SpacePlan.empty();
        }
        return super.measure(availableSpace);
    }

    override draw(availableSpace: Size): void {
        if (this.isVisible()) {
            super.draw(availableSpace);
        }
    }
}

export class EnsureSpaceElement extends FluentContainer implements IStateful {
    readonly requiredMinHeight: number;
    private isFirstPageRendered = false;

    constructor(minHeight: number) {
        super();
        this.requiredMinHeight = minHeight;
    }

    override measure(availableSpace: Size): SpacePlan {
        const measurement = super.measure(availableSpace);
        if (this.isFirstPageRendered) {
            return measurement;
        }
        if (
            measurement.type === SpacePlanType.Empty ||
            measurement.type === SpacePlanType.FullRender
        ) {
            return measurement;
        }
        if (
            measurement.type === SpacePlanType.PartialRender &&
            this.requiredMinHeight <= measurement.height + SIZE_EPSILON
        ) {
            return measurement;
        }
        return SpacePlan.partialRender(Size.Zero);
    }

    override draw(availableSpace: Size): void {
        if (this.isFirstPageRendered) {
            super.draw(availableSpace);
            return;
        }

        const measurement = super.measure(availableSpace);
        if (
            measurement.type === SpacePlanType.Empty ||
            measurement.type === SpacePlanType.FullRender ||
            (measurement.type === SpacePlanType.PartialRender &&
                this.requiredMinHeight <= measurement.height + SIZE_EPSILON)
        ) {
            super.draw(availableSpace);
        }
        this.isFirstPageRendered = true;
    }

    resetState(hardReset = false): void {
        if (hardReset) {
            this.isFirstPageRendered = false;
        }
    }

    getState(): boolean {
        return this.isFirstPageRendered;
    }

    setState(state: unknown): void {
        this.isFirstPageRendered = Boolean(state);
    }
}

export class PageBreakElement extends Element implements IStateful {
    private isRendered = false;

    override measure(availableSpace: Size): SpacePlan {
        if (availableSpace.isNegative()) {
            return SpacePlan.wrap('The available space is negative.');
        }
        if (this.isRendered) {
            return SpacePlan.empty();
        }
        return SpacePlan.partialRender(Size.Zero);
    }

    override draw(_availableSpace: Size): void {
        this.isRendered = true;
    }

    resetState(): void {
        this.isRendered = false;
    }

    getState(): boolean {
        return this.isRendered;
    }

    setState(state: unknown): void {
        this.isRendered = Boolean(state);
    }
}

export class HyperlinkElement extends FluentContainer implements IContentDirectionAware {
    contentDirection?: ContentDirection = undefined;
    readonly url: string;

    constructor(url: string) {
        super();
        this.url = url;
    }

    override draw(availableSpace: Size): void {
        const measurement = super.measure(availableSpace);
        if (
            measurement.type === SpacePlanType.Empty ||
            measurement.type === SpacePlanType.Wrap
        ) {
            return;
        }
        const dir = this.contentDirection ?? ContentDirection.LeftToRight;
        const offset =
            dir === ContentDirection.LeftToRight
                ? Position.Zero
                : new Position(availableSpace.width - measurement.width, 0);

        this.canvas.translate(offset);
        this.canvas.drawHyperlink(Position.Zero, availableSpace, this.url);
        this.canvas.translate(offset.reverse());

        super.draw(availableSpace);
    }
}

export class SectionElement extends FluentContainer implements IPageContextAware {
    pageContext!: IPageContext;
    readonly sectionName: string;

    constructor(sectionName: string) {
        super();
        this.sectionName = sectionName;
    }

    override draw(availableSpace: Size): void {
        const measurement = super.measure(availableSpace);
        if (measurement.type !== SpacePlanType.Empty) {
            this.pageContext.setSectionPage(this.sectionName);
            this.canvas.registerSectionDestination(this.sectionName);
        }
        super.draw(availableSpace);
    }
}

export class SectionLinkElement extends FluentContainer implements IContentDirectionAware {
    contentDirection?: ContentDirection = undefined;
    readonly sectionName: string;

    constructor(sectionName: string) {
        super();
        this.sectionName = sectionName;
    }

    override draw(availableSpace: Size): void {
        const measurement = super.measure(availableSpace);
        if (
            measurement.type === SpacePlanType.Empty ||
            measurement.type === SpacePlanType.Wrap
        ) {
            return;
        }
        const dir = this.contentDirection ?? ContentDirection.LeftToRight;
        const offset =
            dir === ContentDirection.LeftToRight
                ? Position.Zero
                : new Position(availableSpace.width - measurement.width, 0);

        this.canvas.translate(offset);
        this.canvas.drawSectionLink(Position.Zero, availableSpace, this.sectionName);
        this.canvas.translate(offset.reverse());

        super.draw(availableSpace);
    }
}

export class RepeatContentElement extends FluentContainer implements IStateful {
    private isFullyRendered = false;

    override draw(availableSpace: Size): void {
        const measurement = this.child.measure(availableSpace);
        super.draw(availableSpace);

        if (measurement.type === SpacePlanType.FullRender) {
            visitChildren(this.child, (el) => {
                if (typeof (el as unknown as IStateful).resetState === 'function') {
                    (el as unknown as IStateful).resetState(false);
                }
            });
            this.isFullyRendered = true;
        }
    }

    resetState(hardReset = false): void {
        if (hardReset) {
            this.isFullyRendered = false;
            resetAllStates(this.child, true);
        }
    }

    getState(): boolean {
        return this.isFullyRendered;
    }

    setState(state: unknown): void {
        this.isFullyRendered = Boolean(state);
    }
}

export class RowItemElement extends FluentContainer implements IRowItemElement {
    isRendered = false;
    computedWidth = 0;
    rowItemType: RowItemType;
    rowItemSize: number;

    constructor(type: RowItemType, size: number) {
        super();
        this.rowItemType = type;
        this.rowItemSize = size;
    }
}

export class LayerElement extends FluentContainer implements ILayerElement {
    isPrimary: boolean;
    zIndexDepth = 0;

    constructor(isPrimary: boolean) {
        super();
        this.isPrimary = isPrimary;
    }
}

export class TableCellElement extends FluentContainer implements ITableCellElement {
    rowIndex = 0;
    rowSpanCount = 1;
    columnIndex = 0;
    columnSpanCount = 1;
    zIndexValue = 0;
    isFullyRendered = false;
    isSemanticHeader = false;

    asSemanticHorizontalHeader(): ITableCellContainer {
        this.isSemanticHeader = true;
        return this;
    }

    semanticHorizontalHeader(): ITableCellContainer {
        return this.asSemanticHorizontalHeader();
    }

    override column(value: number): ITableCellContainer;
    override column(handler: (column: IColumnDescriptor) => void): void;
    override column(
        valueOrHandler: number | ((column: IColumnDescriptor) => void),
    ): ITableCellContainer | void {
        if (typeof valueOrHandler === 'function') {
            super.column(valueOrHandler);
            return;
        }
        if (valueOrHandler < 1) throw new RangeError('Table column index must be >= 1.');
        this.columnIndex = Math.floor(valueOrHandler);
        return this;
    }

    columnSpan(value: number): ITableCellContainer {
        if (value < 1) throw new RangeError('Table columnSpan must be >= 1.');
        this.columnSpanCount = Math.floor(value);
        return this;
    }

    override row(value: number): ITableCellContainer;
    override row(handler: (row: IRowDescriptor) => void): void;
    override row(
        valueOrHandler: number | ((row: IRowDescriptor) => void),
    ): ITableCellContainer | void {
        if (typeof valueOrHandler === 'function') {
            super.row(valueOrHandler);
            return;
        }
        if (valueOrHandler < 1) throw new RangeError('Table row index must be >= 1.');
        this.rowIndex = Math.floor(valueOrHandler);
        return this;
    }

    rowSpan(value: number): ITableCellContainer {
        if (value < 1) throw new RangeError('Table rowSpan must be >= 1.');
        this.rowSpanCount = Math.floor(value);
        return this;
    }
}

export class UnconstrainedElement extends FluentContainer {
    override measure(_availableSpace: Size): SpacePlan {
        const measurement = super.measure(Size.Max);
        if (measurement.type === SpacePlanType.Empty || measurement.type === SpacePlanType.Wrap) {
            return measurement;
        }
        return SpacePlan.fullRender(Size.Zero);
    }

    override draw(_availableSpace: Size): void {
        super.draw(Size.Max);
    }
}

export class ScaleElement extends FluentContainer {
    scaleX = 1;
    scaleY = 1;

    override measure(availableSpace: Size): SpacePlan {
        const sx = Math.abs(this.scaleX);
        const sy = Math.abs(this.scaleY);
        if (sx < SIZE_EPSILON || sy < SIZE_EPSILON) {
            return SpacePlan.empty();
        }

        const childSpace = new Size(availableSpace.width / sx, availableSpace.height / sy);
        const measurement = super.measure(childSpace);
        if (measurement.type === SpacePlanType.Empty || measurement.type === SpacePlanType.Wrap) {
            return measurement;
        }

        const scaled = new Size(measurement.width * sx, measurement.height * sy);
        return measurement.type === SpacePlanType.PartialRender
            ? SpacePlan.partialRender(scaled)
            : SpacePlan.fullRender(scaled);
    }

    override draw(availableSpace: Size): void {
        const sx = Math.abs(this.scaleX);
        const sy = Math.abs(this.scaleY);
        if (sx < SIZE_EPSILON || sy < SIZE_EPSILON) {
            return;
        }

        this.canvas.save();
        if (this.scaleX < 0 || this.scaleY < 0) {
            this.canvas.translate(
                new Position(
                    this.scaleX < 0 ? availableSpace.width : 0,
                    this.scaleY < 0 ? availableSpace.height : 0,
                ),
            );
        }
        this.canvas.scale(this.scaleX, this.scaleY);
        super.draw(new Size(availableSpace.width / sx, availableSpace.height / sy));
        this.canvas.restore();
    }
}

export class ScaleToFitElement extends FluentContainer {
    private findFittingScale(availableSpace: Size): { factor: number; measurement: SpacePlan } | null {
        const full = super.measure(availableSpace);
        if (full.type === SpacePlanType.Empty || full.type === SpacePlanType.FullRender) {
            return { factor: 1, measurement: full };
        }

        let min = SIZE_EPSILON;
        let max = 1;
        let bestFactor = 0;
        let bestMeasurement: SpacePlan | null = null;

        for (let iter = 0; iter < 8; iter++) {
            const mid = (min + max) / 2;
            const probe = super.measure(
                new Size(availableSpace.width / mid, availableSpace.height / mid),
            );
            if (probe.type === SpacePlanType.Empty || probe.type === SpacePlanType.FullRender) {
                bestFactor = mid;
                bestMeasurement = probe;
                min = mid;
            } else {
                max = mid;
            }
        }

        return bestMeasurement ? { factor: bestFactor, measurement: bestMeasurement } : null;
    }

    override measure(availableSpace: Size): SpacePlan {
        if (availableSpace.isCloseToZero()) {
            return SpacePlan.wrap('Available space is zero in scaleToFit().');
        }
        const fit = this.findFittingScale(availableSpace);
        if (!fit) {
            return SpacePlan.wrap('Content cannot fit inside available space even when scaled down.');
        }
        if (fit.measurement.type === SpacePlanType.Empty) {
            return SpacePlan.empty();
        }
        return SpacePlan.fullRender(
            new Size(fit.measurement.width * fit.factor, fit.measurement.height * fit.factor),
        );
    }

    override draw(availableSpace: Size): void {
        if (availableSpace.isCloseToZero()) {
            return;
        }
        const fit = this.findFittingScale(availableSpace);
        if (!fit || fit.measurement.type === SpacePlanType.Empty) {
            return;
        }
        this.canvas.save();
        this.canvas.scale(fit.factor, fit.factor);
        super.draw(new Size(availableSpace.width / fit.factor, availableSpace.height / fit.factor));
        this.canvas.restore();
    }
}

export class RotateElement extends FluentContainer {
    angleValue = 0;

    override draw(availableSpace: Size): void {
        this.canvas.save();
        const center = new Position(availableSpace.width / 2, availableSpace.height / 2);
        this.canvas.translate(center);
        this.canvas.rotate(this.angleValue);
        this.canvas.translate(center.reverse());
        super.draw(availableSpace);
        this.canvas.restore();
    }
}

export class RotateLayoutElement extends FluentContainer {
    turnCount = 0;

    private get normalizedTurns(): number {
        return ((this.turnCount % 4) + 4) % 4;
    }

    private get isOddTurn(): boolean {
        return this.normalizedTurns % 2 === 1;
    }

    override measure(availableSpace: Size): SpacePlan {
        const childSpace = this.isOddTurn
            ? new Size(availableSpace.height, availableSpace.width)
            : availableSpace;
        const m = super.measure(childSpace);
        if (m.type === SpacePlanType.Empty || m.type === SpacePlanType.Wrap) {
            return m;
        }
        const rotatedSize = this.isOddTurn ? new Size(m.height, m.width) : m.toSize();
        return m.type === SpacePlanType.PartialRender
            ? SpacePlan.partialRender(rotatedSize)
            : SpacePlan.fullRender(rotatedSize);
    }

    override draw(availableSpace: Size): void {
        const turns = this.normalizedTurns;
        const childSpace = this.isOddTurn
            ? new Size(availableSpace.height, availableSpace.width)
            : availableSpace;

        this.canvas.save();
        if (turns === 1) {
            this.canvas.translate(new Position(availableSpace.width, 0));
            this.canvas.rotate(90);
        } else if (turns === 2) {
            this.canvas.translate(new Position(availableSpace.width, availableSpace.height));
            this.canvas.rotate(180);
        } else if (turns === 3) {
            this.canvas.translate(new Position(0, availableSpace.height));
            this.canvas.rotate(-90);
        }
        super.draw(childSpace);
        this.canvas.restore();
    }
}

export class OffsetElement extends FluentContainer implements IContentDirectionAware {
    contentDirection?: ContentDirection = undefined;
    offsetXValue = 0;
    offsetYValue = 0;

    override draw(availableSpace: Size): void {
        const dir = this.contentDirection ?? ContentDirection.LeftToRight;
        const effectiveX =
            dir === ContentDirection.LeftToRight ? this.offsetXValue : -this.offsetXValue;
        const offset = new Position(effectiveX, this.offsetYValue);
        this.canvas.translate(offset);
        super.draw(availableSpace);
        this.canvas.translate(offset.reverse());
    }
}

export class ZIndexElement extends FluentContainer {
    zIndexDepth = 0;
}

export class StopPagingElement extends FluentContainer implements IStateful {
    private isRendered = false;

    override measure(availableSpace: Size): SpacePlan {
        if (this.isRendered) {
            return SpacePlan.empty();
        }
        const measurement = super.measure(availableSpace);
        if (measurement.type === SpacePlanType.Empty) {
            return SpacePlan.empty();
        }
        if (measurement.type === SpacePlanType.Wrap) {
            return SpacePlan.fullRender(Size.Zero);
        }
        return SpacePlan.fullRender(measurement.toSize());
    }

    override draw(availableSpace: Size): void {
        if (this.isRendered) {
            return;
        }
        const measurement = super.measure(availableSpace);
        if (
            measurement.type === SpacePlanType.FullRender ||
            measurement.type === SpacePlanType.PartialRender
        ) {
            super.draw(availableSpace);
        }
        this.isRendered = true;
    }

    resetState(): void {
        this.isRendered = false;
    }

    getState(): boolean {
        return this.isRendered;
    }

    setState(state: unknown): void {
        this.isRendered = Boolean(state);
    }
}

export class KeepTogetherElement extends FluentContainer implements IStateful {
    private hasAttemptedOnPreviousPage = false;

    override measure(availableSpace: Size): SpacePlan {
        const measurement = super.measure(availableSpace);
        if (this.hasAttemptedOnPreviousPage) {
            return measurement;
        }
        if (
            measurement.type === SpacePlanType.Empty ||
            measurement.type === SpacePlanType.FullRender
        ) {
            return measurement;
        }
        return SpacePlan.partialRender(Size.Zero);
    }

    override draw(availableSpace: Size): void {
        if (this.hasAttemptedOnPreviousPage) {
            super.draw(availableSpace);
            return;
        }
        const measurement = super.measure(availableSpace);
        if (
            measurement.type === SpacePlanType.Empty ||
            measurement.type === SpacePlanType.FullRender
        ) {
            super.draw(availableSpace);
        } else {
            this.hasAttemptedOnPreviousPage = true;
        }
    }

    resetState(hardReset = false): void {
        if (hardReset) {
            this.hasAttemptedOnPreviousPage = false;
        }
    }

    getState(): boolean {
        return this.hasAttemptedOnPreviousPage;
    }

    setState(state: unknown): void {
        this.hasAttemptedOnPreviousPage = Boolean(state);
    }
}

export class LazyElement
    extends FluentContainer
    implements IStateful, IPageContextAware, IContentDirectionAware, ITextStyleAware
{
    pageContext!: IPageContext;
    contentDirection?: ContentDirection = undefined;
    inheritedTextStyle: TextStyle = TextStyle.Default;
    private materialized = false;
    private isRendered = false;

    constructor(
        private readonly handler: (container: IContainer) => void,
        private readonly isCacheable = false,
    ) {
        super();
    }

    private ensureMaterialized(): void {
        if (this.materialized || this.isRendered) {
            return;
        }
        const built = new Container();
        this.handler(built);
        this.child = built;
        this.materialized = true;

        injectDependencies(built, this.pageContext, this.canvas);
        applyInheritedTextStyle(built, this.inheritedTextStyle);
        applyContentDirection(built, this.contentDirection ?? ContentDirection.LeftToRight);
        resetAllStates(built, true);
    }

    override measure(availableSpace: Size): SpacePlan {
        if (this.isRendered) {
            return SpacePlan.empty();
        }
        this.ensureMaterialized();
        return super.measure(availableSpace);
    }

    override draw(availableSpace: Size): void {
        if (this.isRendered) {
            return;
        }
        this.ensureMaterialized();
        const m = super.measure(availableSpace);
        super.draw(availableSpace);
        if (m.type === SpacePlanType.FullRender || m.type === SpacePlanType.Empty) {
            this.isRendered = true;
            if (!this.isCacheable) {
                this.child = Empty.instance;
                this.materialized = false;
            }
        }
    }

    resetState(hardReset = false): void {
        if (hardReset) {
            this.isRendered = false;
            if (this.isCacheable && this.materialized) {
                resetAllStates(this.child, true);
            } else {
                this.child = Empty.instance;
                this.materialized = false;
            }
        }
    }

    getState(): { isRendered: boolean; materialized: boolean; child: Element } {
        return {
            isRendered: this.isRendered,
            materialized: this.materialized,
            child: this.child,
        };
    }

    setState(snapshot: unknown): void {
        const s = snapshot as { isRendered: boolean; materialized: boolean; child: Element };
        this.isRendered = s.isRendered;
        this.materialized = s.materialized;
        this.child = s.child;
    }
}

function cloneState<T>(value: T): T {
    if (value === null || typeof value !== 'object') {
        return value;
    }
    try {
        return structuredClone(value);
    } catch {
        return Array.isArray(value) ? ([...value] as unknown as T) : ({ ...value } as T);
    }
}

export class DynamicHostElement<TState = unknown>
    extends Element
    implements IStateful, IPageContextAware, IContentDirectionAware, ITextStyleAware
{
    pageContext!: IPageContext;
    contentDirection?: ContentDirection = undefined;
    inheritedTextStyle: TextStyle = TextStyle.Default;

    private readonly initialState: TState;
    private hasMoreContent = true;

    constructor(private readonly component: IDynamicComponent<TState>) {
        super();
        this.initialState = cloneState(component.state);
    }

    private buildContext(availableSize: Size): DynamicContext {
        return {
            pageNumber: this.pageContext.currentPage,
            totalPages: this.pageContext.isInitialRenderingPhase
                ? Math.max(1, this.pageContext.currentPage)
                : this.pageContext.documentLength,
            availableSize,
            contentDirection: this.contentDirection ?? ContentDirection.LeftToRight,
            textStyle: this.inheritedTextStyle,
            createElement: (handler: (container: IContainer) => void): Element => {
                const container = new Container();
                handler(container);
                return container;
            },
            getContentPosition: (id: string, pageNumber?: number) =>
                this.pageContext.getContentPosition(id, pageNumber),
            getContentPositions: (id?: string) => this.pageContext.getContentPositions(id),
        };
    }

    private prepareChild(child: Element): void {
        injectDependencies(child, this.pageContext, this.canvas);
        applyInheritedTextStyle(child, this.inheritedTextStyle);
        applyContentDirection(child, this.contentDirection ?? ContentDirection.LeftToRight);
        resetAllStates(child, true);
    }

    override measure(availableSpace: Size): SpacePlan {
        if (!this.hasMoreContent) {
            return SpacePlan.empty();
        }
        const stateSnapshot = cloneState(this.component.state);
        try {
            const result = this.component.compose(this.buildContext(availableSpace));
            this.prepareChild(result.content);
            const m = result.content.measure(availableSpace);
            if (m.type === SpacePlanType.Wrap || m.type === SpacePlanType.Empty) {
                return m;
            }
            const measuredSize = m.toSize();
            return result.hasMoreContent
                ? SpacePlan.partialRender(measuredSize)
                : SpacePlan.fullRender(measuredSize);
        } finally {
            this.component.state = stateSnapshot;
        }
    }

    override draw(availableSpace: Size): void {
        if (!this.hasMoreContent) {
            return;
        }
        const result = this.component.compose(this.buildContext(availableSpace));
        this.prepareChild(result.content);
        result.content.draw(availableSpace);
        this.hasMoreContent = result.hasMoreContent;
    }

    resetState(hardReset = false): void {
        if (hardReset) {
            this.hasMoreContent = true;
            this.component.state = cloneState(this.initialState);
        }
    }

    getState(): { hasMoreContent: boolean; state: TState } {
        return {
            hasMoreContent: this.hasMoreContent,
            state: cloneState(this.component.state),
        };
    }

    setState(snapshot: unknown): void {
        const s = snapshot as { hasMoreContent: boolean; state: TState };
        this.hasMoreContent = s.hasMoreContent;
        this.component.state = cloneState(s.state);
    }
}

export class DebugAreaElement extends FluentContainer {
    private static readonly labelStyle = TextStyle.Default.fontSize(8)
        .fontColor(Colors.White)
        .resolve();

    constructor(
        private readonly label: string | undefined,
        private readonly color: Color,
    ) {
        super();
    }

    override draw(availableSpace: Size): void {
        super.draw(availableSpace);
        if (availableSpace.isCloseToZero()) {
            return;
        }
        const tint = Color.fromARGB(28, this.color.red, this.color.green, this.color.blue);
        this.canvas.drawRectangle(Position.Zero, availableSpace, tint);
        this.canvas.drawStrokeRectangle(Position.Zero, availableSpace, this.color, 1);

        if (this.label && availableSpace.width >= 12 && availableSpace.height >= 12) {
            const style = DebugAreaElement.labelStyle;
            const textWidth = this.canvas.measureTextWidth(this.label, style);
            const metrics = this.canvas.measureFontMetrics(style);
            const badgeWidth = Math.min(availableSpace.width, textWidth + 6);
            const badgeHeight = Math.min(availableSpace.height, Math.max(12, metrics.lineHeight + 2));
            this.canvas.drawRectangle(Position.Zero, new Size(badgeWidth, badgeHeight), this.color);
            this.canvas.drawTextFragment(
                this.label,
                3,
                1 + metrics.ascender,
                style,
                textWidth,
                metrics.lineHeight,
            );
        }
    }
}

export class DebugPointerElement extends FluentContainer {
    constructor(readonly pointerLabel: string) {
        super();
    }
}

export class ElementPositionLocatorElement extends FluentContainer implements IPageContextAware {
    pageContext!: IPageContext;

    constructor(readonly locatorId: string) {
        super();
    }

    override draw(availableSpace: Size): void {
        super.draw(availableSpace);
        const m = this.canvas.getCurrentMatrix();
        this.pageContext.captureContentPosition({
            id: this.locatorId,
            pageNumber: this.pageContext.currentPage,
            x: m.x,
            y: m.y,
            width: availableSpace.width * m.scaleX,
            height: availableSpace.height * m.scaleY,
        });
    }
}

function extractTextFromElement(root: Element | null | undefined, out: string[]): void {
    if (!root) {
        return;
    }
    if (root instanceof TextBlock) {
        const text = root.items
            .map((item) => ('text' in item && typeof (item as { text?: string }).text === 'string'
                ? (item as { text: string }).text
                : ''))
            .join('')
            .trim();
        if (text) {
            out.push(text);
        }
    }
    for (const child of root.getChildren()) {
        extractTextFromElement(child, out);
    }
}

export class SemanticTagElement extends FluentContainer {
    constructor(
        readonly tagType: string,
        readonly alt?: string,
        readonly lang?: string,
    ) {
        super();
    }

    override draw(availableSpace: Size): void {
        if (isEmptyElement(this.child)) {
            return;
        }
        let title: string | undefined;
        if (!this.alt && /^H[1-6]?$/.test(this.tagType)) {
            const parts: string[] = [];
            extractTextFromElement(this.child, parts);
            if (parts.length > 0) {
                title = parts.join(' ');
            }
        }
        this.canvas.beginSemanticScope(this.tagType, {
            alt: this.alt,
            lang: this.lang,
            title,
        });
        try {
            super.draw(availableSpace);
        } finally {
            this.canvas.endSemanticScope();
        }
    }
}

export class ArtifactTagElement extends FluentContainer {
    override draw(availableSpace: Size): void {
        this.canvas.beginArtifactScope();
        try {
            super.draw(availableSpace);
        } finally {
            this.canvas.endArtifactScope();
        }
    }
}

registerElementFactories({
    createContainer: () => new Container(),
    createRepeatContainer: () => {
        const root = new RepeatContentElement();
        const inner = new Container();
        root.element(inner);
        return { root, inner };
    },
    createRowItem: (type, size) => new RowItemElement(type, size),
    createLayer: (isPrimary) => new LayerElement(isPrimary),
    createTableCell: () => new TableCellElement(),
});
