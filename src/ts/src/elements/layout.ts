import { DocumentComposeError } from '../core/errors.js';
import { ContentDirection } from '../core/metadata.js';
import { Position, SIZE_EPSILON, Size, isGreaterThan, isLessThan } from '../core/size.js';
import { SpacePlan, SpacePlanType } from '../core/spacePlan.js';
import { Unit, toPoints } from '../core/unit.js';
import {
    Element,
    type IColumnDescriptor,
    type IContainer,
    type IContentDirectionAware,
    type IDecorationDescriptor,
    type ILayerElement,
    type ILayersDescriptor,
    type IRowDescriptor,
    type IRowItemElement,
    type IStateful,
    RowItemType,
    getElementFactories,
} from './element.js';

interface ColumnCommand {
    element: Element;
    measurement: SpacePlan;
    offset: Position;
}

export class ColumnElement extends Element implements IStateful {
    readonly items: Element[] = [];
    spacing = 0;
    private currentRenderingIndex = 0;

    override getChildren(): readonly Element[] {
        return this.items;
    }

    override measure(availableSpace: Size): SpacePlan {
        if (this.items.length === 0 || this.currentRenderingIndex >= this.items.length) {
            return SpacePlan.empty();
        }
        if (availableSpace.isNegative()) {
            return SpacePlan.wrap('The available space is negative.');
        }

        const commands = this.planLayout(availableSpace);
        if (commands.length === 0) {
            return SpacePlan.wrap(
                'The available space is not sufficient for even partially rendering a single item.',
            );
        }

        let maxWidth = 0;
        for (const cmd of commands) {
            maxWidth = Math.max(maxWidth, cmd.measurement.width);
        }
        const last = commands[commands.length - 1];
        const totalHeight = last.offset.y + last.measurement.height;
        const size = new Size(maxWidth, totalHeight);

        if (maxWidth > availableSpace.width + SIZE_EPSILON) {
            return SpacePlan.wrap('The content requires more horizontal space than available.');
        }
        if (totalHeight > availableSpace.height + SIZE_EPSILON) {
            return SpacePlan.wrap('The content requires more vertical space than available.');
        }

        const renderedCount = commands.filter(
            (c) =>
                c.measurement.type === SpacePlanType.Empty ||
                c.measurement.type === SpacePlanType.FullRender,
        ).length;
        const willBeFullyRendered =
            this.currentRenderingIndex + renderedCount >= this.items.length;

        return willBeFullyRendered
            ? SpacePlan.fullRender(size)
            : SpacePlan.partialRender(size);
    }

    override draw(availableSpace: Size): void {
        const commands = this.planLayout(availableSpace);
        let fullyRenderedCount = 0;

        for (const cmd of commands) {
            const targetSize = new Size(availableSpace.width, cmd.measurement.height);
            this.canvas.translate(cmd.offset);
            cmd.element.draw(targetSize);
            this.canvas.translate(cmd.offset.reverse());

            if (
                cmd.measurement.type === SpacePlanType.Empty ||
                cmd.measurement.type === SpacePlanType.FullRender
            ) {
                fullyRenderedCount++;
            }
        }

        this.currentRenderingIndex += fullyRenderedCount;
    }

    private planLayout(availableSpace: Size): ColumnCommand[] {
        const commands: ColumnCommand[] = [];
        let topOffset = 0;
        let anyItemHasHeight = false;

        for (let i = this.currentRenderingIndex; i < this.items.length; i++) {
            const item = this.items[i];
            const spacing = anyItemHasHeight ? this.spacing : 0;
            const availableHeight = Math.max(0, availableSpace.height - topOffset - spacing);

            const measurement = item.measure(new Size(availableSpace.width, availableHeight));
            if (measurement.type === SpacePlanType.Wrap) {
                break;
            }

            const itemHasHeight = measurement.height > SIZE_EPSILON;
            const itemOffset = itemHasHeight ? topOffset + spacing : topOffset;

            commands.push({
                element: item,
                measurement,
                offset: new Position(0, itemOffset),
            });

            if (measurement.type === SpacePlanType.PartialRender) {
                break;
            }

            if (itemHasHeight) {
                topOffset = itemOffset + measurement.height;
                anyItemHasHeight = true;
            }
        }

        return commands;
    }

    resetState(): void {
        this.currentRenderingIndex = 0;
    }
}

export class ColumnDescriptor implements IColumnDescriptor {
    readonly column = new ColumnElement();

    spacing(value: number, unit: Unit = Unit.Point): void {
        if (value < 0 || !Number.isFinite(value)) {
            throw new RangeError('Column spacing must be a finite non-negative number.');
        }
        this.column.spacing = toPoints(value, unit);
    }

    item(): IContainer {
        const container = getElementFactories().createContainer();
        this.column.items.push(container);
        return container;
    }
}

interface RowCommand {
    rowItem: IRowItemElement;
    measurement: SpacePlan;
    size: Size;
    offset: Position;
}

export class RowElement extends Element implements IStateful, IContentDirectionAware {
    contentDirection?: ContentDirection = undefined;
    readonly items: IRowItemElement[] = [];
    spacing = 0;

    override getChildren(): readonly Element[] {
        return this.items;
    }

    override measure(availableSpace: Size): SpacePlan {
        if (this.items.length === 0 || this.areAllItemsRendered()) {
            return SpacePlan.empty();
        }
        if (availableSpace.isNegative()) {
            return SpacePlan.wrap('The available space is negative.');
        }

        this.updateItemsWidth(availableSpace.width);

        if (this.items.some((item) => isLessThan(item.computedWidth, 0))) {
            return SpacePlan.wrap(
                'One of the row items has a negative width due to insufficient horizontal space.',
            );
        }

        const commands = this.planLayout(availableSpace);
        let maxHeight = 0;
        let hasWrappedItem = false;
        let hasPartiallyRenderedItem = false;

        for (const cmd of commands) {
            maxHeight = Math.max(maxHeight, cmd.size.height);
            if (cmd.rowItem.isRendered) continue;
            if (cmd.measurement.type === SpacePlanType.Wrap) {
                hasWrappedItem = true;
            } else if (cmd.measurement.type === SpacePlanType.PartialRender) {
                hasPartiallyRenderedItem = true;
            }
        }

        if (hasWrappedItem) {
            return SpacePlan.wrap('One of the row items does not fit in the available space.');
        }

        const last = commands[commands.length - 1];
        const totalWidth = last.offset.x + last.size.width;
        const size = new Size(totalWidth, maxHeight);

        if (isGreaterThan(totalWidth, availableSpace.width)) {
            return SpacePlan.wrap('The row requires more horizontal space than available.');
        }
        if (isGreaterThan(maxHeight, availableSpace.height)) {
            return SpacePlan.wrap('The row requires more vertical space than available.');
        }

        return hasPartiallyRenderedItem
            ? SpacePlan.partialRender(size)
            : SpacePlan.fullRender(size);
    }

    override draw(availableSpace: Size): void {
        if (this.items.length === 0 || this.areAllItemsRendered()) {
            return;
        }

        this.updateItemsWidth(availableSpace.width);
        const commands = this.planLayout(availableSpace);
        const dir = this.contentDirection ?? ContentDirection.LeftToRight;

        for (const cmd of commands) {
            if (
                cmd.measurement.type === SpacePlanType.Empty ||
                cmd.measurement.type === SpacePlanType.FullRender
            ) {
                cmd.rowItem.isRendered = true;
            }
            if (cmd.measurement.type === SpacePlanType.Wrap) {
                continue;
            }
            if (isLessThan(cmd.size.width, 0)) {
                continue;
            }

            const offset =
                dir === ContentDirection.LeftToRight
                    ? cmd.offset
                    : new Position(availableSpace.width - cmd.offset.x - cmd.size.width, 0);

            const targetSize = new Size(Math.max(0, cmd.size.width), availableSpace.height);
            this.canvas.translate(offset);
            cmd.rowItem.draw(targetSize);
            this.canvas.translate(offset.reverse());
        }
    }

    private areAllItemsRendered(): boolean {
        return this.items.every((item) => item.isRendered);
    }

    private updateItemsWidth(availableWidth: number): void {
        let constantWidth = 0;
        let relativeWidth = 0;

        for (const item of this.items) {
            if (item.rowItemType === RowItemType.Auto && item.rowItemSize === 0) {
                item.rowItemSize = item.measure(Size.Max).width;
            }
            if (item.rowItemType === RowItemType.Relative) {
                relativeWidth += item.rowItemSize;
            } else {
                constantWidth += item.rowItemSize;
            }
        }

        const spacingWidth = this.items.length > 1 ? (this.items.length - 1) * this.spacing : 0;
        const widthPerRelative =
            relativeWidth > 0 ? (availableWidth - constantWidth - spacingWidth) / relativeWidth : 0;

        for (const item of this.items) {
            item.computedWidth =
                item.rowItemType === RowItemType.Relative
                    ? item.rowItemSize * widthPerRelative
                    : item.rowItemSize;
        }
    }

    private planLayout(availableSpace: Size): RowCommand[] {
        const commands: RowCommand[] = [];
        let leftOffset = 0;
        let hasWrappedItem = false;

        for (const item of this.items) {
            const width = Math.max(0, item.computedWidth);
            const itemSpace = new Size(width, availableSpace.height);
            const measurement = item.measure(itemSpace);

            commands.push({
                rowItem: item,
                size: itemSpace,
                measurement,
                offset: new Position(leftOffset, 0),
            });

            leftOffset += item.computedWidth + this.spacing;
            if (measurement.type === SpacePlanType.Wrap) {
                hasWrappedItem = true;
            }
        }

        if (hasWrappedItem) {
            return commands;
        }

        let rowHeight = 0;
        for (const cmd of commands) {
            if (!cmd.rowItem.isRendered) {
                rowHeight = Math.max(rowHeight, cmd.measurement.height);
            }
        }

        for (const cmd of commands) {
            const sized = new Size(cmd.size.width, rowHeight);
            cmd.size = sized;
            cmd.measurement = cmd.rowItem.measure(sized);
        }

        return commands;
    }

    resetState(): void {
        for (const item of this.items) {
            item.isRendered = false;
            if (item.rowItemType === RowItemType.Auto) {
                item.rowItemSize = 0;
            }
        }
    }
}

export class RowDescriptor implements IRowDescriptor {
    readonly row = new RowElement();

    spacing(value: number, unit: Unit = Unit.Point): void {
        if (value < 0) {
            throw new RangeError('Row spacing cannot be negative.');
        }
        this.row.spacing = toPoints(value, unit);
    }

    relativeItem(size = 1): IContainer {
        if (size <= 0) {
            throw new RangeError('Relative row item size must be greater than zero.');
        }
        const item = getElementFactories().createRowItem(RowItemType.Relative, size);
        this.row.items.push(item);
        return item;
    }

    constantItem(size: number, unit: Unit = Unit.Point): IContainer {
        if (size < 0) {
            throw new RangeError('Constant row item size cannot be negative.');
        }
        const item = getElementFactories().createRowItem(RowItemType.Constant, toPoints(size, unit));
        this.row.items.push(item);
        return item;
    }

    autoItem(): IContainer {
        const item = getElementFactories().createRowItem(RowItemType.Auto, 0);
        this.row.items.push(item);
        return item;
    }
}

interface DecorationCommand {
    element: Element;
    measurement: SpacePlan;
    offset: Position;
}

export class DecorationElement extends Element implements IContentDirectionAware {
    contentDirection?: ContentDirection = undefined;

    before: Element;
    content: Element;
    after: Element;

    constructor() {
        super();
        const factories = getElementFactories();
        this.before = factories.createContainer();
        this.content = factories.createContainer();
        this.after = factories.createContainer();
    }

    override getChildren(): readonly Element[] {
        return [this.before, this.content, this.after];
    }

    override measure(availableSpace: Size): SpacePlan {
        const layout = this.planLayout(availableSpace);
        if (layout.content.measurement.type === SpacePlanType.Empty) {
            return SpacePlan.empty();
        }
        if (layout.content.measurement.type === SpacePlanType.Wrap) {
            return SpacePlan.wrap(
                layout.content.measurement.wrapReason ?? 'The primary content does not fit on the page.',
            );
        }
        if (layout.before.measurement.type === SpacePlanType.Wrap) {
            return layout.before.measurement;
        }
        if (layout.after.measurement.type === SpacePlanType.Wrap) {
            return layout.after.measurement;
        }

        const totalWidth = Math.max(
            layout.before.measurement.width,
            layout.content.measurement.width,
            layout.after.measurement.width,
        );
        const totalHeight =
            layout.before.measurement.height +
            layout.content.measurement.height +
            layout.after.measurement.height;

        const size = new Size(totalWidth, totalHeight);
        if (totalWidth > availableSpace.width + SIZE_EPSILON) {
            return SpacePlan.wrap('The decoration requires more horizontal space than available.');
        }
        if (totalHeight > availableSpace.height + SIZE_EPSILON) {
            return SpacePlan.wrap('The decoration requires more vertical space than available.');
        }

        return layout.content.measurement.type === SpacePlanType.FullRender
            ? SpacePlan.fullRender(size)
            : SpacePlan.partialRender(size);
    }

    override draw(availableSpace: Size): void {
        const layout = this.planLayout(availableSpace);
        const contentWidth = Math.max(
            layout.before.measurement.width,
            layout.content.measurement.width,
            layout.after.measurement.width,
        );
        const dir = this.contentDirection ?? ContentDirection.LeftToRight;

        for (const cmd of [layout.before, layout.content, layout.after]) {
            const elementSize = new Size(contentWidth, cmd.measurement.height);
            const offset =
                dir === ContentDirection.LeftToRight
                    ? cmd.offset
                    : new Position(availableSpace.width - contentWidth, cmd.offset.y);

            this.canvas.translate(offset);
            cmd.element.draw(elementSize);
            this.canvas.translate(offset.reverse());
        }
    }

    private planLayout(availableSpace: Size): {
        before: DecorationCommand;
        content: DecorationCommand;
        after: DecorationCommand;
    } {
        const measureSlot = (element: Element): SpacePlan => {
            const m = element.measure(availableSpace);
            if (m.type === SpacePlanType.PartialRender || m.type === SpacePlanType.Wrap) {
                return SpacePlan.wrap(
                    m.wrapReason ?? 'Decoration slot (before or after) does not fit fully on the page.',
                );
            }
            return m;
        };

        const beforeMeasurement = measureSlot(this.before);
        const afterMeasurement = measureSlot(this.after);

        const remainingHeight =
            availableSpace.height - beforeMeasurement.height - afterMeasurement.height;
        const contentMeasurement =
            remainingHeight < -SIZE_EPSILON
                ? SpacePlan.wrap('Decoration header and footer exceed available vertical space.')
                : this.content.measure(new Size(availableSpace.width, Math.max(0, remainingHeight)));

        return {
            before: {
                element: this.before,
                measurement: beforeMeasurement,
                offset: Position.Zero,
            },
            content: {
                element: this.content,
                measurement: contentMeasurement,
                offset: new Position(0, beforeMeasurement.height),
            },
            after: {
                element: this.after,
                measurement: afterMeasurement,
                offset: new Position(0, beforeMeasurement.height + contentMeasurement.height),
            },
        };
    }
}

export class DecorationDescriptor implements IDecorationDescriptor {
    readonly decoration = new DecorationElement();
    private beforeAssigned = false;
    private contentAssigned = false;
    private afterAssigned = false;

    before(): IContainer {
        if (this.beforeAssigned) {
            throw new DocumentComposeError("The 'Decoration.before' slot has already been defined.");
        }
        this.beforeAssigned = true;
        const { root, inner } = getElementFactories().createRepeatContainer();
        this.decoration.before = root;
        return inner;
    }

    content(): IContainer {
        if (this.contentAssigned) {
            throw new DocumentComposeError("The 'Decoration.content' slot has already been defined.");
        }
        this.contentAssigned = true;
        const container = getElementFactories().createContainer();
        this.decoration.content = container;
        return container;
    }

    after(): IContainer {
        if (this.afterAssigned) {
            throw new DocumentComposeError("The 'Decoration.after' slot has already been defined.");
        }
        this.afterAssigned = true;
        const { root, inner } = getElementFactories().createRepeatContainer();
        this.decoration.after = root;
        return inner;
    }
}

export class LayersElement extends Element {
    readonly children: ILayerElement[] = [];

    override getChildren(): readonly Element[] {
        return this.children;
    }

    override measure(availableSpace: Size): SpacePlan {
        const primary = this.children.find((c) => c.isPrimary);
        if (!primary) {
            throw new DocumentComposeError('Layers element must contain exactly one primaryLayer().');
        }
        const measurement = primary.measure(availableSpace);
        if (measurement.type === SpacePlanType.Wrap) {
            return SpacePlan.wrap(
                measurement.wrapReason ??
                    'The content of the primary layer does not fit the available space.',
            );
        }
        return measurement;
    }

    override draw(availableSpace: Size): void {
        for (const child of this.children) {
            if (child.measure(availableSpace).type === SpacePlanType.Wrap) {
                continue;
            }
            child.draw(availableSpace);
        }
    }
}

export class LayersDescriptor implements ILayersDescriptor {
    readonly layers = new LayersElement();
    private hasPrimary = false;

    layer(): IContainer {
        const layer = getElementFactories().createLayer(false);
        this.layers.children.push(layer);
        return layer;
    }

    primaryLayer(): IContainer {
        if (this.hasPrimary) {
            throw new DocumentComposeError('Layers element can only have one primaryLayer().');
        }
        this.hasPrimary = true;
        const layer = getElementFactories().createLayer(true);
        this.layers.children.push(layer);
        return layer;
    }
}
