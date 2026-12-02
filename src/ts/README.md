# questpdf-ts

A pure TypeScript fluent PDF layout engine inspired by **QuestPDF**, built on top of `pdfkit` for **Node.js** invoice, receipt, and report generation — with no native C++/Skia dependencies required.

## Features

- **QuestPDF-style Fluent API**: `Document.create`, `Document.merge`, `DocumentOperation`, `page`, `header`/`repeatingHeader`, `content`, `footer`/`repeatingFooter`, `background`/`backgroundLayer`, `foreground`/`foregroundLayer`, `column`, `row`, `table`, `layers`, `decoration`, `inlined`, `multiColumn` (with `balanceHeight` and `spacer`), and `grid`.
- **Two-pass layout & pagination engine**:
  - Multi-page `Table` splitting with repeating `table.header(...)` and `table.footer(...)`, `columnSpan`, `rowSpan`, auto-placement, and `extendLastCellsToTableBottom()`.
  - Multi-page `Column`, `Row` (`relativeItem`, `constantItem`, `autoItem`, `spacing`), `Inlined`, `MultiColumn`, `Dynamic` (`IDynamicComponent`), `Lazy`, and long multi-span `TextBlock` splitting with inline `text.element(...)`.
  - Flow controls: `showOnce()`/`showOnlyFirstOccurrence()`, `skipOnce()`/`skipFirstOccurrence()`, `showEntire()`, `showIf()`, `ensureSpace()`, `keepTogether()`/`preventPageBreak()`, `stopPaging()`, `pageBreak()`, `section()`, `sectionLink()`, `debugArea()`.
- **Transforms & Visual Styling**: `scale*`, `scaleToFit()`, `flipHorizontal()`/`flipVertical()`/`flipOver()`, `rotate()`, `rotateLayoutClockwise()`/`rotateLayoutCounterclockwise()`, `translate*`, `unconstrained()`, `zIndex()`, `svg()`/`svgPath()`, dynamic `image(ctx => ...)`/`svg(ctx => ...)`, `backgroundLinearGradient()`, `borderLinearGradient()`, `lineLinearGradient()`, `shadow()`, plus `overline()`, `wordSpacing()`, and `decorationSolid/Double/Dotted/Dashed/Wavy()`.
- **PDF Operations & Standards**: `DocumentOperation` (`takePages`, `mergeFile`/`mergeBuffer`, `overlayFile`/`underlayFile`, `addAttachment` with ZUGFeRD/Factur-X `AFRelationship`, `extendMetadata` XMP packet merging, `convertToPdfA` (`1B`/`2B`/`2U`/`3B`/`3U`), `encrypt` (RC4-40/128, AES-128/256), `decrypt`) and `Document.merge()` (`useContinuousPageNumbers()`, `useOriginalPageNumbers()`).
- **Dynamic page numbers & Typography**: `currentPageNumber()`, `totalPages()`, section page numbers, and bundled Lato TTF fonts plus custom TTF/OTF registration via `FontManager.registerFont(...)`.
- **Pure-JS Scope Note**: Skia raster/SVG document image export (`GenerateImages`, `GenerateSvg`), full PDF/UA structural accessibility validation, and native HarfBuzz BiDi/RTL glyph shaping remain out of scope without native C++ bindings.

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
