// Core types & helpers
export { Color, type ColorInput } from './core/color.js';
export { Colors } from './core/colors.js';
export { DocumentComposeError, DocumentLayoutError } from './core/errors.js';
export { FontManager, FontWeight, type FontRegistrationOptions } from './core/fontManager.js';
export {
    AspectRatioOption,
    ContentDirection,
    DEFAULT_DOCUMENT_SETTINGS,
    type DocumentMetadata,
    type DocumentSettings,
    HorizontalAlignment,
    ImageScaling,
    TextHorizontalAlignment,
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
    Container,
    FluentContainer,
    PaddingElement,
    ConstrainedElement,
    AlignmentElement,
    ExtendElement,
    StyledBoxElement,
    DefaultTextStyleElement,
    ShowOnceElement,
    SkipOnceElement,
    ShowEntireElement,
    ShowIfElement,
    EnsureSpaceElement,
    PageBreakElement,
    HyperlinkElement,
    SectionElement,
    RepeatContentElement,
    TableCellElement,
} from './elements/containers.js';
export {
    BaseContainer,
    Element,
    Empty,
    type IColumnDescriptor,
    type IComponent,
    type IContainer,
    type IDecorationDescriptor,
    type IImageDescriptor,
    type ILayersDescriptor,
    type ILineDescriptor,
    type IRowDescriptor,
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
export { PageComponent, PageDescriptor } from './elements/page.js';

// Document entry point & helpers
export { Document } from './fluent/document.js';
export { DocumentGenerator, type IDocument, type IDocumentContainer } from './drawing/generator.js';
export { Placeholders } from './helpers/placeholders.js';
