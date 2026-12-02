# questpdf-ts

A TypeScript fluent PDF, raster image, and vector SVG layout engine inspired by **QuestPDF** — built on top of `pdfkit`, `@cantoo/pdf-lib`, `@napi-rs/canvas`, `pdfjs-dist`, and `bidi-js`.

## Features

- **Layout, Flow & Diagnostics**: `Page`, `Column`/`Stack`, `Row`, `Table`, `Decoration`, `Layers` (`zIndex`), `Inlined`, `MultiColumn` (`balanceHeight`, `spacer`), `Grid`, `showOnce()`, `skipOnce()`, `showEntire()`, `showIf()`, `ensureSpace()`, `keepTogether()`/`preventPageBreak()`, `stopPaging()`, `pageBreak()`, `section()`, `sectionLink()`, `debugArea()`, `debugPointer()`, `captureContentPosition()`, `lazy()`, `lazyWithCache()`, and `dynamic()` (`IDynamicComponent`).
- **Transforms, Styling, Media & Accessibility**: `scale*`, `scaleToFit()`, `flip*`, `rotate()`, `rotateLayoutClockwise()`/`Counterclockwise()`, `translate*`/`offset*`, `shrink*`, `unconstrained()`, `zIndex()`, `svg()`/`svgPath()`, dynamic `image(ctx => ...)`/`svg(ctx => ...)`, `backgroundLinearGradient()`, `borderLinearGradient()`, `lineLinearGradient()`, Skia Gaussian-blur `shadow()`, raster image resampling/compression (`withRasterDpi()`, `withCompressionQuality()`, `useOriginalImage()`), `semanticHeading1`..`6`/`Paragraph`/`List`/`Table`/`Figure`/`Ignore`, `FontFeatures` (OpenType tags), Unicode BiDi/RTL reordering (`bidi-js`), `overline()`, `wordSpacing()`, and `decorationSolid/Double/Dotted/Dashed/Wavy()`.
- **Multi-Format Export, Merging & Fonts**: `generatePdf()`, `Document.merge()`, `generatePdfAndShow()`, `generateImages()` (PNG, JPEG, WEBP via `pdfjs-dist` + `@napi-rs/canvas`), `generateSvg()` (vector SVG via Skia `SVGCanvas`), `DocumentOperation` (`takePages`, `merge*`, `overlay*`/`underlay*`, `addAttachment`, `extendMetadata` XMP/ZUGFeRD, `convertToPdfA`, `encrypt`, `decrypt`), bundled Lato + OS system font discovery (`Settings.useSystemFonts`, `FontManager.getSystemFonts()`, `registerFontFromFile()`), and gradient `Placeholders`.
- **Companion Scope Note**: QuestPDF Companion live hot-reload IPC (`ShowInCompanion`) requires the external Companion desktop app binary and is omitted.

## Installation

```bash
npm install
npm run build
```

## Quick Invoice Example

```ts
import { Colors, Document, PageSizes, Unit } from 'questpdf-ts';

const doc = Document.create((container) => {
    container.page((page) => {
        page.size(PageSizes.A4);
        page.margin(1.5, Unit.Centimetre);
        page.defaultTextStyle((s) => s.fontSize(10));

        page.header()
            .paddingBottom(10)
            .borderBottom(1.5)
            .borderColor(Colors.Blue.Darken3)
            .row((row) => {
                row.relativeItem().text('ACME Corp').fontSize(18).bold();
                row.autoItem().alignRight().text('INVOICE #2026-001').bold();
            });

        page.content()
            .paddingVertical(16)
            .table((table) => {
                table.columnsDefinition((cols) => {
                    cols.relativeColumn(3);
                    cols.constantColumn(60);
                    cols.constantColumn(90);
                });

                table.header((h) => {
                    h.cell().background(Colors.Blue.Darken3).padding(6).text('Item').fontColor(Colors.White);
                    h.cell().background(Colors.Blue.Darken3).padding(6).alignRight().text('Qty').fontColor(Colors.White);
                    h.cell().background(Colors.Blue.Darken3).padding(6).alignRight().text('Total').fontColor(Colors.White);
                });

                table.cell().padding(6).text('Consulting Services');
                table.cell().padding(6).alignRight().text('10');
                table.cell().padding(6).alignRight().text('$1,500.00');
            });

        page.footer()
            .alignRight()
            .text((t) => {
                t.span('Page ');
                t.currentPageNumber();
                t.span(' of ');
                t.totalPages();
            });
    });
});

// Output to file or Buffer
await doc.generatePdf('invoice.pdf');
const buffer = await doc.generatePdf();
```

See [examples/invoice.ts](examples/invoice.ts) for a complete multi-page invoice template with billing cards, taxes, discounts, and payment terms.

## Scripts

```bash
npm run build            # Compile dist/ library and .d.ts types
npm test                 # Run unit & invoice PDF tests
npm run example:invoice  # Generate sample-invoice.pdf in src/ts/
```

## Licensing Note

- The TypeScript engine code in `src/ts` is provided under the MIT license (see `package.json`), inspired by QuestPDF's API design.
- Bundled Lato fonts under `assets/fonts/lato/` are licensed under the SIL Open Font License 1.1 (`OFL.txt`).
