import { DocumentComposeError } from '../core/errors.js';
import { ContentDirection, InlinedAlignment, VerticalAlignment } from '../core/metadata.js';
import { Position, SIZE_EPSILON, Size, isGreaterThan, isLessThan } from '../core/size.js';
import { SpacePlan, SpacePlanType } from '../core/spacePlan.js';
import { Unit, toPoints } from '../core/unit.js';
import {
    BaseContainer,
    Element,
    type IColumnDescriptor,
    type IContainer,
    type IContentDirectionAware,
    type IDecorationDescriptor,
    type IGridDescriptor,
    type IInlinedDescriptor,
    type ILayerElement,
    type ILayersDescriptor,
    type IMultiColumnDescriptor,
    type IRowDescriptor,
    type IRowItemElement,
    type IStateful,
    RowItemType,
    captureStates,
    getElementFactories,
    restoreStates,
    visitChildren,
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

    getState(): number {
        return this.currentRenderingIndex;
    }

    setState(state: unknown): void {
        this.currentRenderingIndex = state as number;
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

    getState(): Array<{ isRendered: boolean; rowItemSize: number }> {
        return this.items.map((item) => ({
            isRendered: item.isRendered,
            rowItemSize: item.rowItemSize,
        }));
    }

    setState(state: unknown): void {
        const snapshot = state as Array<{ isRendered: boolean; rowItemSize: number }>;
        for (let i = 0; i < this.items.length; i++) {
            this.items[i].isRendered = snapshot[i].isRendered;
            this.items[i].rowItemSize = snapshot[i].rowItemSize;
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

function resolveLayerZIndex(element: Element): number {
    let current: Element | undefined = element;
    let depth = 0;
    while (current) {
        if ('zIndexDepth' in current && typeof current.zIndexDepth === 'number' && current.zIndexDepth !== 0) {
            depth = current.zIndexDepth;
        }
        if (current instanceof BaseContainer) {
            current = current.child;
        } else {
            break;
        }
    }
    return depth;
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
        const ordered = this.children
            .map((child, index) => ({ child, index, zIndex: resolveLayerZIndex(child) }))
            .sort((a, b) => a.zIndex - b.zIndex || a.index - b.index);

        for (const entry of ordered) {
            if (entry.child.measure(availableSpace).type === SpacePlanType.Wrap) {
                continue;
            }
            entry.child.draw(availableSpace);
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

interface InlinedPlacedItem {
    element: Element;
    size: Size;
    x: number;
    y: number;
    isEmpty: boolean;
}

interface InlinedLine {
    items: Array<{ element: Element; size: Size; isEmpty: boolean }>;
    contentWidth: number;
    height: number;
}

export class InlinedElement extends Element implements IStateful, IContentDirectionAware {
    readonly elements: Element[] = [];
    horizontalSpacing = 0;
    verticalSpacing = 0;
    elementsAlignment = InlinedAlignment.Left;
    baselineAlignment = VerticalAlignment.Top;
    contentDirection?: ContentDirection = undefined;

    private currentRenderingIndex = 0;

    override getChildren(): readonly Element[] {
        return this.elements;
    }

    resetState(): void {
        this.currentRenderingIndex = 0;
    }

    getState(): number {
        return this.currentRenderingIndex;
    }

    setState(state: unknown): void {
        this.currentRenderingIndex = state as number;
    }

    override measure(availableSpace: Size): SpacePlan {
        if (this.elements.length === 0 || this.currentRenderingIndex >= this.elements.length) {
            return SpacePlan.empty();
        }
        if (availableSpace.isNegative()) {
            return SpacePlan.wrap('The available space is negative.');
        }

        const plan = this.composeLines(availableSpace);
        if (plan.renderedCount === 0) {
            return SpacePlan.wrap('No inlined element fits into the available space.');
        }

        const totalSize = new Size(plan.width, plan.height);
        const allRendered = this.currentRenderingIndex + plan.renderedCount >= this.elements.length;
        return allRendered ? SpacePlan.fullRender(totalSize) : SpacePlan.partialRender(totalSize);
    }

    override draw(availableSpace: Size): void {
        if (this.elements.length === 0 || this.currentRenderingIndex >= this.elements.length) {
            return;
        }

        const plan = this.composeLines(availableSpace);
        if (plan.renderedCount === 0) {
            return;
        }

        const dir = this.contentDirection ?? ContentDirection.LeftToRight;
        for (const item of plan.items) {
            if (item.isEmpty) {
                continue;
            }
            const x =
                dir === ContentDirection.LeftToRight
                    ? item.x
                    : availableSpace.width - item.x - item.size.width;
            const offset = new Position(x, item.y);
            this.canvas.translate(offset);
            item.element.draw(item.size);
            this.canvas.translate(offset.reverse());
        }

        this.currentRenderingIndex += plan.renderedCount;
    }

    private composeLines(availableSpace: Size): {
        items: InlinedPlacedItem[];
        renderedCount: number;
        width: number;
        height: number;
    } {
        const lines: InlinedLine[] = [];
        let currentLine: InlinedLine = { items: [], contentWidth: 0, height: 0 };
        let accumulatedHeight = 0;
        let renderedCount = 0;

        for (let i = this.currentRenderingIndex; i < this.elements.length; i++) {
            const el = this.elements[i];
            const measurement = el.measure(new Size(availableSpace.width, availableSpace.height));
            if (
                measurement.type !== SpacePlanType.Empty &&
                measurement.type !== SpacePlanType.FullRender
            ) {
                break;
            }

            if (measurement.type === SpacePlanType.Empty) {
                currentLine.items.push({ element: el, size: Size.Zero, isEmpty: true });
                renderedCount++;
                continue;
            }

            const itemSize = new Size(measurement.width, measurement.height);
            const hasVisibleInLine = currentLine.items.some((x) => !x.isEmpty);
            const addedWidth = hasVisibleInLine ? this.horizontalSpacing + itemSize.width : itemSize.width;
            const fitsCurrentLine =
                !hasVisibleInLine ||
                !isGreaterThan(currentLine.contentWidth + addedWidth, availableSpace.width);

            if (fitsCurrentLine) {
                const candidateLineHeight = Math.max(currentLine.height, itemSize.height);
                const topGap = lines.length > 0 ? this.verticalSpacing : 0;
                if (isGreaterThan(accumulatedHeight + topGap + candidateLineHeight, availableSpace.height)) {
                    break;
                }
                currentLine.items.push({ element: el, size: itemSize, isEmpty: false });
                currentLine.contentWidth += addedWidth;
                currentLine.height = candidateLineHeight;
                renderedCount++;
            } else {
                // Commit current line before starting a new line
                const prevGap = lines.length > 0 ? this.verticalSpacing : 0;
                lines.push(currentLine);
                accumulatedHeight += prevGap + currentLine.height;

                const nextGap = lines.length > 0 ? this.verticalSpacing : 0;
                if (isGreaterThan(accumulatedHeight + nextGap + itemSize.height, availableSpace.height)) {
                    currentLine = { items: [], contentWidth: 0, height: 0 };
                    break;
                }

                currentLine = {
                    items: [{ element: el, size: itemSize, isEmpty: false }],
                    contentWidth: itemSize.width,
                    height: itemSize.height,
                };
                renderedCount++;
            }
        }

        if (currentLine.items.some((x) => !x.isEmpty)) {
            const gap = lines.length > 0 ? this.verticalSpacing : 0;
            if (!isGreaterThan(accumulatedHeight + gap + currentLine.height, availableSpace.height)) {
                lines.push(currentLine);
                accumulatedHeight += gap + currentLine.height;
            }
        }

        const placed: InlinedPlacedItem[] = [];
        let maxLineWidth = 0;
        let topOffset = 0;

        for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
            const line = lines[lineIdx];
            if (lineIdx > 0) {
                topOffset += this.verticalSpacing;
            }

            const visible = line.items.filter((x) => !x.isEmpty);
            const freeSpace = Math.max(0, availableSpace.width - line.contentWidth);
            let x = 0;
            let gap = this.horizontalSpacing;

            switch (this.elementsAlignment) {
                case InlinedAlignment.Center:
                    x = freeSpace / 2;
                    break;
                case InlinedAlignment.Right:
                    x = freeSpace;
                    break;
                case InlinedAlignment.Justify:
                    if (visible.length > 1) {
                        gap = this.horizontalSpacing + freeSpace / (visible.length - 1);
                    }
                    break;
                case InlinedAlignment.SpaceAround:
                    if (visible.length > 0) {
                        const extra = freeSpace / visible.length;
                        x = extra / 2;
                        gap = this.horizontalSpacing + extra;
                    }
                    break;
                default:
                    x = 0;
                    break;
            }

            for (const item of line.items) {
                if (item.isEmpty) {
                    placed.push({ element: item.element, size: Size.Zero, x: 0, y: topOffset, isEmpty: true });
                    continue;
                }

                let y = topOffset;
                if (this.baselineAlignment === VerticalAlignment.Middle) {
                    y += (line.height - item.size.height) / 2;
                } else if (this.baselineAlignment === VerticalAlignment.Bottom) {
                    y += line.height - item.size.height;
                }

                placed.push({ element: item.element, size: item.size, x, y, isEmpty: false });
                maxLineWidth = Math.max(maxLineWidth, x + item.size.width);
                x += item.size.width + gap;
            }

            topOffset += line.height;
        }

        const reportedWidth =
            this.elementsAlignment === InlinedAlignment.Left
                ? maxLineWidth
                : Math.max(maxLineWidth, availableSpace.width);

        return {
            items: placed,
            renderedCount,
            width: Math.min(reportedWidth, availableSpace.width),
            height: accumulatedHeight,
        };
    }
}

export class InlinedDescriptor implements IInlinedDescriptor {
    readonly inlined = new InlinedElement();

    spacing(value: number, unit: Unit = Unit.Point): void {
        this.horizontalSpacing(value, unit);
        this.verticalSpacing(value, unit);
    }

    horizontalSpacing(value: number, unit: Unit = Unit.Point): void {
        if (value < 0 || !Number.isFinite(value)) {
            throw new RangeError('Inlined horizontal spacing must be a finite non-negative number.');
        }
        this.inlined.horizontalSpacing = toPoints(value, unit);
    }

    verticalSpacing(value: number, unit: Unit = Unit.Point): void {
        if (value < 0 || !Number.isFinite(value)) {
            throw new RangeError('Inlined vertical spacing must be a finite non-negative number.');
        }
        this.inlined.verticalSpacing = toPoints(value, unit);
    }

    alignLeft(): void {
        this.inlined.elementsAlignment = InlinedAlignment.Left;
    }

    alignCenter(): void {
        this.inlined.elementsAlignment = InlinedAlignment.Center;
    }

    alignRight(): void {
        this.inlined.elementsAlignment = InlinedAlignment.Right;
    }

    alignJustify(): void {
        this.inlined.elementsAlignment = InlinedAlignment.Justify;
    }

    alignSpaceAround(): void {
        this.inlined.elementsAlignment = InlinedAlignment.SpaceAround;
    }

    baselineTop(): void {
        this.inlined.baselineAlignment = VerticalAlignment.Top;
    }

    baselineMiddle(): void {
        this.inlined.baselineAlignment = VerticalAlignment.Middle;
    }

    baselineBottom(): void {
        this.inlined.baselineAlignment = VerticalAlignment.Bottom;
    }

    item(): IContainer {
        const container = getElementFactories().createContainer();
        this.inlined.elements.push(container);
        return container;
    }
}

export class MultiColumnElement extends Element implements IContentDirectionAware {
    columnCount = 2;
    spacing = 0;
    balanceHeight = false;
    contentDirection?: ContentDirection = undefined;

    readonly contentContainer: BaseContainer & IContainer;
    spacerContainer?: BaseContainer;

    constructor() {
        super();
        this.contentContainer = getElementFactories().createContainer();
    }

    override getChildren(): readonly Element[] {
        return this.spacerContainer
            ? [this.contentContainer, this.spacerContainer]
            : [this.contentContainer];
    }

    override measure(availableSpace: Size): SpacePlan {
        if (availableSpace.isNegative()) {
            return SpacePlan.wrap('The available space is negative.');
        }
        if (this.contentContainer.measure(Size.Max).type === SpacePlanType.Empty) {
            return SpacePlan.empty();
        }

        const columnWidth = this.getColumnWidth(availableSpace.width);
        if (columnWidth <= SIZE_EPSILON) {
            return SpacePlan.wrap('Insufficient horizontal space for multi-column layout.');
        }

        const initial = this.simulateColumns(columnWidth, availableSpace.height);
        if (initial.isEmpty) {
            return SpacePlan.empty();
        }
        if (initial.columnsUsed === 0) {
            return SpacePlan.wrap('Content does not fit inside a multi-column column.');
        }

        let finalHeight = initial.height;
        if (initial.fitsAll && this.balanceHeight) {
            finalHeight = this.findBalancedHeight(columnWidth, availableSpace.height);
        }

        const size = new Size(availableSpace.width, finalHeight);
        return initial.fitsAll ? SpacePlan.fullRender(size) : SpacePlan.partialRender(size);
    }

    override draw(availableSpace: Size): void {
        const columnWidth = this.getColumnWidth(availableSpace.width);
        if (columnWidth <= SIZE_EPSILON) {
            return;
        }

        let targetHeight = availableSpace.height;
        if (this.balanceHeight) {
            const probe = this.simulateColumns(columnWidth, availableSpace.height);
            if (probe.fitsAll && !probe.isEmpty) {
                targetHeight = this.findBalancedHeight(columnWidth, availableSpace.height);
            }
        }

        this.renderColumns(columnWidth, targetHeight, availableSpace.width);
    }

    private getColumnWidth(totalWidth: number): number {
        const gaps = Math.max(0, this.columnCount - 1) * this.spacing;
        return (totalWidth - gaps) / this.columnCount;
    }

    private findBalancedHeight(columnWidth: number, maxHeight: number): number {
        let min = 0;
        let max = maxHeight;
        let best = maxHeight;

        for (let iter = 0; iter < 8; iter++) {
            const mid = (min + max) / 2;
            const probe = this.simulateColumns(columnWidth, mid);
            if (probe.fitsAll && probe.columnsUsed > 0) {
                best = Math.max(probe.height, mid);
                max = mid;
            } else {
                min = mid;
            }
        }

        return best;
    }

    private simulateColumns(
        columnWidth: number,
        columnHeight: number,
    ): { isEmpty: boolean; fitsAll: boolean; columnsUsed: number; height: number } {
        const snapshot = captureStates(this.contentContainer);
        const originalCanvas = this.canvas;
        const discardCanvas = originalCanvas.createDiscardCanvas();
        visitChildren(this.contentContainer, (el) => {
            el.canvas = discardCanvas;
        });

        try {
            const colSize = new Size(columnWidth, columnHeight);
            let maxUsedHeight = 0;
            let columnsUsed = 0;
            let fitsAll = false;
            let isEmpty = false;

            for (let col = 0; col < this.columnCount; col++) {
                const m = this.contentContainer.measure(colSize);
                if (m.type === SpacePlanType.Empty) {
                    if (col === 0) {
                        isEmpty = true;
                    }
                    fitsAll = true;
                    break;
                }
                if (m.type === SpacePlanType.Wrap) {
                    break;
                }

                columnsUsed++;
                maxUsedHeight = Math.max(maxUsedHeight, m.height);
                this.contentContainer.draw(colSize);

                if (m.type === SpacePlanType.FullRender) {
                    fitsAll = true;
                    break;
                }
            }

            return { isEmpty, fitsAll, columnsUsed, height: maxUsedHeight };
        } finally {
            restoreStates(snapshot);
            visitChildren(this.contentContainer, (el) => {
                el.canvas = originalCanvas;
            });
        }
    }

    private renderColumns(columnWidth: number, columnHeight: number, totalWidth: number): void {
        const dir = this.contentDirection ?? ContentDirection.LeftToRight;
        const colSize = new Size(columnWidth, columnHeight);

        let drawnColumns = 0;
        let maxUsedHeight = 0;

        for (let col = 0; col < this.columnCount; col++) {
            const m = this.contentContainer.measure(colSize);
            if (m.type === SpacePlanType.Empty || m.type === SpacePlanType.Wrap) {
                break;
            }

            const rawX = col * (columnWidth + this.spacing);
            const x =
                dir === ContentDirection.LeftToRight
                    ? rawX
                    : totalWidth - rawX - columnWidth;

            const offset = new Position(x, 0);
            this.canvas.translate(offset);
            this.contentContainer.draw(colSize);
            this.canvas.translate(offset.reverse());

            drawnColumns++;
            maxUsedHeight = Math.max(maxUsedHeight, m.height);

            if (m.type === SpacePlanType.FullRender) {
                break;
            }
        }

        if (this.spacerContainer && drawnColumns > 1 && this.spacing > SIZE_EPSILON) {
            const spacerSize = new Size(this.spacing, maxUsedHeight);
            for (let col = 0; col < drawnColumns - 1; col++) {
                if (this.spacerContainer.measure(spacerSize).type === SpacePlanType.Wrap) {
                    continue;
                }
                const rawX = col * (columnWidth + this.spacing) + columnWidth;
                const x =
                    dir === ContentDirection.LeftToRight
                        ? rawX
                        : totalWidth - rawX - this.spacing;
                const offset = new Position(x, 0);
                this.canvas.translate(offset);
                this.spacerContainer.draw(spacerSize);
                this.canvas.translate(offset.reverse());
            }
        }
    }
}

export class MultiColumnDescriptor implements IMultiColumnDescriptor {
    readonly multiColumn = new MultiColumnElement();

    columns(value = 2): void {
        if (!Number.isInteger(value) || value < 1) {
            throw new RangeError('MultiColumn column count must be a positive integer.');
        }
        this.multiColumn.columnCount = value;
    }

    spacing(value: number, unit: Unit = Unit.Point): void {
        if (value < 0 || !Number.isFinite(value)) {
            throw new RangeError('MultiColumn spacing must be a finite non-negative number.');
        }
        this.multiColumn.spacing = toPoints(value, unit);
    }

    balanceHeight(value = true): void {
        this.multiColumn.balanceHeight = value;
    }

    spacer(): IContainer {
        const repeat = getElementFactories().createRepeatContainer();
        this.multiColumn.spacerContainer = repeat.root;
        return repeat.inner;
    }

    content(): IContainer {
        return this.multiColumn.contentContainer;
    }
}

export enum GridAlignment {
    Left = 'Left',
    Center = 'Center',
    Right = 'Right',
}

interface GridItemEntry {
    columns: number;
    container: BaseContainer & IContainer;
    isRendered: boolean;
}

class GridRowElement extends Element implements IStateful, IContentDirectionAware {
    contentDirection?: ContentDirection = undefined;

    constructor(
        private readonly totalColumns: number,
        private readonly horizontalSpacing: number,
        private readonly alignment: GridAlignment,
        private readonly items: GridItemEntry[],
    ) {
        super();
    }

    override getChildren(): readonly Element[] {
        return this.items.map((item) => item.container);
    }

    resetState(): void {
        for (const item of this.items) {
            item.isRendered = false;
        }
    }

    getState(): boolean[] {
        return this.items.map((item) => item.isRendered);
    }

    setState(state: unknown): void {
        const snapshot = state as boolean[];
        for (let i = 0; i < this.items.length; i++) {
            this.items[i].isRendered = snapshot[i];
        }
    }

    override measure(availableSpace: Size): SpacePlan {
        if (this.items.every((i) => i.isRendered)) {
            return SpacePlan.empty();
        }
        if (availableSpace.isNegative()) {
            return SpacePlan.wrap('The available space is negative.');
        }

        const plan = this.planRow(availableSpace);
        if (plan.hasWrap) {
            return SpacePlan.wrap('One of the grid items does not fit into the available space.');
        }

        const size = new Size(availableSpace.width, plan.height);
        return plan.hasPartial ? SpacePlan.partialRender(size) : SpacePlan.fullRender(size);
    }

    override draw(availableSpace: Size): void {
        if (this.items.every((i) => i.isRendered)) {
            return;
        }

        const plan = this.planRow(availableSpace);
        if (plan.hasWrap) {
            return;
        }

        const dir = this.contentDirection ?? ContentDirection.LeftToRight;
        for (const entry of plan.entries) {
            if (entry.measurement.type === SpacePlanType.Empty || entry.measurement.type === SpacePlanType.FullRender) {
                entry.item.isRendered = true;
            }
            const x =
                dir === ContentDirection.LeftToRight
                    ? entry.x
                    : availableSpace.width - entry.x - entry.width;
            const offset = new Position(x, 0);
            this.canvas.translate(offset);
            entry.item.container.draw(new Size(entry.width, plan.height));
            this.canvas.translate(offset.reverse());
        }
    }

    private planRow(availableSpace: Size): {
        entries: Array<{ item: GridItemEntry; width: number; x: number; measurement: SpacePlan }>;
        height: number;
        hasWrap: boolean;
        hasPartial: boolean;
    } {
        const totalGaps = Math.max(0, this.totalColumns - 1) * this.horizontalSpacing;
        const unitWidth = Math.max(0, (availableSpace.width - totalGaps) / this.totalColumns);

        const widths = this.items.map(
            (item) => item.columns * unitWidth + Math.max(0, item.columns - 1) * this.horizontalSpacing,
        );
        const contentWidth =
            widths.reduce((acc, w) => acc + w, 0) +
            Math.max(0, this.items.length - 1) * this.horizontalSpacing;

        let x = 0;
        if (this.alignment === GridAlignment.Center) {
            x = Math.max(0, (availableSpace.width - contentWidth) / 2);
        } else if (this.alignment === GridAlignment.Right) {
            x = Math.max(0, availableSpace.width - contentWidth);
        }

        const entries: Array<{ item: GridItemEntry; width: number; x: number; measurement: SpacePlan }> = [];
        let maxHeight = 0;
        let hasWrap = false;
        let hasPartial = false;

        for (let i = 0; i < this.items.length; i++) {
            const item = this.items[i];
            const width = widths[i];
            const measurement = item.container.measure(new Size(width, availableSpace.height));
            entries.push({ item, width, x, measurement });

            if (!item.isRendered) {
                if (measurement.type === SpacePlanType.Wrap) {
                    hasWrap = true;
                } else {
                    if (measurement.type === SpacePlanType.PartialRender) {
                        hasPartial = true;
                    }
                    maxHeight = Math.max(maxHeight, measurement.height);
                }
            }

            x += width + this.horizontalSpacing;
        }

        return { entries, height: maxHeight, hasWrap, hasPartial };
    }
}

export class GridDescriptor implements IGridDescriptor {
    private columnCount = 12;
    private hSpacing = 0;
    private vSpacing = 0;
    private alignment = GridAlignment.Left;
    private readonly items: GridItemEntry[] = [];

    columns(value = 12): void {
        if (!Number.isInteger(value) || value < 1) {
            throw new RangeError('Grid columns count must be a positive integer.');
        }
        this.columnCount = value;
    }

    spacing(value: number, unit: Unit = Unit.Point): void {
        this.horizontalSpacing(value, unit);
        this.verticalSpacing(value, unit);
    }

    horizontalSpacing(value: number, unit: Unit = Unit.Point): void {
        if (value < 0 || !Number.isFinite(value)) {
            throw new RangeError('Grid horizontal spacing must be a finite non-negative number.');
        }
        this.hSpacing = toPoints(value, unit);
    }

    verticalSpacing(value: number, unit: Unit = Unit.Point): void {
        if (value < 0 || !Number.isFinite(value)) {
            throw new RangeError('Grid vertical spacing must be a finite non-negative number.');
        }
        this.vSpacing = toPoints(value, unit);
    }

    alignLeft(): void {
        this.alignment = GridAlignment.Left;
    }

    alignCenter(): void {
        this.alignment = GridAlignment.Center;
    }

    alignRight(): void {
        this.alignment = GridAlignment.Right;
    }

    item(columns = 1): IContainer {
        if (!Number.isInteger(columns) || columns < 1) {
            throw new RangeError('Grid item columns span must be a positive integer.');
        }
        const container = getElementFactories().createContainer();
        this.items.push({ columns, container, isRendered: false });
        return container;
    }

    createElement(): Element {
        const col = new ColumnElement();
        col.spacing = this.vSpacing;

        let currentRowItems: GridItemEntry[] = [];
        let currentColumns = 0;

        for (const item of this.items) {
            if (item.columns > this.columnCount) {
                throw new DocumentComposeError(
                    `Grid item spans ${item.columns} columns which exceeds the grid's ${this.columnCount} columns.`,
                );
            }

            if (currentColumns + item.columns > this.columnCount && currentRowItems.length > 0) {
                col.items.push(
                    new GridRowElement(
                        this.columnCount,
                        this.hSpacing,
                        this.alignment,
                        currentRowItems,
                    ),
                );
                currentRowItems = [];
                currentColumns = 0;
            }

            currentRowItems.push(item);
            currentColumns += item.columns;
        }

        if (currentRowItems.length > 0) {
            col.items.push(
                new GridRowElement(this.columnCount, this.hSpacing, this.alignment, currentRowItems),
            );
        }

        return col;
    }
}
