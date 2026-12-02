import { DocumentLayoutError } from '../core/errors.js';
import {
    ContentDirection,
    DEFAULT_DOCUMENT_SETTINGS,
    type DocumentMetadata,
    type DocumentSettings,
} from '../core/metadata.js';
import { PageContext } from '../core/pageContext.js';
import { Size } from '../core/size.js';
import { SpacePlanType } from '../core/spacePlan.js';
import { TextStyle } from '../core/textStyle.js';
import { Container } from '../elements/containers.js';
import {
    type IComponent,
    applyContentDirection,
    applyInheritedTextStyle,
    injectDependencies,
    resetAllStates,
} from '../elements/element.js';
import { PageComponent, PageDescriptor } from '../elements/page.js';
import type { IDocumentCanvas } from './canvas.js';
import { MeasureDocumentCanvas, PdfDocumentCanvas } from './pdfCanvas.js';

export interface IDocumentContainer {
    page(handler: (page: PageDescriptor) => void): IDocumentContainer;
}

export interface IDocument {
    getMetadata(): DocumentMetadata;
    getSettings(): DocumentSettings;
    compose(container: IDocumentContainer): void;
}

export class DocumentContainer implements IDocumentContainer {
    readonly pages: IComponent[] = [];

    page(handler: (page: PageDescriptor) => void): IDocumentContainer {
        const descriptor = new PageDescriptor();
        handler(descriptor);
        this.pages.push(descriptor.page);
        return this;
    }

    compose(): Container {
        const container = new Container();
        const pages = this.pages.length > 0 ? this.pages : [new PageComponent()];

        if (pages.length === 1) {
            container.component(pages[0]);
            return container;
        }

        container.column((col) => {
            pages.forEach((p, idx) => {
                if (idx > 0) {
                    col.item().pageBreak();
                }
                col.item().component(p);
            });
        });

        return container;
    }
}

const DEFAULT_PAGE_LIMIT = 10_000;

export class DocumentGenerator {
    static renderToStream(document: IDocument, outputStream: NodeJS.WritableStream): void {
        const metadata = document.getMetadata();
        const settings = { ...DEFAULT_DOCUMENT_SETTINGS, ...document.getSettings() };

        const container = new DocumentContainer();
        document.compose(container);
        const content = container.compose();

        applyInheritedTextStyle(content, TextStyle.Default);
        applyContentDirection(content, settings.contentDirection ?? ContentDirection.LeftToRight);

        const pageContext = new PageContext();

        // Pass 1: measure & paginate to discover total pages and section page numbers.
        const measureCanvas = new MeasureDocumentCanvas();
        measureCanvas.beginDocument();
        try {
            this.renderPass(pageContext, measureCanvas, content);
        } finally {
            measureCanvas.endDocument();
        }

        pageContext.proceedToNextRenderingPhase();

        // Pass 2: render final PDF output.
        const pdfCanvas = new PdfDocumentCanvas(outputStream, metadata, settings);
        pdfCanvas.beginDocument();
        try {
            this.renderPass(pageContext, pdfCanvas, content);
        } finally {
            pdfCanvas.endDocument();
        }
    }

    private static renderPass(
        pageContext: PageContext,
        canvas: IDocumentCanvas,
        content: Container,
    ): void {
        injectDependencies(content, pageContext, canvas.drawingCanvas);
        resetAllStates(content, true);

        while (true) {
            pageContext.incrementPageNumber();
            if (pageContext.currentPage > DEFAULT_PAGE_LIMIT) {
                throw new DocumentLayoutError(
                    `Document exceeded ${DEFAULT_PAGE_LIMIT} pages. Check for an infinite pagination loop or conflicting constraints.`,
                );
            }

            pageContext.currentPageSize = null;
            const spacePlan = content.measure(Size.Max);

            if (spacePlan.type === SpacePlanType.Wrap) {
                pageContext.decrementPageNumber();
                const reason = spacePlan.wrapReason ? ` Reason: ${spacePlan.wrapReason}` : '';
                throw new DocumentLayoutError(
                    `The provided document content contains conflicting size constraints on page ${pageContext.currentPage + 1}.${reason}`,
                );
            }

            const pageSize = spacePlan.toSize();
            pageContext.currentPageSize = pageSize;
            canvas.beginPage(pageSize);
            content.draw(pageSize);
            canvas.endPage();

            if (spacePlan.type === SpacePlanType.FullRender) {
                break;
            }
        }
    }
}
