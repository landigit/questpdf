# questpdf-ts

A pure TypeScript fluent PDF layout engine inspired by **QuestPDF**, built on top of `pdfkit` for **Node.js** invoice, receipt, and report generation — with no native C++/Skia dependencies required.

## Features

- **QuestPDF-style Fluent API**: `Document.create`, `page`, `header`, `content`, `footer`, `background`, `foreground`, `column`, `row`, `table`, `layers`, `decoration`.
- **Two-pass layout & pagination engine**:
  - Multi-page `Table` splitting with repeating `table.header(...)` and `table.footer(...)`, `columnSpan`, `rowSpan`, auto-placement, and `extendLastCellsToTableBottom()`.
  - Multi-page `Column`, `Row` (`relativeItem`, `constantItem`, `autoItem`, `spacing`), and long multi-span `TextBlock` splitting.
  - Flow controls: `showOnce()`, `skipOnce()`, `showEntire()`, `showIf()`, `ensureSpace()`, `pageBreak()`, `section()`.
- **Rich styling**: `Colors` Material palette, `Color.fromHex()`, `PageSizes` (`A4`, `Letter`, `.landscape()`, `.portrait()`), `Unit` conversions (`Point`, `Millimetre`, `Centimetre`, `Inch`, etc.), `padding*`, `border*`, `cornerRadius*`, `background`, `lineHorizontal`/`lineVertical` (solid or dashed), `image` (`fitWidth`, `fitHeight`, `fitArea`, `fitUnproportionally`), `hyperlink`.
- **Dynamic page numbers**: `currentPageNumber()`, `totalPages()`, and section page numbers via two-pass measurement.
- **Bundled Lato typography**: Includes the Lato TTF weights (Thin through Black + Italic, licensed under SIL Open Font License 1.1 in `assets/fonts/lato/OFL.txt`) plus custom TTF/OTF registration via `FontManager.registerFont(...)`.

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
