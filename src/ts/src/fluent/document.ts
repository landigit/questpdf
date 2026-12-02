import fs from 'node:fs';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import type { DocumentMetadata, DocumentSettings } from '../core/metadata.js';
import {
    DocumentGenerator,
    type IDocument,
    type IDocumentContainer,
} from '../drawing/generator.js';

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

    /**
     * Generates the PDF into a Buffer, or saves it to `filePath` when provided.
     */
    generatePdf(): Promise<Buffer>;
    generatePdf(filePath: string): Promise<void>;
    generatePdf(filePath?: string): Promise<Buffer | void> {
        if (filePath !== undefined) {
            return this.generatePdfToFile(filePath);
        }
        return this.generatePdfBuffer();
    }

    generatePdfBuffer(): Promise<Buffer> {
        return new Promise<Buffer>((resolve, reject) => {
            const chunks: Buffer[] = [];
            const stream = new PassThrough();

            stream.on('data', (chunk: Buffer) => {
                chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
            });
            stream.on('end', () => resolve(Buffer.concat(chunks)));
            stream.on('error', reject);

            try {
                DocumentGenerator.renderToStream(this, stream);
            } catch (error) {
                reject(error);
            }
        });
    }

    generatePdfToFile(filePath: string): Promise<void> {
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

    generatePdfToStream(stream: NodeJS.WritableStream): Promise<void> {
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
}
