import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { PDFDocument } from '@cantoo/pdf-lib';
import { DocumentLayoutError } from '../core/errors.js';
import {
    type DocumentMetadata,
    type DocumentSettings,
    ImageFormat,
    type ImageGenerationSettings,
    PDFA_Conformance,
} from '../core/metadata.js';
import {
    DocumentGenerator,
    type IDocument,
    type IDocumentContainer,
} from '../drawing/generator.js';
import { renderPdfToImages } from '../drawing/skiaCanvas.js';
import { DocumentOperation } from './documentOperation.js';

function streamToBuffer(render: (stream: NodeJS.WritableStream) => void): Promise<Buffer> {
    return new Promise<Buffer>((resolve, reject) => {
        const chunks: Buffer[] = [];
        const stream = new PassThrough();

        stream.on('data', (chunk: Buffer) => {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        });
        stream.on('end', () => resolve(Buffer.concat(chunks)));
        stream.on('error', reject);

        try {
            render(stream);
        } catch (error) {
            reject(error);
        }
    });
}

async function applyPostProcessing(buffer: Buffer, settings: DocumentSettings): Promise<Buffer> {
    if (settings.pdfaConformance && settings.pdfaConformance !== PDFA_Conformance.None) {
        return DocumentOperation.loadBuffer(buffer)
            .convertToPdfA(settings.pdfaConformance)
            .toBuffer();
    }
    return buffer;
}

function writeBufferToFile(filePath: string, buffer: Buffer): void {
    const dir = path.dirname(filePath);
    if (dir && !fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(filePath, buffer);
}

async function generateImagesFromBuffer(
    pdfPromise: Promise<Buffer>,
    settingsOrPathSource?: ImageGenerationSettings | ((pageIndex: number) => string),
    settings?: ImageGenerationSettings,
): Promise<Buffer[] | void> {
    const pdfBuffer = await pdfPromise;
    if (typeof settingsOrPathSource === 'function') {
        const images = await renderPdfToImages(pdfBuffer, settings);
        for (let i = 0; i < images.length; i++) {
            writeBufferToFile(settingsOrPathSource(i), images[i]);
        }
        return;
    }
    return renderPdfToImages(pdfBuffer, settingsOrPathSource);
}

function previewPdfBuffer(buffer: Buffer): string {
    const filePath = path.join(os.tmpdir(), `questpdf-preview-${Date.now()}.pdf`);
    writeBufferToFile(filePath, buffer);
    const cmd =
        process.platform === 'win32'
            ? { file: 'cmd', args: ['/c', 'start', '', filePath] }
            : process.platform === 'darwin'
              ? { file: 'open', args: [filePath] }
              : { file: 'xdg-open', args: [filePath] };
    try {
        const child = spawn(cmd.file, cmd.args, { detached: true, stdio: 'ignore' });
        child.unref();
    } catch {
        // Ignore headless environments without an external viewer launcher.
    }
    return filePath;
}

/**
 * Result of `Document.merge(...)`, supporting continuous or per-document page numbering.
 */
export class MergedDocument {
    private numberingMode: 'continuous' | 'original' = 'continuous';
    private metadata: DocumentMetadata = {};
    private settings: DocumentSettings = {};

    constructor(private readonly documents: readonly IDocument[]) {
        if (documents.length === 0) {
            throw new DocumentLayoutError('Document.merge requires at least one document.');
        }
    }

    useContinuousPageNumbers(): this {
        this.numberingMode = 'continuous';
        return this;
    }

    useOriginalPageNumbers(): this {
        this.numberingMode = 'original';
        return this;
    }

    withMetadata(metadata: DocumentMetadata): this {
        this.metadata = { ...this.metadata, ...metadata };
        return this;
    }

    withSettings(settings: DocumentSettings): this {
        this.settings = { ...this.settings, ...settings };
        return this;
    }

    generatePdf(): Promise<Buffer>;
    generatePdf(filePath: string): Promise<void>;
    generatePdf(filePath?: string): Promise<Buffer | void> {
        if (filePath !== undefined) {
            return this.generatePdfToFile(filePath);
        }
        return this.generatePdfBuffer();
    }

    async generatePdfBuffer(): Promise<Buffer> {
        if (this.numberingMode === 'continuous') {
            const raw = await streamToBuffer((stream) =>
                DocumentGenerator.renderMergedToStream(
                    this.documents,
                    this.metadata,
                    this.settings,
                    stream,
                ),
            );
            return applyPostProcessing(raw, this.settings);
        }

        const outDoc = await PDFDocument.create();
        for (const doc of this.documents) {
            const subBuf = await Document.from(doc).generatePdfBuffer();
            const subPdf = await PDFDocument.load(subBuf);
            const copied = await outDoc.copyPages(subPdf, subPdf.getPageIndices());
            for (const p of copied) {
                outDoc.addPage(p);
            }
        }
        if (this.metadata.title) outDoc.setTitle(this.metadata.title);
        if (this.metadata.author) outDoc.setAuthor(this.metadata.author);
        if (this.metadata.subject) outDoc.setSubject(this.metadata.subject);
        if (this.metadata.keywords) outDoc.setKeywords([this.metadata.keywords]);
        if (this.metadata.creator) outDoc.setCreator(this.metadata.creator);
        if (this.metadata.producer) outDoc.setProducer(this.metadata.producer);

        const saved = Buffer.from(await outDoc.save());
        return applyPostProcessing(saved, this.settings);
    }

    async generatePdfToFile(filePath: string): Promise<void> {
        const buffer = await this.generatePdfBuffer();
        writeBufferToFile(filePath, buffer);
    }

    async generatePdfToStream(stream: NodeJS.WritableStream): Promise<void> {
        const buffer = await this.generatePdfBuffer();
        await new Promise<void>((resolve, reject) => {
            stream.once('error', reject);
            stream.end(buffer, resolve);
        });
    }

    async generatePdfAndShow(): Promise<void> {
        previewPdfBuffer(await this.generatePdfBuffer());
    }

    generateImages(settings?: ImageGenerationSettings): Promise<Buffer[]>;
    generateImages(
        imagePathSource: (pageIndex: number) => string,
        settings?: ImageGenerationSettings,
    ): Promise<void>;
    async generateImages(
        settingsOrPathSource?: ImageGenerationSettings | ((pageIndex: number) => string),
        settings?: ImageGenerationSettings,
    ): Promise<Buffer[] | void> {
        return generateImagesFromBuffer(this.generatePdfBuffer(), settingsOrPathSource, settings);
    }

    async generateSvg(): Promise<string[]> {
        if (this.numberingMode === 'original') {
            return this.documents.flatMap((doc) => DocumentGenerator.renderToSvg(Document.from(doc)));
        }
        return DocumentGenerator.renderMergedToSvg(this.documents, this.settings);
    }
}

/**
 * Fluent document entry point mirroring QuestPDF.Fluent.Document.
 */
export class Document implements IDocument {
    private readonly contentSource: (container: IDocumentContainer) => void;
    private metadata: DocumentMetadata = {};
    private settings: DocumentSettings = {};

    private constructor(contentSource: (container: IDocumentContainer) => void) {
        this.contentSource = contentSource;
    }

    static create(handler: (container: IDocumentContainer) => void): Document {
        return new Document(handler);
    }

    static from(document: IDocument): Document {
        if (document instanceof Document) {
            return document;
        }
        return Document.create((c) => document.compose(c))
            .withMetadata(document.getMetadata())
            .withSettings(document.getSettings());
    }

    static merge(documents: readonly IDocument[]): MergedDocument;
    static merge(...documents: IDocument[]): MergedDocument;
    static merge(
        first: IDocument | readonly IDocument[],
        ...rest: IDocument[]
    ): MergedDocument {
        const list = Array.isArray(first) ? [...first, ...rest] : [first as IDocument, ...rest];
        return new MergedDocument(list);
    }

    withMetadata(metadata: DocumentMetadata): this {
        this.metadata = { ...this.metadata, ...metadata };
        return this;
    }

    withSettings(settings: DocumentSettings): this {
        this.settings = { ...this.settings, ...settings };
        return this;
    }

    getMetadata(): DocumentMetadata {
        return this.metadata;
    }

    getSettings(): DocumentSettings {
        return this.settings;
    }

    compose(container: IDocumentContainer): void {
        this.contentSource(container);
    }

    generatePdf(): Promise<Buffer>;
    generatePdf(filePath: string): Promise<void>;
    generatePdf(filePath?: string): Promise<Buffer | void> {
        if (filePath !== undefined) {
            return this.generatePdfToFile(filePath);
        }
        return this.generatePdfBuffer();
    }

    async generatePdfBuffer(): Promise<Buffer> {
        const raw = await streamToBuffer((stream) => DocumentGenerator.renderToStream(this, stream));
        return applyPostProcessing(raw, this.settings);
    }

    async generatePdfToFile(filePath: string): Promise<void> {
        if (this.settings.pdfaConformance && this.settings.pdfaConformance !== PDFA_Conformance.None) {
            const buffer = await this.generatePdfBuffer();
            writeBufferToFile(filePath, buffer);
            return;
        }

        return new Promise<void>((resolve, reject) => {
            const dir = path.dirname(filePath);
            if (dir && !fs.existsSync(dir)) {
                fs.mkdirSync(dir, { recursive: true });
            }

            const stream = fs.createWriteStream(filePath);
            stream.on('finish', () => resolve());
            stream.on('error', reject);

            try {
                DocumentGenerator.renderToStream(this, stream);
            } catch (error) {
                stream.destroy();
                reject(error);
            }
        });
    }

    async generatePdfToStream(stream: NodeJS.WritableStream): Promise<void> {
        if (this.settings.pdfaConformance && this.settings.pdfaConformance !== PDFA_Conformance.None) {
            const buffer = await this.generatePdfBuffer();
            await new Promise<void>((resolve, reject) => {
                stream.once('error', reject);
                stream.end(buffer, resolve);
            });
            return;
        }

        return new Promise<void>((resolve, reject) => {
            stream.once('finish', () => resolve());
            stream.once('error', reject);

            try {
                DocumentGenerator.renderToStream(this, stream);
            } catch (error) {
                reject(error);
            }
        });
    }

    async generatePdfAndShow(): Promise<void> {
        previewPdfBuffer(await this.generatePdfBuffer());
    }

    generateImages(settings?: ImageGenerationSettings): Promise<Buffer[]>;
    generateImages(
        imagePathSource: (pageIndex: number) => string,
        settings?: ImageGenerationSettings,
    ): Promise<void>;
    async generateImages(
        settingsOrPathSource?: ImageGenerationSettings | ((pageIndex: number) => string),
        settings?: ImageGenerationSettings,
    ): Promise<Buffer[] | void> {
        return generateImagesFromBuffer(this.generatePdfBuffer(), settingsOrPathSource, settings);
    }

    async generateSvg(): Promise<string[]> {
        return DocumentGenerator.renderToSvg(this);
    }
}
