import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import test from 'node:test';
import { Colors, Document, FontManager, PageSizes } from '../src/index.js';

function createTestPng(width: number, height: number): Buffer {
    const crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) {
            c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        }
        crcTable[n] = c >>> 0;
    }
    const crc32 = (buf: Buffer): number => {
        let c = 0xffffffff;
        for (let i = 0; i < buf.length; i++) {
            c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
        }
        return (c ^ 0xffffffff) >>> 0;
    };
    const chunk = (type: string, data: Buffer): Buffer => {
        const typeBuf = Buffer.from(type, 'ascii');
        const lenBuf = Buffer.alloc(4);
        lenBuf.writeUInt32BE(data.length, 0);
        const crcBuf = Buffer.alloc(4);
        crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
        return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
    };

    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(width, 0);
    ihdr.writeUInt32BE(height, 4);
    ihdr[8] = 8; // bit depth
    ihdr[9] = 2; // RGB

    const rowSize = 1 + width * 3;
    const raw = Buffer.alloc(rowSize * height);
    for (let y = 0; y < height; y++) {
        const rowStart = y * rowSize;
        raw[rowStart] = 0; // filter none
        for (let x = 0; x < width; x++) {
            raw[rowStart + 1 + x * 3] = 0x19;
            raw[rowStart + 2 + x * 3] = 0x76;
            raw[rowStart + 3 + x * 3] = 0xd2;
        }
    }

    const idat = zlib.deflateSync(raw);
    return Buffer.concat([
        Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
        chunk('IHDR', ihdr),
        chunk('IDAT', idat),
        chunk('IEND', Buffer.alloc(0)),
    ]);
}

function decodePdfTextOperators(buffer: Buffer): string {
    const raw = buffer.toString('latin1');
    const parts: string[] = [];
    const tjArrayRegex = /\[(.*?)\]\s*TJ|<([0-9a-fA-F]+)>\s*Tj/g;
    for (const match of raw.matchAll(tjArrayRegex)) {
        if (match[1]) {
            const innerHex = [...match[1].matchAll(/<([0-9a-fA-F]+)>/g)]
                .map((h) => Buffer.from(h[1], 'hex').toString('latin1'))
                .join('');
            parts.push(innerHex);
        } else if (match[2]) {
            parts.push(Buffer.from(match[2], 'hex').toString('latin1'));
        }
    }
    return parts.join('');
}

test('Embeds bundled Lato TTF font by default', async () => {
    const doc = Document.create((container) => {
        container.page((page) => {
            page.size(PageSizes.A4);
            page.margin(20);
            page.content().text('Lato invoice check').bold();
        });
    });

    const buffer = await doc.generatePdf();
    const raw = buffer.toString('latin1');
    assert.ok(
        raw.includes('Lato-Bold') || raw.includes('Lato'),
        'Expected bundled Lato font to be embedded in PDF.',
    );
});

test('Two-pass rendering emits accurate page numbers, ShowOnce, SkipOnce, and repeating table headers', async () => {
    const doc = Document.create((container) => {
        container.page((page) => {
            page.size(400, 220);
            page.margin(15);
            page.defaultTextStyle((s) => s.fontFamily('Helvetica').fontSize(10));

            page.header().column((col) => {
                col.item().showOnce().text('HEADER_ONCE');
                col.item().skipOnce().text('HEADER_SKIP_ONCE');
            });

            page.content().table((table) => {
                table.columnsDefinition((cols) => {
                    cols.relativeColumn();
                    cols.constantColumn(80);
                });

                table.header((h) => {
                    h.cell().text('REPEAT_COL_HDR');
                    h.cell().alignRight().text('AMOUNT_HDR');
                });

                for (let i = 1; i <= 16; i++) {
                    table.cell().paddingVertical(4).text(`ROW_${i}`);
                    table.cell().paddingVertical(4).alignRight().text(`$${i}`);
                }
            });

            page.footer().text((t) => {
                t.span('Page ');
                t.currentPageNumber();
                t.span(' of ');
                t.totalPages();
            });
        });
    }).withSettings({ compressDocument: false });

    const buffer = await doc.generatePdf();
    const extracted = decodePdfTextOperators(buffer);

    const countOccurrences = (needle: string): number =>
        extracted.split(needle).length - 1;

    assert.equal(countOccurrences('HEADER_ONCE'), 1, 'ShowOnce header should appear once');
    assert.equal(
        countOccurrences('HEADER_SKIP_ONCE'),
        2,
        'SkipOnce header should appear on pages 2 and 3',
    );
    assert.equal(
        countOccurrences('REPEAT_COL_HDR'),
        3,
        'Table header should repeat across all 3 pages',
    );
    assert.ok(extracted.includes('Page 1 of 3'), 'Page 1 footer should report 1 of 3');
    assert.ok(extracted.includes('Page 2 of 3'), 'Page 2 footer should report 2 of 3');
    assert.ok(extracted.includes('Page 3 of 3'), 'Page 3 footer should report 3 of 3');
    for (let i = 1; i <= 16; i++) {
        assert.ok(extracted.includes(`ROW_${i}`), `Missing ROW_${i}`);
    }
});

test('Embeds PNG image with fitArea, fitWidth, and cornerRadius/dashed lines', async () => {
    const png = createTestPng(80, 40);
    const doc = Document.create((container) => {
        container.page((page) => {
            page.size(PageSizes.A4);
            page.margin(24);
            page.content().column((col) => {
                col.spacing(12);
                col.item().width(100).height(60).image(png).fitArea();
                col.item().width(100).image(png).fitWidth();
                col.item().lineHorizontal(1).lineColor(Colors.Grey.Medium).lineDashPattern([4, 2]);
                col.item()
                    .border(1, Colors.Blue.Medium)
                    .cornerRadius(6)
                    .background(Colors.Blue.Lighten5)
                    .padding(10)
                    .text('Rounded invoice box');
            });
        });
    });

    const buffer = await doc.generatePdf();
    const raw = buffer.toString('latin1');
    assert.equal(buffer.subarray(0, 5).toString('ascii'), '%PDF-');
    assert.ok(raw.includes('/Subtype /Image'), 'Expected embedded image XObject');
});

test('Empty table renders cleanly without errors', async () => {
    const doc = Document.create((container) => {
        container.page((page) => {
            page.size(PageSizes.A4);
            page.content().table((table) => {
                table.columnsDefinition((cols) => {
                    cols.relativeColumn();
                    cols.constantColumn(80);
                });
                table.header((h) => {
                    h.cell().text('Item');
                    h.cell().text('Price');
                });
            });
        });
    });

    const buffer = await doc.generatePdf();
    assert.equal(buffer.subarray(0, 5).toString('ascii'), '%PDF-');
});

test('FontManager resolves standard fallback fonts when unknown family is requested', () => {
    const resolved = FontManager.resolveFontName(['NonExistentBrandFont'], 700, true);
    assert.equal(resolved, 'Helvetica-BoldOblique');
});
