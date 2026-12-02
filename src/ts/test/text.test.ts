import assert from 'node:assert/strict';
import test from 'node:test';
import { Colors, Document, PageSizes } from '../src/index.js';

function countPdfPages(buffer: Buffer): number {
    const raw = buffer.toString('latin1');
    const matches = raw.match(/\/Type\s*\/Page\b(?!s)/g);
    return matches ? matches.length : 0;
}

test('Long multi-line text splits smoothly across multiple pages', async () => {
    const lines = Array.from({ length: 60 }, (_, i) => `Line item paragraph ${i + 1} with invoice notes.`).join('\n');

    const doc = Document.create((container) => {
        container.page((page) => {
            page.size(PageSizes.A5);
            page.margin(30);
            page.content().text(lines).fontSize(11).lineHeight(1.3);
        });
    });

    const buffer = await doc.generatePdf();
    const pages = countPdfPages(buffer);
    assert.ok(pages >= 2, `Expected multi-page split, got ${pages} page(s).`);
});

test('Rich multi-span text supports mixed styles and dynamic page numbers', async () => {
    const doc = Document.create((container) => {
        container.page((page) => {
            page.size(400, 180);
            page.margin(20);

            page.header().text((t) => {
                t.span('INVOICE ').bold().fontColor(Colors.Blue.Darken2).fontSize(14);
                t.span('#2026-01').fontColor(Colors.Grey.Darken2).fontSize(10).underline();
            });

            page.content().column((col) => {
                col.item().height(90).text('Body page 1');
                col.item().pageBreak();
                col.item().height(90).text('Body page 2');
            });

            page.footer().alignRight().text((t) => {
                t.defaultTextStyle((s) => s.fontSize(9));
                t.span('Page ');
                t.currentPageNumber().bold();
                t.span(' of ');
                t.totalPages().bold();
            });
        });
    });

    const buffer = await doc.generatePdf();
    assert.equal(countPdfPages(buffer), 2);
    assert.equal(buffer.subarray(0, 5).toString('ascii'), '%PDF-');
});

test('Text clampLines truncates overflowing lines cleanly', async () => {
    const longParagraph = Array.from({ length: 20 }, () => 'Word').join(' ') + ' ' +
        Array.from({ length: 20 }, () => 'Overflow').join(' ');

    const doc = Document.create((container) => {
        container.page((page) => {
            page.size(220, 120);
            page.margin(20);
            page.content().text(longParagraph).fontSize(12).clampLines(2);
        });
    });

    const buffer = await doc.generatePdf();
    assert.equal(countPdfPages(buffer), 1);
});
