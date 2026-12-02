import type { ColorInput } from '../core/color.js';
import {
    type AspectRatioOption,
    type BoxShadowStyle,
    ContentDirection,
    type ImageCompressionQuality,
    type ImageScaling,
    TextInjectedElementAlignment,
} from '../core/metadata.js';
import type { IPageContext, PageElementLocation } from '../core/pageContext.js';
import { Size } from '../core/size.js';
import { SpacePlan, SpacePlanType } from '../core/spacePlan.js';
import { TextStyle } from '../core/textStyle.js';
import { Unit } from '../core/unit.js';
import type { IDrawingCanvas } from '../drawing/canvas.js';

export interface IStateful {
    resetState(hardReset?: boolean): void;
    getState?(): unknown;
    setState?(state: unknown): void;
}

export interface IPageContextAware {
    pageContext: IPageContext;
}

export interface IContentDirectionAware {
    contentDirection?: ContentDirection;
}

export interface ITextStyleAware {
    inheritedTextStyle: TextStyle;
}

export interface IComponent {
    compose(container: IContainer): void;
}

export interface DynamicContext {
    pageNumber: number;
    totalPages: number;
    availableSize: Size;
    contentDirection: ContentDirection;
    textStyle: TextStyle;
    createElement(handler: (container: IContainer) => void): Element;
    getContentPosition(id: string, pageNumber?: number): PageElementLocation | undefined;
    getContentPositions(id?: string): readonly PageElementLocation[];
}

export interface DynamicComponentComposeResult {
    content: Element;
    hasMoreContent: boolean;
}

export interface IDynamicComponent<TState = unknown> {
    state: TState;
    compose(context: DynamicContext): DynamicComponentComposeResult;
}

export interface DynamicImageContext {
    availableSize: Size;
    pageNumber: number;
    totalPages: number;
}

export function isStateful(obj: unknown): obj is IStateful {
    return typeof obj === 'object' && obj !== null && typeof (obj as IStateful).resetState === 'function';
}

export function isPageContextAware(obj: unknown): obj is IPageContextAware {
    return typeof obj === 'object' && obj !== null && 'pageContext' in obj;
}

export function isContentDirectionAware(obj: unknown): obj is IContentDirectionAware {
    return typeof obj === 'object' && obj !== null && 'contentDirection' in obj;
}

export function isTextStyleAware(obj: unknown): obj is ITextStyleAware {
    return typeof obj === 'object' && obj !== null && 'inheritedTextStyle' in obj;
}

export abstract class Element {
    canvas!: IDrawingCanvas;

    getChildren(): readonly Element[] {
        return [];
    }

    abstract measure(availableSpace: Size): SpacePlan;
    abstract draw(availableSpace: Size): void;
}

export class Empty extends Element {
    static readonly instance = new Empty();

    private constructor() {
        super();
    }

    measure(availableSpace: Size): SpacePlan {
        return availableSpace.isNegative()
            ? SpacePlan.wrap('The available space is negative.')
            : SpacePlan.fullRender(Size.Zero);
    }

    draw(_availableSpace: Size): void {}
}

export function isEmptyElement(element: Element | null | undefined): boolean {
    if (!element) {
        return true;
    }
    return element.measure(Size.Zero).type === SpacePlanType.Empty;
}

export abstract class BaseContainer extends Element {
    child: Element = Empty.instance;

    override getChildren(): readonly Element[] {
        return [this.child];
    }

    override measure(availableSpace: Size): SpacePlan {
        const measurement = this.child.measure(availableSpace);
        if (measurement.type === SpacePlanType.Wrap) {
            return SpacePlan.wrap(measurement.wrapReason ?? 'Forwarded from child.');
        }
        return measurement;
    }

    override draw(availableSpace: Size): void {
        this.child.draw(availableSpace);
    }
}

export interface ShowIfContext {
    pageNumber: number;
    totalPages: number | null;
}

export type PageNumberFormatter = (pageNumber: number | null) => string;

export interface ITextSpanDescriptor {
    style(styleOrUpdater: TextStyle | ((style: TextStyle) => TextStyle)): this;
    fallback(styleOrUpdater?: TextStyle | ((style: TextStyle) => TextStyle)): this;
    fontColor(color: ColorInput): this;
    backgroundColor(color: ColorInput): this;
    fontFamily(...families: string[]): this;
    fontSize(value: number): this;
    lineHeight(factor: number): this;
    letterSpacing(value: number): this;
    wordSpacing(value: number): this;
    italic(value?: boolean): this;
    breakAnywhere(value?: boolean): this;
    wrapAnywhere(value?: boolean): this;
    underline(value?: boolean): this;
    strikethrough(value?: boolean): this;
    overline(value?: boolean): this;
    decorationSolid(): this;
    decorationDouble(): this;
    decorationDotted(): this;
    decorationDashed(): this;
    decorationWavy(): this;
    decorationColor(color: ColorInput): this;
    decorationThickness(factor: number): this;
    bold(): this;
    semiBold(): this;
    medium(): this;
    light(): this;
    thin(): this;
    extraLight(): this;
    extraBold(): this;
    black(): this;
    extraBlack(): this;
    normalWeight(): this;
    subscript(): this;
    superscript(): this;
    normalPosition(): this;
    directionAuto(): this;
    directionFromLeftToRight(): this;
    directionFromRightToLeft(): this;
    enableFontFeature(featureName: string): this;
    disableFontFeature(featureName: string): this;
    hyperlink(url: string): this;
}

export interface ITextPageNumberDescriptor extends ITextSpanDescriptor {
    format(formatter: PageNumberFormatter): this;
}

export interface ITextBlockDescriptor extends ITextSpanDescriptor {
    alignLeft(): this;
    alignCenter(): this;
    alignRight(): this;
    justify(): this;
    alignStart(): this;
    alignEnd(): this;
    clampLines(maxLines: number, ellipsis?: string): this;
    paragraphSpacing(value: number, unit?: Unit): this;
    paragraphFirstLineIndentation(value: number, unit?: Unit): this;
}

export interface ITextDescriptor {
    defaultTextStyle(styleOrUpdater: TextStyle | ((style: TextStyle) => TextStyle)): void;
    alignLeft(): void;
    alignCenter(): void;
    alignRight(): void;
    justify(): void;
    alignStart(): void;
    alignEnd(): void;
    clampLines(maxLines: number, ellipsis?: string): void;
    paragraphSpacing(value: number, unit?: Unit): void;
    paragraphFirstLineIndentation(value: number, unit?: Unit): void;
    span(text: string | number | null | undefined): ITextSpanDescriptor;
    line(text?: string | number | null): ITextSpanDescriptor;
    emptyLine(): ITextSpanDescriptor;
    hyperlink(text: string, url: string): ITextSpanDescriptor;
    element(handler: (container: IContainer) => void, alignment?: TextInjectedElementAlignment): void;
    currentPageNumber(): ITextPageNumberDescriptor;
    totalPages(): ITextPageNumberDescriptor;
    beginPageNumberOfSection(sectionName: string): ITextPageNumberDescriptor;
    endPageNumberOfSection(sectionName: string): ITextPageNumberDescriptor;
    pageNumberWithinSection(sectionName: string): ITextPageNumberDescriptor;
}

export interface IDynamicImageDescriptor {
    useOriginalImage(value?: boolean): this;
    withRasterDpi(dpi: number): this;
    withCompressionQuality(quality: ImageCompressionQuality): this;
}

export interface IImageDescriptor extends IDynamicImageDescriptor {
    fitWidth(): this;
    fitHeight(): this;
    fitArea(): this;
    fitUnproportionally(): this;
}

export interface ISvgDescriptor {
    fitWidth(): this;
    fitHeight(): this;
    fitArea(): this;
    fitUnproportionally(): this;
}

export interface ILineDescriptor {
    lineColor(color: ColorInput): this;
    lineDashPattern(pattern: number[]): this;
    lineLinearGradient(colors: ColorInput[]): this;
}

export interface IColumnDescriptor {
    spacing(value: number, unit?: Unit): void;
    item(): IContainer;
}

export interface IRowDescriptor {
    spacing(value: number, unit?: Unit): void;
    relativeItem(size?: number): IContainer;
    constantItem(size: number, unit?: Unit): IContainer;
    autoItem(): IContainer;
}

export interface ITableColumnsDefinitionDescriptor {
    constantColumn(width: number, unit?: Unit): void;
    relativeColumn(width?: number): void;
}

export interface ITableCellDescriptor {
    cell(): ITableCellContainer;
}

export interface ITableDescriptor {
    columnsDefinition(handler: (columns: ITableColumnsDefinitionDescriptor) => void): void;
    extendLastCellsToTableBottom(): void;
    header(handler: (header: ITableCellDescriptor) => void): void;
    footer(handler: (footer: ITableCellDescriptor) => void): void;
    cell(): ITableCellContainer;
}

export interface IDecorationDescriptor {
    before(): IContainer;
    content(): IContainer;
    after(): IContainer;
}

export interface ILayersDescriptor {
    layer(): IContainer;
    primaryLayer(): IContainer;
}

export interface IInlinedDescriptor {
    spacing(value: number, unit?: Unit): void;
    horizontalSpacing(value: number, unit?: Unit): void;
    verticalSpacing(value: number, unit?: Unit): void;
    alignLeft(): void;
    alignCenter(): void;
    alignRight(): void;
    alignJustify(): void;
    alignSpaceAround(): void;
    baselineTop(): void;
    baselineMiddle(): void;
    baselineBottom(): void;
    item(): IContainer;
}

export interface IMultiColumnDescriptor {
    columns(value?: number): void;
    spacing(value: number, unit?: Unit): void;
    balanceHeight(value?: boolean): void;
    spacer(): IContainer;
    content(): IContainer;
}

export interface IGridDescriptor {
    columns(value?: number): void;
    spacing(value: number, unit?: Unit): void;
    horizontalSpacing(value: number, unit?: Unit): void;
    verticalSpacing(value: number, unit?: Unit): void;
    alignLeft(): void;
    alignCenter(): void;
    alignRight(): void;
    item(columns?: number): IContainer;
}

export interface IContainer {
    // Structural
    element(child: Element): Element;
    compose(handler: (container: IContainer) => void): void;
    component(component: IComponent): void;
    style(handler: (container: IContainer) => IContainer): IContainer;
    styleIf(condition: boolean, handler: (container: IContainer) => IContainer): IContainer;

    // Padding
    padding(value: number, unit?: Unit): IContainer;
    paddingHorizontal(value: number, unit?: Unit): IContainer;
    paddingVertical(value: number, unit?: Unit): IContainer;
    paddingTop(value: number, unit?: Unit): IContainer;
    paddingBottom(value: number, unit?: Unit): IContainer;
    paddingLeft(value: number, unit?: Unit): IContainer;
    paddingRight(value: number, unit?: Unit): IContainer;

    // Borders, Background, Corner Radius, Gradients, Shadows
    background(color: ColorInput): IContainer;
    backgroundLinearGradient(angle: number, colors: ColorInput[]): IContainer;
    border(value: number, unit?: Unit): IContainer;
    border(all: number, color: ColorInput): IContainer;
    borderVertical(value: number, unit?: Unit): IContainer;
    borderHorizontal(value: number, unit?: Unit): IContainer;
    borderTop(value: number, unit?: Unit): IContainer;
    borderBottom(value: number, unit?: Unit): IContainer;
    borderLeft(value: number, unit?: Unit): IContainer;
    borderRight(value: number, unit?: Unit): IContainer;
    borderColor(color: ColorInput): IContainer;
    borderLinearGradient(angle: number, colors: ColorInput[]): IContainer;
    borderAlignmentInside(): IContainer;
    borderAlignmentMiddle(): IContainer;
    borderAlignmentOutside(): IContainer;
    cornerRadius(value: number, unit?: Unit): IContainer;
    cornerRadiusTopLeft(value: number, unit?: Unit): IContainer;
    cornerRadiusTopRight(value: number, unit?: Unit): IContainer;
    cornerRadiusBottomLeft(value: number, unit?: Unit): IContainer;
    cornerRadiusBottomRight(value: number, unit?: Unit): IContainer;
    shadow(style: BoxShadowStyle): IContainer;

    // Constraints & Sizing & Transforms
    width(value: number, unit?: Unit): IContainer;
    minWidth(value: number, unit?: Unit): IContainer;
    maxWidth(value: number, unit?: Unit): IContainer;
    height(value: number, unit?: Unit): IContainer;
    minHeight(value: number, unit?: Unit): IContainer;
    maxHeight(value: number, unit?: Unit): IContainer;
    extend(): IContainer;
    extendHorizontal(): IContainer;
    extendVertical(): IContainer;
    shrink(): IContainer;
    shrinkVertical(): IContainer;
    shrinkHorizontal(): IContainer;
    box(): IContainer;
    minimalBox(): IContainer;
    unconstrained(): IContainer;
    aspectRatio(ratio: number, option?: AspectRatioOption): IContainer;
    scale(factor: number): IContainer;
    scaleHorizontal(factor: number): IContainer;
    scaleVertical(factor: number): IContainer;
    scaleToFit(): IContainer;
    flipHorizontal(): IContainer;
    flipVertical(): IContainer;
    flipOver(): IContainer;
    rotate(angle: number): IContainer;
    rotateLayoutClockwise(): IContainer;
    rotateLayoutCounterclockwise(): IContainer;
    rotateRight(): IContainer;
    rotateLeft(): IContainer;
    translate(x: number, y: number, unit?: Unit): IContainer;
    translateX(value: number, unit?: Unit): IContainer;
    translateY(value: number, unit?: Unit): IContainer;
    offsetX(value: number, unit?: Unit): IContainer;
    offsetY(value: number, unit?: Unit): IContainer;
    zIndex(depth: number): IContainer;
    container(): IContainer;

    // Alignment
    alignLeft(): IContainer;
    alignCenter(): IContainer;
    alignRight(): IContainer;
    alignTop(): IContainer;
    alignMiddle(): IContainer;
    alignBottom(): IContainer;

    // Text Style & Flow Controls
    defaultTextStyle(styleOrUpdater: TextStyle | ((style: TextStyle) => TextStyle)): IContainer;
    showOnce(): IContainer;
    showOnlyFirstOccurrence(): IContainer;
    skipOnce(): IContainer;
    skipFirstOccurrence(): IContainer;
    showEntire(): IContainer;
    showIf(conditionOrPredicate: boolean | ((context: ShowIfContext) => boolean)): IContainer;
    ensureSpace(minHeight?: number, unit?: Unit): IContainer;
    preventPageBreak(): IContainer;
    keepTogether(): IContainer;
    stopPaging(): IContainer;
    repeat(): IContainer;
    pageBreak(): void;
    externalLink(url: string): IContainer;
    hyperlink(url: string): IContainer;
    location(name: string): IContainer;
    section(name: string): IContainer;
    internalLink(name: string): IContainer;
    sectionLink(sectionName: string): IContainer;
    contentFromLeftToRight(): IContainer;
    contentFromRightToLeft(): IContainer;
    lazy(handler: (container: IContainer) => void): void;
    lazyWithCache(handler: (container: IContainer) => void): void;
    dynamic<TState = unknown>(component: IDynamicComponent<TState>): void;
    captureContentPosition(id: string): IContainer;
    debugArea(text?: string, color?: ColorInput): IContainer;
    debugPointer(label: string): IContainer;

    // Semantic PDF/UA Tagging
    semanticIgnore(): IContainer;
    semanticArticle(): IContainer;
    semanticSection(): IContainer;
    semanticDivision(): IContainer;
    semanticBlockQuotation(): IContainer;
    semanticCaption(): IContainer;
    semanticIndex(): IContainer;
    semanticLanguage(language: string): IContainer;
    semanticTableOfContents(): IContainer;
    semanticTableOfContentsItem(): IContainer;
    semanticHeading1(): IContainer;
    semanticHeading2(): IContainer;
    semanticHeading3(): IContainer;
    semanticHeading4(): IContainer;
    semanticHeading5(): IContainer;
    semanticHeading6(): IContainer;
    semanticHeader1(): IContainer;
    semanticHeader2(): IContainer;
    semanticHeader3(): IContainer;
    semanticHeader4(): IContainer;
    semanticHeader5(): IContainer;
    semanticHeader6(): IContainer;
    semanticParagraph(): IContainer;
    semanticList(): IContainer;
    semanticListItem(): IContainer;
    semanticListLabel(): IContainer;
    semanticListItemBody(): IContainer;
    semanticTable(): IContainer;
    semanticSpan(alternativeText?: string): IContainer;
    semanticQuote(): IContainer;
    semanticCode(): IContainer;
    semanticLink(alternativeText: string): IContainer;
    semanticFigure(alternativeText: string): IContainer;
    semanticImage(alternativeText: string): IContainer;
    semanticFormula(alternativeText: string): IContainer;

    // Leaf & Composite Content
    text(text: string | number | null | undefined): ITextBlockDescriptor;
    text(text: string | number | null | undefined, style: TextStyle): void;
    text(handler: (descriptor: ITextDescriptor) => void): void;
    image(source: Buffer | string): IImageDescriptor;
    image(source: Buffer | string, scaling: ImageScaling): void;
    image(source: (context: DynamicImageContext) => Buffer | string): IDynamicImageDescriptor;
    svg(svgContentOrPath: string): ISvgDescriptor;
    svg(source: (context: DynamicImageContext) => string): void;
    svgPath(pathData: string, fillColor?: ColorInput): void;
    lineHorizontal(thickness: number, unit?: Unit): ILineDescriptor;
    lineVertical(thickness: number, unit?: Unit): ILineDescriptor;
    placeholder(text?: string): void;

    stack(handler: (column: IColumnDescriptor) => void): void;
    column(handler: (column: IColumnDescriptor) => void): void;
    row(handler: (row: IRowDescriptor) => void): void;
    table(handler: (table: ITableDescriptor) => void): void;
    decoration(handler: (decoration: IDecorationDescriptor) => void): void;
    layers(handler: (layers: ILayersDescriptor) => void): void;
    inlined(handler: (inlined: IInlinedDescriptor) => void): void;
    multiColumn(handler: (multiColumn: IMultiColumnDescriptor) => void): void;
    grid(handler: (grid: IGridDescriptor) => void): void;
}

export interface ITableCellContainer extends IContainer {
    column(value: number): ITableCellContainer;
    column(handler: (column: IColumnDescriptor) => void): void;
    columnSpan(value: number): ITableCellContainer;
    row(value: number): ITableCellContainer;
    row(handler: (row: IRowDescriptor) => void): void;
    rowSpan(value: number): ITableCellContainer;
    asSemanticHorizontalHeader(): ITableCellContainer;
    semanticHorizontalHeader(): ITableCellContainer;
}

export enum RowItemType {
    Auto = 'Auto',
    Constant = 'Constant',
    Relative = 'Relative',
}

export interface IRowItemElement extends BaseContainer, IContainer {
    isRendered: boolean;
    computedWidth: number;
    rowItemType: RowItemType;
    rowItemSize: number;
}

export interface ILayerElement extends BaseContainer, IContainer {
    isPrimary: boolean;
    zIndexDepth: number;
}

export interface ITableCellElement extends BaseContainer, ITableCellContainer {
    rowIndex: number;
    rowSpanCount: number;
    columnIndex: number;
    columnSpanCount: number;
    zIndexValue: number;
    isFullyRendered: boolean;
    isSemanticHeader: boolean;
}

export interface ElementFactories {
    createContainer(): BaseContainer & IContainer;
    createRepeatContainer(): { root: BaseContainer; inner: BaseContainer & IContainer };
    createRowItem(type: RowItemType, size: number): IRowItemElement;
    createLayer(isPrimary: boolean): ILayerElement;
    createTableCell(): ITableCellElement;
}

let registeredFactories: ElementFactories | null = null;

export function registerElementFactories(factories: ElementFactories): void {
    registeredFactories = factories;
}

export function getElementFactories(): ElementFactories {
    if (!registeredFactories) {
        throw new Error('Element factories have not been registered. Import questpdf-ts entry point first.');
    }
    return registeredFactories;
}

export function visitChildren(element: Element | null | undefined, action: (el: Element) => void): void {
    if (!element) {
        return;
    }
    action(element);
    for (const child of element.getChildren()) {
        visitChildren(child, action);
    }
}

export function injectDependencies(
    root: Element,
    pageContext: IPageContext,
    canvas: IDrawingCanvas,
): void {
    visitChildren(root, (el) => {
        el.canvas = canvas;
        if (isPageContextAware(el)) {
            el.pageContext = pageContext;
        }
    });
}

export function resetAllStates(root: Element, hardReset: boolean): void {
    visitChildren(root, (el) => {
        if (isStateful(el)) {
            el.resetState(hardReset);
        }
    });
}

export function captureStates(root: Element): Map<IStateful, unknown> {
    const snapshot = new Map<IStateful, unknown>();
    visitChildren(root, (el) => {
        if (isStateful(el) && el.getState) {
            snapshot.set(el, el.getState());
        }
    });
    return snapshot;
}

export function restoreStates(snapshot: Map<IStateful, unknown>): void {
    for (const [el, state] of snapshot) {
        el.setState?.(state);
    }
}

export function applyInheritedTextStyle(root: Element, parentStyle: TextStyle): void {
    if (isTextStyleAware(root)) {
        const merged = root.inheritedTextStyle.applyFallback(parentStyle);
        root.inheritedTextStyle = merged;
        for (const child of root.getChildren()) {
            applyInheritedTextStyle(child, merged);
        }
        return;
    }

    for (const child of root.getChildren()) {
        applyInheritedTextStyle(child, parentStyle);
    }
}

export function applyContentDirection(root: Element, direction: ContentDirection): void {
    let activeDirection = direction;
    if (isContentDirectionAware(root)) {
        if (root.contentDirection !== undefined) {
            activeDirection = root.contentDirection;
        } else {
            root.contentDirection = activeDirection;
        }
    }

    for (const child of root.getChildren()) {
        applyContentDirection(child, activeDirection);
    }
}
