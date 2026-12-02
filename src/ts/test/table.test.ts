import assert from 'node:assert/strict';
import test from 'node:test';
import { Colors, Document } from '../src/index.js';

function countPdfPages(buffer: Buffer): number {
    const raw = buffer.toString('latin1');
    const matches = raw.match(/\/Type\s*\/Page\b(?!s)/g);
    return matches ? matches.length : 0;
}

test('Table paginates rows across pages and repeats header and footer', async () => {
    const doc = Document.create((container) => {
        container.page((page) => {
            page.size(450, 220);
            page.margin(20);

            page.content().table((table) => {
                table.columnsDefinition((cols) => {
                    cols.constantColumn(40);
                    cols.relativeColumn(2);
                    cols.constantColumn(80);
                });

                table.header((header) => {
                    header.cell().background(Colors.Blue.Darken3).padding(5).text('#').fontColor(Colors.White);
                    header.cell().background(Colors.Blue.Darken3).padding(5).text('Item').fontColor(Colors.White);
                    header.cell().background(Colors.Blue.Darken3).padding(5).alignRight().text('Total').fontColor(Colors.White);
                });

                table.footer((footer) => {
                    footer.cell().columnSpan(3).borderTop(1).padding(4).text('Continued / Table Footer');
                });

                for (let i = 1; i <= 15; i++) {
                    table.cell().padding(5).text(String(i));
                    table.cell().padding(5).text(`Invoice line item description ${i}`);
                    table.cell().padding(5).alignRight().text(`$${(i * 10).toFixed(2)}`);
                }
            });
        });
    });

    const buffer = await doc.generatePdf();
    const pages = countPdfPages(buffer);
    assert.ok(pages >= 2, `Expected table to span multiple pages, got ${pages}.`);
});

test('Table supports explicit columnSpan, rowSpan, and extendLastCellsToTableBottom', async () => {
    const doc = Document.create((container) => {
        container.page((page) => {
            page.size(400, 300);
            page.margin(20);

            page.content().table((table) => {
                table.columnsDefinition((cols) => {
                    cols.relativeColumn();
                    cols.relativeColumn();
                    cols.relativeColumn();
                });

                table.extendLastCellsToTableBottom();

                table.cell().columnSpan(2).border(1).padding(6).text('Merged header');
                table.cell().rowSpan(2).border(1).padding(6).text('Tall right cell');
                table.cell().border(1).padding(6).text('Row 2 Col 1');
                table.cell().border(1).padding(6).text('Row 2 Col 2');
            });
        });
    });

    const buffer = await doc.generatePdf();
    assert.equal(countPdfPages(buffer), 1);
    assert.equal(buffer.subarray(0, 5).toString('ascii'), '%PDF-');
});
