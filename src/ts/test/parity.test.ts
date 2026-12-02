import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import zlib from 'node:zlib';
import { PDFDocument } from '@cantoo/pdf-lib';
import {
    AspectRatioOption,
    Colors,
    Document,
    DocumentComposeError,
    DocumentLayoutError,
    FontFeatures,
    FontManager,
    Fonts,
    ImageCompressionQuality,
    ImageFormat,
    ImageScaling,
    PageSizes,
    type PageElementLocation,
    Placeholders,
    Settings,
    TextStyle,
} from '../src/index.js';

function decodePdfContentStreams(buffer: Buffer): string {
    const raw = buffer.toString('latin1');
    const parts: string[] = [];
    const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
    for (const match of raw.matchAll(streamRegex)) {
        const chunk = Buffer.from(match[1], 'latin1');
        try {
            parts.push(zlib.inflateSync(chunk).toString('latin1'));
        } catch {
            parts.push(chunk.toString('latin1'));
        }
    }
    return parts.join('\n');
}

test('semantic tags emit PDF StructTreeRoot, role tags, TH/TD cells, and Artifact markings', async () => {
    const doc = Document.create((container) => {
        container.page((page) => {
            page.size(PageSizes.A4);
            page.margin(24);
            page.header()
                .semanticIgnore()
                .text('Decorative Running Header');
            page.content().semanticArticle().column((col) => {
                col.item().semanticHeading1().text('Annual Report');
                col.item().semanticParagraph().text('Summary paragraph.');
                col.item().semanticList().column((list) => {
                    list.item().semanticListItem().row((row) => {
                        row.constantItem(14).semanticListLabel().text('•');
                        row.relativeItem().semanticListItemBody().text('First bullet');
                    });
                });
                col.item().semanticTable().table((table) => {
                    table.columnsDefinition((cols) => {
                        cols.relativeColumn(1);
                        cols.relativeColumn(1);
                    });
                    table.header((h) => {
                        h.cell().semanticHorizontalHeader().text('Metric');
                        h.cell().asSemanticHorizontalHeader().text('Value');
                    });
                    table.cell().text('Revenue');
                    table.cell().text('$100');
                });
                col.item()
                    .width(40)
                    .height(20)
                    .semanticFigure('Placeholder chart')
                    .image(Placeholders.image(40, 20));
            });
        });
    });

    const buf = await doc.generatePdfBuffer();
    const raw = buf.toString('latin1');
    const decoded = decodePdfContentStreams(buf);
    const loaded = await PDFDocument.load(buf);
    assert.equal(loaded.getPageCount(), 1);
    assert.ok(raw.includes('/StructTreeRoot'));
    assert.ok(raw.includes('/Marked true'));
    assert.ok(decoded.includes('/Artifact'));
    for (const tag of ['/H1', '/P', '/L', '/LI', '/Lbl', '/LBody', '/Table', '/TR', '/TH', '/TD', '/Figure']) {
        assert.ok(raw.includes(tag), `Expected PDF structure tag ${tag}`);
    }
});

test('FontFeatures, extraBlack, direction helpers, Fonts, and FontManager.getRegisteredFonts work cleanly', async () => {
    assert.equal(FontFeatures.TabularFigures, 'tnum');
    assert.equal(FontFeatures.characterVariant(3), 'cv03');
    assert.equal(FontFeatures.stylisticSet(12), 'ss12');
    assert.ok(FontManager.getRegisteredFonts().includes('lato'));

    const styled = TextStyle.Default.extraBlack()
        .fontFamily(Fonts.Lato)
        .enableFontFeature(FontFeatures.TabularFigures)
        .disableFontFeature(FontFeatures.StandardLigatures)
        .directionAuto();

    const doc = Document.create((container) => {
        container.page((page) => {
            page.size(PageSizes.A4);
            page.margin(20);
            page.content().stack((col) => {
                col.item().text('Direct Styled Line', styled);
                col.item().text((t) => {
                    t.span('012345 ')
                        .extraBlack()
                        .enableFontFeature(FontFeatures.SlashedZero)
                        .directionFromLeftToRight();
                    t.span('ABC')
                        .wrapAnywhere()
                        .directionFromRightToLeft()
                        .fallback((s) => s.fontColor(Colors.Blue.Darken2));
                });
            });
        });
    });

    const buf = await doc.generatePdfBuffer();
    const loaded = await PDFDocument.load(buf);
    assert.equal(loaded.getPageCount(), 1);
});

test('captureContentPosition records element bounding box for DynamicComponent', async () => {
    let observedPos: PageElementLocation | undefined;

    const doc = Document.create((container) => {
        container.page((page) => {
            page.size(PageSizes.A4);
            page.margin(30);
            page.content().column((col) => {
                col.item()
                    .paddingLeft(20)
                    .paddingTop(15)
                    .width(120)
                    .height(45)
                    .captureContentPosition('hero-box')
                    .background(Colors.Indigo.Lighten4);

                col.item().dynamic({
                    state: null,
                    compose(ctx) {
                        observedPos = ctx.getContentPosition('hero-box');
                        return {
                            content: ctx.createElement((c) => c.text('After Hero')),
                            hasMoreContent: false,
                        };
                    },
                });
            });
        });
    });

    const buf = await doc.generatePdfBuffer();
    const loaded = await PDFDocument.load(buf);
    assert.equal(loaded.getPageCount(), 1);
    assert.ok(observedPos);
    assert.equal(observedPos.pageNumber, 1);
    assert.equal(observedPos.x, 50);
    assert.equal(observedPos.y, 45);
    assert.equal(observedPos.width, 120);
    assert.equal(observedPos.height, 45);
});

test('debugPointer surfaces label in DocumentLayoutError and image/shrink/placeholder APIs work', async () => {
    const failingDoc = Document.create((container) => {
        container.page((page) => {
            page.size(100, 100);
            page.content()
                .debugPointer('HeaderCard')
                .width(500)
                .height(20)
                .background(Colors.Red.Lighten3);
        });
    });

    await assert.rejects(
        () => failingDoc.generatePdfBuffer(),
        (err: unknown) =>
            err instanceof DocumentLayoutError && err.message.includes('HeaderCard'),
    );

    assert.ok(Placeholders.question().endsWith('?'));
    assert.ok(Placeholders.webpageUrl().startsWith('https://'));
    assert.ok(Placeholders.price().startsWith('$'));

    const png = Placeholders.image(80, 40);
    const validDoc = Document.create((container) => {
        container.page((page) => {
            page.size(PageSizes.A4);
            page.margin(20);
            page.content().column((col) => {
                col.item().container().shrinkHorizontal().minimalBox().text('Compact');
                col.item().width(100).aspectRatio(2, AspectRatioOption.FitWidth).background(Colors.Teal.Lighten4);
                col.item().lazyWithCache((c) => c.text(Placeholders.paragraph()));
                col.item().width(80).height(40).image(png, ImageScaling.FitArea);
                col.item()
                    .width(60)
                    .height(30)
                    .image(() => png)
                    .useOriginalImage()
                    .withRasterDpi(150)
                    .withCompressionQuality(ImageCompressionQuality.Best);
            });
        });
    });

    const buf = await validDoc.generatePdfBuffer();
    const loaded = await PDFDocument.load(buf);
    assert.equal(loaded.getPageCount(), 1);
});

test('generateImages (PNG, JPEG, WEBP) and generateSvg export rendered pages cleanly', async () => {
    const doc = Document.create((container) => {
        container.page((page) => {
            page.size(200, 120);
            page.margin(12);
            page.content().column((col) => {
                col.spacing(6);
                col.item()
                    .shadow({ offsetX: 2, offsetY: 2, blur: 4, color: Colors.Grey.Darken1 })
                    .backgroundLinearGradient(0, [Colors.Blue.Lighten4, Colors.Teal.Lighten4])
                    .padding(6)
                    .text('Export Test')
                    .bold();
                col.item().pageBreak();
                col.item().text('Second Page');
            });
        });
    });

    const pngPages = await doc.generateImages({
        imageFormat: ImageFormat.Png,
        rasterDpi: 72,
    });
    assert.equal(pngPages.length, 2);
    assert.equal(pngPages[0].subarray(0, 4).toString('hex'), '89504e47');

    const jpegPages = await doc.generateImages({
        imageFormat: ImageFormat.Jpeg,
        imageCompressionQuality: ImageCompressionQuality.Medium,
        rasterDpi: 72,
    });
    assert.equal(jpegPages.length, 2);
    assert.equal(jpegPages[0].subarray(0, 3).toString('hex'), 'ffd8ff');

    const webpPages = await doc.generateImages({
        imageFormat: ImageFormat.Webp,
        rasterDpi: 72,
    });
    assert.equal(webpPages.length, 2);
    assert.equal(webpPages[0].subarray(0, 4).toString('ascii'), 'RIFF');
    assert.equal(webpPages[0].subarray(8, 12).toString('ascii'), 'WEBP');

    const svgPages = await doc.generateSvg();
    assert.equal(svgPages.length, 2);
    assert.ok(svgPages[0].includes('<svg'));
    assert.ok(svgPages[1].includes('<svg'));
});

test('raster image compression, FontManager auto-detection, Settings, and Unicode BiDi RTL ordering work', async () => {
    // 1. Auto-detect TTF metadata via registerFontFromFile & check system font discovery
    const latoPath = path.resolve(process.cwd(), 'assets/fonts/lato/Lato-Regular.ttf');
    FontManager.registerFontFromFile(latoPath);
    const sysFonts = FontManager.getSystemFonts();
    assert.ok(Array.isArray(sysFonts));

    // 2. Settings.throwOnMissingFontFamilies guard
    const prevThrow = Settings.throwOnMissingFontFamilies;
    Settings.throwOnMissingFontFamilies = true;
    try {
        const badFontDoc = Document.create((c) => {
            c.page((p) => {
                p.content().text('Missing').fontFamily('NonExistentFamilyXYZ_999');
            });
        });
        await assert.rejects(() => badFontDoc.generatePdfBuffer(), DocumentComposeError);
    } finally {
        Settings.throwOnMissingFontFamilies = prevThrow;
    }

    // 3. Large opaque PNG resampled & JPEG-compressed when withRasterDpi + withCompressionQuality set
    const largePng = Placeholders.image(300, 150);
    const compressedPdf = await Document.create((c) => {
        c.page((p) => {
            p.size(PageSizes.A4);
            p.content()
                .width(60)
                .height(30)
                .image(largePng)
                .withRasterDpi(72)
                .withCompressionQuality(ImageCompressionQuality.Low);
        });
    }).generatePdfBuffer();
    assert.ok(compressedPdf.toString('latin1').includes('/DCTDecode'));

    // 4. Unicode BiDi RTL text (mixed Hebrew, digits, mirrored parens, English)
    const rtlDoc = Document.create((c) => {
        c.page((p) => {
            p.size(300, 200);
            p.contentFromRightToLeft();
            p.content().column((col) => {
                col.item().text('שלום (123) hello').directionAuto();
                col.item().text('Hello LTR (42)').directionFromLeftToRight();
            });
        });
    });
    const rtlPdf = await rtlDoc.generatePdfBuffer();
    const loadedRtl = await PDFDocument.load(rtlPdf);
    assert.equal(loadedRtl.getPageCount(), 1);
});
