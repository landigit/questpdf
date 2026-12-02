import { Color, type ColorInput } from '../core/color.js';
import { Colors } from '../core/colors.js';
import { DocumentComposeError } from '../core/errors.js';
import {
    AspectRatioOption,
    ContentDirection,
    HorizontalAlignment,
    VerticalAlignment,
} from '../core/metadata.js';
import type { IPageContext } from '../core/pageContext.js';
import { Position, SIZE_EPSILON, Size } from '../core/size.js';
import { SpacePlan, SpacePlanType } from '../core/spacePlan.js';
import { TextStyle } from '../core/textStyle.js';
import { Unit, toPoints } from '../core/unit.js';
import {
    BaseContainer,
    Element,
    Empty,
    type IColumnDescriptor,
    type IComponent,
    type IContainer,
    type IContentDirectionAware,
    type IDecorationDescriptor,
    type IImageDescriptor,
    type ILayerElement,
    type ILayersDescriptor,
    type ILineDescriptor,
    type IPageContextAware,
    type IRowDescriptor,
    type IRowItemElement,
    type IStateful,
    type ITableCellContainer,
    type ITableCellElement,
    type ITableDescriptor,
    type ITextBlockDescriptor,
    type ITextDescriptor,
    type ITextStyleAware,
    RowItemType,
    type ShowIfContext,
    isEmptyElement,
    registerElementFactories,
    resetAllStates,
    visitChildren,
} from './element.js';
import {
    AspectRatioElement,
    AutoAspectRatioImage,
    ImageDescriptor,
    ImageElement,
} from './image.js';
import {
    ColumnDescriptor,
    DecorationDescriptor,
    LayersDescriptor,
    RowDescriptor,
} from './layout.js';
import { LineDescriptor, LineElement, LineType } from './line.js';
import { TableDescriptor } from './table.js';
import { TextBlockDescriptor, TextDescriptor } from './text.js';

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

    shrink(): IContainer {
        return this.element(new ShrinkElement());
    }

    aspectRatio(ratio: number): IContainer {
        if (ratio <= 0) {
            throw new RangeError('Aspect ratio must be greater than zero.');
        }
        const el = new AspectRatioElement();
        el.ratio = ratio;
        el.option = AspectRatioOption.FitArea;
        const container = new Container();
        el.child = container;
        this.element(el);
        return container;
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

    skipOnce(): IContainer {
        return this.element(new SkipOnceElement());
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

    repeat(): IContainer {
        return this.element(new RepeatContentElement());
    }

    pageBreak(): void {
        this.element(new PageBreakElement());
    }

    hyperlink(url: string): IContainer {
        const node = new HyperlinkElement(url);
        return this.element(node);
    }

    section(name: string): IContainer {
        const node = new SectionElement(name);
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

    // --- Leaf & Composite Content ---

    text(text: string | number | null | undefined): ITextBlockDescriptor;
    text(handler: (descriptor: ITextDescriptor) => void): void;
    text(
        textOrHandler: string | number | null | undefined | ((descriptor: ITextDescriptor) => void),
    ): ITextBlockDescriptor | void {
        if (typeof textOrHandler === 'function') {
            const descriptor = new TextDescriptor();
            textOrHandler(descriptor);
            this.element(descriptor.finalize());
            return;
        }

        const descriptor = new TextDescriptor();
        descriptor.span(textOrHandler);
        const block = descriptor.finalize();
        this.element(block);
        const blockItem = block.items[0] ?? {
            style: TextStyle.Default,
            isDynamicPageNumber: false,
            getText: () => '',
        };
        return new TextBlockDescriptor(block, blockItem);
    }

    image(source: Buffer | string): IImageDescriptor {
        const imageElement = new ImageElement(source);
        let defaultOption = AspectRatioOption.FitWidth;
        if (this instanceof ConstrainedElement) {
            if (this.hasWidthConstraint && this.hasHeightConstraint) {
                defaultOption = AspectRatioOption.FitArea;
            } else if (this.hasHeightConstraint) {
                defaultOption = AspectRatioOption.FitHeight;
            }
        }
        const wrapper = new AutoAspectRatioImage(imageElement, defaultOption);
        this.element(wrapper);
        return new ImageDescriptor(wrapper);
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
        super.draw(childPlan.toSize());
    }
}

export class StyledBoxElement extends FluentContainer {
    borderLeftValue = 0;
    borderTopValue = 0;
    borderRightValue = 0;
    borderBottomValue = 0;

    backgroundColorValue: Color = Colors.Transparent;
    borderColorValue: Color = Colors.Transparent;

    radiusTopLeft = 0;
    radiusTopRight = 0;
    radiusBottomRight = 0;
    radiusBottomLeft = 0;
    borderAlignmentValue?: number;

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

        if (!this.backgroundColorValue.isTransparent) {
            this.canvas.drawRectangle(Position.Zero, availableSpace, this.backgroundColorValue);
        }

        super.draw(availableSpace);

        if (this.hasRoundedCorners) {
            this.canvas.restore();
        }

        if (!this.hasBorder || this.borderColorValue.isTransparent) {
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
            if (this.hasRoundedCorners) {
                this.canvas.drawRoundedRectangle(
                    rectPos,
                    rectSize,
                    [
                        Math.max(0, this.radiusTopLeft - offset),
                        Math.max(0, this.radiusTopRight - offset),
                        Math.max(0, this.radiusBottomRight - offset),
                        Math.max(0, this.radiusBottomLeft - offset),
                    ],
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

        if (this.borderTopValue > 0) {
            this.canvas.drawRectangle(
                new Position(-leftOut, -topOut),
                new Size(w + leftOut + rightOut, this.borderTopValue),
                this.borderColorValue,
            );
        }
        if (this.borderBottomValue > 0) {
            this.canvas.drawRectangle(
                new Position(-leftOut, h - this.borderBottomValue + bottomOut),
                new Size(w + leftOut + rightOut, this.borderBottomValue),
                this.borderColorValue,
            );
        }
        if (this.borderLeftValue > 0) {
            this.canvas.drawRectangle(
                new Position(-leftOut, -topOut),
                new Size(this.borderLeftValue, h + topOut + bottomOut),
                this.borderColorValue,
            );
        }
        if (this.borderRightValue > 0) {
            this.canvas.drawRectangle(
                new Position(w - this.borderRightValue + rightOut, -topOut),
                new Size(this.borderRightValue, h + topOut + bottomOut),
                this.borderColorValue,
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
        }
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
    zIndex = 0;
    isFullyRendered = false;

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
