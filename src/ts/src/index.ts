// Core types & helpers
export { Color, type ColorInput } from './core/color.js';
export { Colors } from './core/colors.js';
export { DocumentComposeError, DocumentLayoutError } from './core/errors.js';
export { FontManager, FontWeight, type FontRegistrationOptions } from './core/fontManager.js';
export {
    AspectRatioOption,
    type BoxShadowStyle,
    ContentDirection,
    DEFAULT_DOCUMENT_SETTINGS,
    type DocumentMetadata,
    type DocumentSettings,
    HorizontalAlignment,
    ImageScaling,
    InlinedAlignment,
    PDFA_Conformance,
    PDFUA_Conformance,
    TextDecorationStyle,
    TextHorizontalAlignment,
    TextInjectedElementAlignment,
    VerticalAlignment,
} from './core/metadata.js';
export type { DocumentLocation, IPageContext } from './core/pageContext.js';
export { PageSize, PageSizes } from './core/pageSizes.js';
export { Position, SIZE_EPSILON, SIZE_INFINITY, Size } from './core/size.js';
export { SpacePlan, SpacePlanType } from './core/spacePlan.js';
export {
    FontPosition,
    type ResolvedTextStyle,
    TextDirection,
    TextStyle,
    type TextStyleValues,
} from './core/textStyle.js';
export { Unit, toPoints } from './core/unit.js';

// Elements & Fluent interfaces
export {
    AlignmentElement,
    ConstrainedElement,
    Container,
    DebugAreaElement,
    DefaultTextStyleElement,
    DynamicHostElement,
    EnsureSpaceElement,
    ExtendElement,
    FluentContainer,
    HyperlinkElement,
    KeepTogetherElement,
    LazyElement,
    OffsetElement,
    PaddingElement,
    PageBreakElement,
    RepeatContentElement,
    RotateElement,
    RotateLayoutElement,
    ScaleElement,
    ScaleToFitElement,
    SectionElement,
    SectionLinkElement,
    ShowEntireElement,
    ShowIfElement,
    ShowOnceElement,
    ShrinkElement,
    SkipOnceElement,
    StopPagingElement,
    StyledBoxElement,
    TableCellElement,
    UnconstrainedElement,
    ZIndexElement,
} from './elements/containers.js';
export {
    BaseContainer,
    type DynamicComponentComposeResult,
    type DynamicContext,
    type DynamicImageContext,
    Element,
    Empty,
    type IColumnDescriptor,
    type IComponent,
    type IContainer,
    type IDecorationDescriptor,
    type IDynamicComponent,
    type IGridDescriptor,
    type IImageDescriptor,
    type IInlinedDescriptor,
    type ILayersDescriptor,
    type ILineDescriptor,
    type IMultiColumnDescriptor,
    type IRowDescriptor,
    type ISvgDescriptor,
    type ITableCellContainer,
    type ITableCellDescriptor,
    type ITableColumnsDefinitionDescriptor,
    type ITableDescriptor,
    type ITextBlockDescriptor,
    type ITextDescriptor,
    type ITextPageNumberDescriptor,
    type ITextSpanDescriptor,
    type PageNumberFormatter,
    type ShowIfContext,
} from './elements/element.js';
export { GridAlignment, InlinedElement, MultiColumnElement } from './elements/layout.js';
export { PageComponent, PageDescriptor } from './elements/page.js';

// Document entry point, merging, operations & helpers
export { Document, MergedDocument } from './fluent/document.js';
export {
    type DocumentAttachment,
    DocumentAttachmentRelationship,
    DocumentOperation,
    type DocumentOperationEncryptionOptions,
} from './fluent/documentOperation.js';
export { DocumentGenerator, type IDocument, type IDocumentContainer } from './drawing/generator.js';
export { Placeholders } from './helpers/placeholders.js';
