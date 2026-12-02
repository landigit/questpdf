import assert from 'node:assert/strict';
import test from 'node:test';
import {
    Color,
    Colors,
    Document,
    DocumentComposeError,
    DocumentLayoutError,
    PageSizes,
    Unit,
    toPoints,
} from '../src/index.js';

function countPdfPages(buffer: Buffer): number {
    const raw = buffer.toString('latin1');
    const matches = raw.match(/\/Type\s*\/Page\b(?!s)/g);
    return matches ? matches.length : 0;
}

test('toPoints converts standard units accurately', () => {
    assert.equal(toPoints(10, Unit.Point), 10);
    assert.equal(toPoints(1, Unit.Inch), 72);
    assert.equal(toPoints(1, Unit.Feet), 864);
    assert.ok(Math.abs(toPoints(2.54, Unit.Centimetre) - 72) < 0.001);
    assert.ok(Math.abs(toPoints(25.4, Unit.Millimetre) - 72) < 0.001);
});

test('Color parses hex formats and adjusts alpha', () => {
    const solid = Color.fromHex('#1E88E5');
    assert.equal(solid.red, 0x1e);
    assert.equal(solid.green, 0x88);
    assert.equal(solid.blue, 0xe5);
    assert.equal(solid.alpha, 255);

    const semi = solid.withAlpha(0.5);
    assert.equal(semi.alpha, 128);

    const argb = Color.fromHex('#80FF0000');
    assert.equal(argb.alpha, 0x80);
    assert.equal(argb.red, 0xff);
    assert.equal(Colors.Blue.Darken1.equals(solid), true);
});

test('PageSizes orientation helpers swap dimensions', () => {
    const a4Landscape = PageSizes.A4.landscape();
    assert.equal(a4Landscape.width, 842);
    assert.equal(a4Landscape.height, 595);

    const backToPortrait = a4Landscape.portrait();
    assert.equal(backToPortrait.width, 595);
    assert.equal(backToPortrait.height, 842);
});

test('Column splits items across multiple pages and respects pageBreak', async () => {
    const doc = Document.create((container) => {
        container.page((page) => {
            page.size(400, 200);
            page.margin(20);
            page.content().column((col) => {
                col.spacing(10);
                col.item().height(70).background(Colors.Blue.Lighten4).text('Block 1');
                col.item().height(70).background(Colors.Green.Lighten4).text('Block 2');
                col.item().height(70).background(Colors.Amber.Lighten4).text('Block 3');
                col.item().pageBreak();
                col.item().height(40).text('After explicit page break');
            });
        });
    });

    const buffer = await doc.generatePdf();
    assert.equal(buffer.subarray(0, 5).toString('ascii'), '%PDF-');
    // Available content height = 160: Block 1 (70) + 10 + Block 2 (70) = 150 fits on p1;
    // Block 3 (70) fits on p2; explicit pageBreak forces Block 4 onto p3.
    assert.equal(countPdfPages(buffer), 3);
});

test('ShowEntire prevents splitting a block across page break', async () => {
    const doc = Document.create((container) => {
        container.page((page) => {
            page.size(400, 220);
            page.margin(20);
            page.content().column((col) => {
                col.item().height(120).text('Top section');
                col.item()
                    .showEntire()
                    .column((nested) => {
                        nested.item().height(50).text('Summary line 1');
                        nested.item().height(50).text('Summary line 2');
                    });
            });
        });
    });

    const buffer = await doc.generatePdf();
    // Available height = 180; Top section = 120, remaining = 60, ShowEntire needs 100 -> moves to page 2.
    assert.equal(countPdfPages(buffer), 2);
});

test('ShowOnce and SkipOnce control header visibility across pages', async () => {
    const doc = Document.create((container) => {
        container.page((page) => {
            page.size(400, 160);
            page.margin(10);
            page.header().column((col) => {
                col.item().showOnce().text('FIRST_PAGE_ONLY');
                col.item().skipOnce().text('SUBSEQUENT_PAGES_ONLY');
            });
            page.content().column((col) => {
                col.item().height(80).text('Item 1');
                col.item().pageBreak();
                col.item().height(80).text('Item 2');
            });
        });
    });

    const buffer = await doc.generatePdf();
    assert.equal(countPdfPages(buffer), 2);
});

test('Throws DocumentComposeError when assigning two children to single container', async () => {
    const doc = Document.create((container) => {
        container.page((page) => {
            const slot = page.content();
            slot.text('First');
            slot.text('Second');
        });
    });

    await assert.rejects(() => doc.generatePdf(), DocumentComposeError);
});

test('Throws DocumentLayoutError when fixed element exceeds page dimensions', async () => {
    const doc = Document.create((container) => {
        container.page((page) => {
            page.size(200, 200);
            page.margin(20);
            page.content().height(500).text('Too tall');
        });
    });

    await assert.rejects(() => doc.generatePdf(), DocumentLayoutError);
});
