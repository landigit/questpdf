import { DocumentComposeError } from '../core/errors.js';
import { ContentDirection } from '../core/metadata.js';
import { Position, SIZE_EPSILON, Size } from '../core/size.js';
import { SpacePlan, SpacePlanType } from '../core/spacePlan.js';
import { Unit, toPoints } from '../core/unit.js';
import {
    Element,
    type IContainer,
    type IContentDirectionAware,
    type IStateful,
    type ITableCellContainer,
    type ITableCellDescriptor,
    type ITableCellElement,
    type ITableColumnsDefinitionDescriptor,
    type ITableDescriptor,
    getElementFactories,
} from './element.js';
import { DecorationElement } from './layout.js';

export class TableColumnDefinition {
    readonly constantSize: number;
    readonly relativeSize: number;
    width = 0;

    constructor(constantSize = 0, relativeSize = 0) {
        this.constantSize = constantSize;
        this.relativeSize = relativeSize;
    }
}

interface TableCellRenderingCommand {
    cell: ITableCellElement;
    measurement: SpacePlan;
    size: Size;
    offset: Position;
}

export function planTableCellPositions(columnsCount: number, cells: ITableCellElement[]): void {
    const firstFreeRow = new Array<number>(columnsCount + 1).fill(1);
    let cursorColumn = 1;
    let cursorRow = 1;
    let zIndex = 0;

    const isUnoccupied = (column: number, row: number, columnSpan: number): boolean => {
        for (let i = column; i < column + columnSpan; i++) {
            if (firstFreeRow[i] > row) {
                return false;
            }
        }
        return true;
    };

    for (const cell of cells) {
        cell.zIndexValue = zIndex++;

        if (cell.columnIndex === 0 && cell.rowIndex === 0) {
            if (cell.columnSpanCount > columnsCount) {
                cell.columnIndex = 1;
                cell.rowIndex = Math.max(cursorRow, 1);
            } else {
                let col = Math.max(cursorColumn, 1);
                let row = Math.max(cursorRow, 1);
                const lastFittingColumn = columnsCount - cell.columnSpanCount + 1;

                while (true) {
                    if (col > lastFittingColumn) {
                        col = 1;
                        row++;
                        continue;
                    }
                    if (isUnoccupied(col, row, cell.columnSpanCount)) {
                        cell.columnIndex = col;
                        cell.rowIndex = row;
                        break;
                    }
                    col++;
                }
            }
        } else if (cell.rowIndex === 0) {
            let row = Math.max(cursorRow, 1);
            const firstCol = Math.max(cell.columnIndex, 1);
            const lastCol = Math.min(cell.columnIndex + cell.columnSpanCount - 1, columnsCount);
            for (let i = firstCol; i <= lastCol; i++) {
                row = Math.max(row, firstFreeRow[i]);
            }
            cell.rowIndex = row;
        } else if (cell.columnIndex === 0) {
            const lastFittingColumn = columnsCount - cell.columnSpanCount + 1;
            let placed = false;
            for (let col = 1; col <= lastFittingColumn; col++) {
                if (isUnoccupied(col, cell.rowIndex, cell.columnSpanCount)) {
                    cell.columnIndex = col;
                    placed = true;
                    break;
                }
            }
            if (!placed) {
                cell.columnIndex = 1;
            }
        }

        const firstCol = Math.max(cell.columnIndex, 1);
        const lastCol = Math.min(cell.columnIndex + cell.columnSpanCount - 1, columnsCount);
        for (let i = firstCol; i <= lastCol; i++) {
            firstFreeRow[i] = Math.max(firstFreeRow[i], cell.rowIndex + cell.rowSpanCount);
        }

        cursorColumn = cell.columnIndex;
        cursorRow = cell.rowIndex;
    }
}

export function validateTableCellPositions(columnsCount: number, cells: ITableCellElement[]): void {
    const prefix = 'Detected issue in table cells configuration.';
    for (const cell of cells) {
        const details = `Row ${cell.rowIndex}, Column ${cell.columnIndex}, RowSpan ${cell.rowSpanCount}, ColumnSpan ${cell.columnSpanCount}`;
        if (cell.columnIndex < 1) {
            throw new DocumentComposeError(
                `${prefix} A cell column position should be greater or equal to 1. Got ${cell.columnIndex}.`,
            );
        }
        if (cell.rowIndex < 1) {
            throw new DocumentComposeError(
                `${prefix} A cell row position should be greater or equal to 1. Got ${cell.rowIndex}.`,
            );
        }
        if (cell.columnSpanCount < 1) {
            throw new DocumentComposeError(
                `${prefix} A cell must span at least one column. Got ${cell.columnSpanCount}.`,
            );
        }
        if (cell.rowSpanCount < 1) {
            throw new DocumentComposeError(
                `${prefix} A cell must span at least one row. Got ${cell.rowSpanCount}.`,
            );
        }
        if (cell.columnIndex > columnsCount) {
            throw new DocumentComposeError(
                `${prefix} Cell starts at column that does not exist. Cell details: ${details}.`,
            );
        }
        if (cell.columnIndex + cell.columnSpanCount - 1 > columnsCount) {
            throw new DocumentComposeError(
                `${prefix} Cell spans over columns that do not exist. Cell details: ${details}.`,
            );
        }
    }
}

export class TableElement extends Element implements IStateful, IContentDirectionAware {
    columns: TableColumnDefinition[] = [];
    readonly cells: ITableCellElement[] = [];
    extendLastCellsToTableBottom = false;
    contentDirection?: ContentDirection = undefined;

    private cacheInitialized = false;
    private hasRelativeColumns = false;
    private lastRowIndex = 0;
    private maxRow = 0;
    private maxRowSpan = 1;
    private cellsCache: ITableCellElement[][] = [];
    private currentRow = 1;

    private get isRendered(): boolean {
        return this.currentRow > this.lastRowIndex;
    }

    override getChildren(): readonly Element[] {
        return this.cells;
    }

    private initialize(): void {
        if (this.cacheInitialized) {
            return;
        }
        this.hasRelativeColumns = this.columns.some((c) => c.relativeSize > 0);
        this.lastRowIndex = this.cells.reduce(
            (max, c) => Math.max(max, c.rowIndex + c.rowSpanCount - 1),
            0,
        );

        this.cells.sort((a, b) => {
            if (a.rowIndex !== b.rowIndex) return a.rowIndex - b.rowIndex;
            if (a.columnIndex !== b.columnIndex) return a.columnIndex - b.columnIndex;
            return a.zIndexValue - b.zIndexValue;
        });

        this.buildCache();
        this.cacheInitialized = true;
    }

    private buildCache(): void {
        if (this.cells.length === 0) {
            this.maxRow = 0;
            this.maxRowSpan = 1;
            this.cellsCache = [];
            return;
        }

        let maxRow = 0;
        let maxRowSpan = 1;
        for (const cell of this.cells) {
            maxRow = Math.max(maxRow, cell.rowIndex + cell.rowSpanCount - 1);
            maxRowSpan = Math.max(maxRowSpan, cell.rowSpanCount);
        }
        this.maxRow = maxRow;
        this.maxRowSpan = maxRowSpan;

        const buckets: ITableCellElement[][] = Array.from({ length: maxRow + 1 }, () => []);
        for (const cell of this.cells) {
            buckets[cell.rowIndex + cell.rowSpanCount - 1].push(cell);
        }

        for (const rowCells of buckets) {
            if (rowCells.length > 1) {
                rowCells.sort((a, b) => {
                    if (a.columnIndex !== b.columnIndex) return a.columnIndex - b.columnIndex;
                    if (a.rowIndex !== b.rowIndex) return a.rowIndex - b.rowIndex;
                    return a.zIndexValue - b.zIndexValue;
                });
            }
        }

        this.cellsCache = buckets;
    }

    override measure(availableSpace: Size): SpacePlan {
        this.initialize();

        if (this.cells.length === 0 || this.isRendered) {
            return SpacePlan.empty();
        }
        if (availableSpace.isNegative()) {
            return SpacePlan.wrap('The available space is negative.');
        }
        if (this.hasRelativeColumns && availableSpace.width < SIZE_EPSILON) {
            return SpacePlan.wrap('Insufficient space to render columns of relative size.');
        }

        this.updateColumnsWidth(availableSpace.width);
        const commands = this.planLayout(availableSpace);

        if (commands.length === 0) {
            return SpacePlan.wrap('Insufficient space to render (even partially) a single row.');
        }

        if (commands.every((cmd) => cmd.cell.isFullyRendered)) {
            return SpacePlan.wrap('Insufficient space to render (even partially) a single row.');
        }

        const totalWidth = this.columns.reduce((sum, c) => sum + c.width, 0);
        let totalHeight = 0;
        for (const cmd of commands) {
            totalHeight = Math.max(totalHeight, cmd.offset.y + cmd.size.height);
        }
        const tableSize = new Size(totalWidth, totalHeight);

        if (totalWidth > availableSpace.width + SIZE_EPSILON) {
            return SpacePlan.wrap('The table requires more horizontal space than available.');
        }

        return this.calculateCurrentRow(commands) > this.lastRowIndex
            ? SpacePlan.fullRender(tableSize)
            : SpacePlan.partialRender(tableSize);
    }

    override draw(availableSpace: Size): void {
        this.initialize();

        if (this.cells.length === 0 || this.isRendered) {
            return;
        }

        this.updateColumnsWidth(availableSpace.width);
        const commands = this.planLayout(availableSpace);
        commands.sort((a, b) => a.cell.zIndexValue - b.cell.zIndexValue);

        const dir = this.contentDirection ?? ContentDirection.LeftToRight;
        const tagged = Boolean(this.canvas.isSemanticActive);
        let activeRowIndex: number | null = null;

        for (const cmd of commands) {
            if (
                cmd.measurement.type === SpacePlanType.Empty ||
                cmd.measurement.type === SpacePlanType.FullRender
            ) {
                cmd.cell.isFullyRendered = true;
            }
            if (cmd.measurement.type === SpacePlanType.Wrap) {
                continue;
            }

            if (tagged && cmd.cell.rowIndex !== activeRowIndex) {
                if (activeRowIndex !== null) {
                    this.canvas.endSemanticScope();
                }
                this.canvas.beginSemanticScope('TR');
                activeRowIndex = cmd.cell.rowIndex;
            }

            const offset =
                dir === ContentDirection.LeftToRight
                    ? cmd.offset
                    : new Position(availableSpace.width - cmd.offset.x - cmd.size.width, cmd.offset.y);

            this.canvas.translate(offset);
            if (tagged) {
                this.canvas.beginSemanticScope(cmd.cell.isSemanticHeader ? 'TH' : 'TD');
                try {
                    cmd.cell.draw(cmd.size);
                } finally {
                    this.canvas.endSemanticScope();
                }
            } else {
                cmd.cell.draw(cmd.size);
            }
            this.canvas.translate(offset.reverse());
        }

        if (tagged && activeRowIndex !== null) {
            this.canvas.endSemanticScope();
        }

        this.currentRow = this.calculateCurrentRow(commands);
    }

    private calculateCurrentRow(commands: TableCellRenderingCommand[]): number {
        if (commands.length === 0) {
            return this.currentRow;
        }

        const doneCells = new Set<ITableCellElement>();
        for (const cmd of commands) {
            if (
                cmd.measurement.type === SpacePlanType.Empty ||
                cmd.measurement.type === SpacePlanType.FullRender
            ) {
                doneCells.add(cmd.cell);
            }
        }

        const isRowFullyRendered = (row: number): boolean => {
            for (const cell of this.cellsCache[row]) {
                if (!cell.isFullyRendered && !doneCells.has(cell)) {
                    return false;
                }
            }
            return true;
        };

        let nextRow = this.currentRow;
        while (nextRow <= this.maxRow && isRowFullyRendered(nextRow)) {
            nextRow++;
        }
        return nextRow;
    }

    private updateColumnsWidth(availableWidth: number): void {
        const constantWidth = this.columns.reduce((sum, c) => sum + c.constantSize, 0);
        const relativeWidth = this.columns.reduce((sum, c) => sum + c.relativeSize, 0);
        const widthPerRelative =
            relativeWidth > 0 ? Math.max(0, availableWidth - constantWidth) / relativeWidth : 0;

        for (const col of this.columns) {
            col.width = col.constantSize + col.relativeSize * widthPerRelative;
        }
    }

    private planLayout(availableSpace: Size): TableCellRenderingCommand[] {
        const commands: TableCellRenderingCommand[] = [];

        const columnOffsets = new Array<number>(this.columns.length + 1).fill(0);
        for (let col = 1; col <= this.columns.length; col++) {
            columnOffsets[col] = columnOffsets[col - 1] + this.columns[col - 1].width;
        }

        const rowBottomOffsets = new Array<number>(this.maxRow + 1).fill(0);
        let activeRow = this.currentRow;
        let maxRenderingRow = this.lastRowIndex;

        for (let row = this.currentRow; row <= this.maxRow; row++) {
            const rowCells = this.cellsCache[row];
            if (!rowCells || rowCells.length === 0) {
                continue;
            }

            if (row > activeRow) {
                rowBottomOffsets[activeRow] = Math.max(
                    rowBottomOffsets[activeRow],
                    rowBottomOffsets[activeRow - 1],
                );
                if (rowBottomOffsets[activeRow - 1] > availableSpace.height + SIZE_EPSILON) {
                    break;
                }
                for (let gapRow = activeRow + 1; gapRow < row; gapRow++) {
                    rowBottomOffsets[gapRow] = Math.max(
                        rowBottomOffsets[gapRow - 1],
                        rowBottomOffsets[gapRow],
                    );
                }
                activeRow = row;
            }

            if (row > maxRenderingRow + this.maxRowSpan) {
                break;
            }

            for (const cell of rowCells) {
                const topOffset = rowBottomOffsets[cell.rowIndex - 1];
                const cellWidth =
                    columnOffsets[cell.columnIndex + cell.columnSpanCount - 1] -
                    columnOffsets[cell.columnIndex - 1];
                const cellHeight = Math.max(0, availableSpace.height - topOffset);

                const measurement = cell.measure(new Size(cellWidth, cellHeight));

                if (measurement.type === SpacePlanType.PartialRender) {
                    maxRenderingRow = Math.min(
                        maxRenderingRow,
                        cell.rowIndex + cell.rowSpanCount - 1,
                    );
                }

                if (measurement.type === SpacePlanType.Wrap) {
                    maxRenderingRow = Math.min(maxRenderingRow, cell.rowIndex - 1);
                    continue;
                }

                const bottomRow = cell.rowIndex + cell.rowSpanCount - 1;
                rowBottomOffsets[bottomRow] = Math.max(
                    rowBottomOffsets[bottomRow],
                    topOffset + measurement.height,
                );

                commands.push({
                    cell,
                    measurement,
                    size: new Size(cellWidth, measurement.height),
                    offset: new Position(columnOffsets[cell.columnIndex - 1], topOffset),
                });
            }
        }

        let maxCommandRow = 0;
        for (const cmd of commands) {
            maxCommandRow = Math.max(maxCommandRow, cmd.cell.rowIndex + cmd.cell.rowSpanCount);
        }
        for (let row = this.currentRow; row < maxCommandRow; row++) {
            rowBottomOffsets[row] = Math.max(rowBottomOffsets[row - 1], rowBottomOffsets[row]);
        }

        for (const cmd of commands) {
            const lastRow = cmd.cell.rowIndex + cmd.cell.rowSpanCount - 1;
            const top = rowBottomOffsets[cmd.cell.rowIndex - 1];
            const height = Math.max(0, rowBottomOffsets[lastRow] - top);
            cmd.size = new Size(cmd.size.width, height);
            cmd.offset = new Position(cmd.offset.x, top);
        }

        const filtered = commands.filter((cmd) => cmd.cell.rowIndex <= maxRenderingRow);

        if (this.extendLastCellsToTableBottom) {
            this.adjustLastCellSizes(filtered);
        }

        return filtered;
    }

    private adjustLastCellSizes(commands: TableCellRenderingCommand[]): void {
        let tableHeight = 0;
        const bottomRowPerColumn = new Array<number>(this.columns.length).fill(0);

        for (const cmd of commands) {
            tableHeight = Math.max(tableHeight, cmd.offset.y + cmd.size.height);
            for (
                let col = cmd.cell.columnIndex;
                col < cmd.cell.columnIndex + cmd.cell.columnSpanCount;
                col++
            ) {
                bottomRowPerColumn[col - 1] = Math.max(
                    bottomRowPerColumn[col - 1],
                    cmd.cell.rowIndex + cmd.cell.rowSpanCount,
                );
            }
        }

        for (const cmd of commands) {
            for (
                let col = cmd.cell.columnIndex;
                col < cmd.cell.columnIndex + cmd.cell.columnSpanCount;
                col++
            ) {
                if (bottomRowPerColumn[col - 1] === cmd.cell.rowIndex + cmd.cell.rowSpanCount) {
                    cmd.size = new Size(cmd.size.width, Math.max(0, tableHeight - cmd.offset.y));
                    break;
                }
            }
        }
    }

    resetState(): void {
        for (const cell of this.cells) {
            cell.isFullyRendered = false;
        }
        this.currentRow = 1;
    }

    getState(): { currentRow: number; cells: boolean[] } {
        return {
            currentRow: this.currentRow,
            cells: this.cells.map((c) => c.isFullyRendered),
        };
    }

    setState(state: unknown): void {
        const s = state as { currentRow: number; cells: boolean[] };
        this.currentRow = s.currentRow;
        for (let i = 0; i < this.cells.length; i++) {
            this.cells[i].isFullyRendered = s.cells[i];
        }
    }
}

export class TableColumnsDefinitionDescriptor implements ITableColumnsDefinitionDescriptor {
    readonly columns: TableColumnDefinition[] = [];

    constantColumn(width: number, unit: Unit = Unit.Point): void {
        if (width <= 0) {
            throw new RangeError('Constant column width must be greater than zero.');
        }
        this.columns.push(new TableColumnDefinition(toPoints(width, unit), 0));
    }

    relativeColumn(width = 1): void {
        if (width <= 0) {
            throw new RangeError('Relative column width must be greater than zero.');
        }
        this.columns.push(new TableColumnDefinition(0, width));
    }
}

export class TableCellDescriptor implements ITableCellDescriptor {
    constructor(private readonly cells: ITableCellElement[]) {}

    cell(): ITableCellContainer {
        const cell = getElementFactories().createTableCell();
        this.cells.push(cell);
        return cell;
    }
}

export class TableDescriptor implements ITableDescriptor {
    private readonly headerTable = new TableElement();
    private readonly contentTable = new TableElement();
    private readonly footerTable = new TableElement();

    columnsDefinition(handler: (columns: ITableColumnsDefinitionDescriptor) => void): void {
        if (this.contentTable.columns.length > 0) {
            throw new DocumentComposeError(
                "Table columns have already been defined. Call 'columnsDefinition' only once.",
            );
        }
        const descriptor = new TableColumnsDefinitionDescriptor();
        handler(descriptor);
        this.headerTable.columns = descriptor.columns;
        this.contentTable.columns = descriptor.columns;
        this.footerTable.columns = descriptor.columns;
    }

    extendLastCellsToTableBottom(): void {
        this.contentTable.extendLastCellsToTableBottom = true;
    }

    header(handler: (header: ITableCellDescriptor) => void): void {
        if (this.headerTable.cells.length > 0) {
            throw new DocumentComposeError("The 'Table.header' section has already been defined.");
        }
        handler(new TableCellDescriptor(this.headerTable.cells));
    }

    footer(handler: (footer: ITableCellDescriptor) => void): void {
        if (this.footerTable.cells.length > 0) {
            throw new DocumentComposeError("The 'Table.footer' section has already been defined.");
        }
        handler(new TableCellDescriptor(this.footerTable.cells));
    }

    cell(): ITableCellContainer {
        const cell = getElementFactories().createTableCell();
        this.contentTable.cells.push(cell);
        return cell;
    }

    createElement(): Element {
        const configure = (table: TableElement): void => {
            if (table.columns.length === 0) {
                throw new DocumentComposeError(
                    "Table must have at least one column. Call 'columnsDefinition' first.",
                );
            }
            planTableCellPositions(table.columns.length, table.cells);
            validateTableCellPositions(table.columns.length, table.cells);
        };

        configure(this.headerTable);
        configure(this.contentTable);
        configure(this.footerTable);

        const factories = getElementFactories();
        const decoration = new DecorationElement();

        if (this.headerTable.cells.length > 0) {
            const repeatHeader = factories.createRepeatContainer();
            repeatHeader.inner.element(this.headerTable);
            decoration.before = repeatHeader.root;
        }

        if (this.contentTable.cells.length > 0) {
            const contentWrapper = factories.createContainer();
            contentWrapper.element(this.contentTable);
            decoration.content = contentWrapper;
        }

        if (this.footerTable.cells.length > 0) {
            const repeatFooter = factories.createRepeatContainer();
            repeatFooter.inner.element(this.footerTable);
            decoration.after = repeatFooter.root;
        }

        return decoration;
    }
}
