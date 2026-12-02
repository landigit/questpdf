import fs from 'node:fs';
import path from 'node:path';
import {
    AFRelationship,
    PDFDocument,
    PDFName,
    PDFRawStream,
    decodePDFRawStream,
} from '@cantoo/pdf-lib';
import { PDFA_Conformance } from '../core/metadata.js';

export enum DocumentAttachmentRelationship {
    Data = 'Data',
    Source = 'Source',
    Alternative = 'Alternative',
    Supplement = 'Supplement',
    Unspecified = 'Unspecified',
}

export interface DocumentAttachment {
    filePath?: string;
    content?: Buffer | Uint8Array;
    attachmentName?: string;
    mimeType?: string;
    description?: string;
    relationship?: DocumentAttachmentRelationship;
    creationDate?: Date;
    modificationDate?: Date;
}

export interface DocumentOperationEncryptionOptions {
    ownerPassword?: string;
    userPassword?: string;
    algorithm?: 'RC4-40' | 'RC4-128' | 'AES-128' | 'AES-256';
    allowPrinting?: boolean;
    allowContentExtraction?: boolean;
    allowModifying?: boolean;
    allowAnnotating?: boolean;
    allowFillingForms?: boolean;
    allowDocumentAssembly?: boolean;
}

function mapRelationship(rel?: DocumentAttachmentRelationship): AFRelationship | undefined {
    switch (rel) {
        case DocumentAttachmentRelationship.Data:
            return AFRelationship.Data;
        case DocumentAttachmentRelationship.Source:
            return AFRelationship.Source;
        case DocumentAttachmentRelationship.Alternative:
            return AFRelationship.Alternative;
        case DocumentAttachmentRelationship.Supplement:
            return AFRelationship.Supplement;
        case DocumentAttachmentRelationship.Unspecified:
            return AFRelationship.Unspecified;
        default:
            return undefined;
    }
}

/**
 * Parses 1-based QuestPDF page ranges such as `'1-3, 5, 4-z'` (`z` = last page) into 0-based indices.
 */
export function parsePageRange(pageRange: string | number[], pageCount: number): number[] {
    if (Array.isArray(pageRange)) {
        return pageRange.map((num) => {
            if (!Number.isInteger(num) || num < 1 || num > pageCount) {
                throw new RangeError(
                    `Page number ${num} is out of bounds (document has ${pageCount} pages).`,
                );
            }
            return num - 1;
        });
    }

    const tokens = pageRange
        .split(',')
        .map((t) => t.trim())
        .filter((t) => t.length > 0);
    if (tokens.length === 0) {
        throw new RangeError('Page range cannot be empty.');
    }

    const resolveBound = (token: string): number => {
        if (token.toLowerCase() === 'z') {
            return pageCount;
        }
        const n = Number(token);
        if (!Number.isInteger(n) || n < 1 || n > pageCount) {
            throw new RangeError(
                `Invalid page reference '${token}' (document has ${pageCount} pages).`,
            );
        }
        return n;
    };

    const indices: number[] = [];
    for (const token of tokens) {
        if (token.includes('-')) {
            const parts = token.split('-').map((p) => p.trim());
            if (parts.length !== 2 || !parts[0] || !parts[1]) {
                throw new RangeError(`Invalid page range segment '${token}'.`);
            }
            const start = resolveBound(parts[0]);
            const end = resolveBound(parts[1]);
            const step = start <= end ? 1 : -1;
            for (let p = start; step > 0 ? p <= end : p >= end; p += step) {
                indices.push(p - 1);
            }
        } else {
            indices.push(resolveBound(token) - 1);
        }
    }

    return indices;
}

function mergeXmpXml(existingXml: string | null, additionXml: string): string {
    const trimmed = additionXml.trim();
    const wrapPacket = (body: string): string =>
        `<x:xmpmeta xmlns:x="adobe:ns:meta/">\n  <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">\n    ${body}\n  </rdf:RDF>\n</x:xmpmeta>`;

    if (!existingXml || !existingXml.includes('</rdf:RDF>')) {
        if (trimmed.includes('<x:xmpmeta')) return trimmed;
        if (trimmed.includes('<rdf:RDF')) return `<x:xmpmeta xmlns:x="adobe:ns:meta/">\n${trimmed}\n</x:xmpmeta>`;
        return wrapPacket(trimmed);
    }

    const rdfStart = trimmed.indexOf('<rdf:RDF');
    let bodyToInsert = trimmed;
    if (rdfStart !== -1) {
        const innerStart = trimmed.indexOf('>', rdfStart);
        const rdfEnd = trimmed.lastIndexOf('</rdf:RDF>');
        if (innerStart !== -1 && rdfEnd > innerStart) {
            bodyToInsert = trimmed.slice(innerStart + 1, rdfEnd).trim();
        }
    }

    return existingXml.replace('</rdf:RDF>', `${bodyToInsert}\n  </rdf:RDF>`);
}

function toPdfAConformance(
    conformance: PDFA_Conformance,
): '1B' | '2B' | '2U' | '3B' | '3U' | undefined {
    return conformance === PDFA_Conformance.None ? undefined : conformance;
}

/**
 * Post-processing pipeline for loading, splitting, merging, overlaying, attaching files,
 * extending XMP metadata, converting to PDF/A, and encrypting/decrypting PDFs.
 */
export class DocumentOperation {
    private readonly steps: Array<(doc: PDFDocument) => Promise<PDFDocument>> = [];

    private constructor(
        private readonly sourceBytes: Uint8Array,
        private readonly loadPassword?: string,
    ) {}

    static loadFile(filePath: string, password?: string): DocumentOperation {
        return new DocumentOperation(fs.readFileSync(filePath), password);
    }

    static loadBuffer(data: Buffer | Uint8Array, password?: string): DocumentOperation {
        return new DocumentOperation(data, password);
    }

    takePages(pageRange: string | number[]): this {
        this.steps.push(async (doc) => {
            const indices = parsePageRange(pageRange, doc.getPageCount());
            const next = await PDFDocument.create();
            const copied = await next.copyPages(doc, indices);
            for (const p of copied) {
                next.addPage(p);
            }
            return next;
        });
        return this;
    }

    mergeFile(filePath: string, pageRange?: string | number[], password?: string): this {
        return this.mergeBuffer(fs.readFileSync(filePath), pageRange, password);
    }

    mergeBuffer(
        data: Buffer | Uint8Array,
        pageRange?: string | number[],
        password?: string,
    ): this {
        this.steps.push(async (doc) => {
            const other = await PDFDocument.load(data, {
                password,
                ignoreEncryption: password === undefined,
            });
            const indices = pageRange
                ? parsePageRange(pageRange, other.getPageCount())
                : other.getPageIndices();
            const copied = await doc.copyPages(other, indices);
            for (const p of copied) {
                doc.addPage(p);
            }
            return doc;
        });
        return this;
    }

    overlayFile(filePath: string, password?: string): this {
        return this.overlayBuffer(fs.readFileSync(filePath), password);
    }

    overlayBuffer(data: Buffer | Uint8Array, password?: string): this {
        return this.applyLayerBuffer(data, password, 'overlay');
    }

    underlayFile(filePath: string, password?: string): this {
        return this.underlayBuffer(fs.readFileSync(filePath), password);
    }

    underlayBuffer(data: Buffer | Uint8Array, password?: string): this {
        return this.applyLayerBuffer(data, password, 'underlay');
    }

    private applyLayerBuffer(
        data: Buffer | Uint8Array,
        password: string | undefined,
        mode: 'overlay' | 'underlay',
    ): this {
        this.steps.push(async (doc) => {
            const layerDoc = await PDFDocument.load(data, {
                password,
                ignoreEncryption: password === undefined,
            });
            const layerCount = layerDoc.getPageCount();
            if (layerCount === 0) {
                return doc;
            }

            const resolveLayerIndex = (pageIndex: number): number | null => {
                if (layerCount === 1) return 0;
                return pageIndex < layerCount ? pageIndex : null;
            };

            if (mode === 'overlay') {
                const pages = doc.getPages();
                for (let i = 0; i < pages.length; i++) {
                    const srcIdx = resolveLayerIndex(i);
                    if (srcIdx === null) continue;
                    const embedded = await doc.embedPage(layerDoc.getPage(srcIdx));
                    pages[i].drawPage(embedded, { x: 0, y: 0 });
                }
                return doc;
            }

            const outDoc = await PDFDocument.create();
            const origPages = doc.getPages();
            for (let i = 0; i < origPages.length; i++) {
                const origPage = origPages[i];
                const { width, height } = origPage.getSize();
                const outPage = outDoc.addPage([width, height]);
                const srcIdx = resolveLayerIndex(i);
                if (srcIdx !== null) {
                    const embeddedLayer = await outDoc.embedPage(layerDoc.getPage(srcIdx));
                    outPage.drawPage(embeddedLayer, { x: 0, y: 0 });
                }
                const embeddedOrig = await outDoc.embedPage(origPage);
                outPage.drawPage(embeddedOrig, { x: 0, y: 0 });
            }
            return outDoc;
        });
        return this;
    }

    addAttachment(attachment: DocumentAttachment): this {
        this.steps.push(async (doc) => {
            const bytes =
                attachment.content ??
                (attachment.filePath ? fs.readFileSync(attachment.filePath) : undefined);
            if (!bytes) {
                throw new Error('Attachment requires either content or filePath.');
            }
            const name =
                attachment.attachmentName ??
                (attachment.filePath ? path.basename(attachment.filePath) : 'attachment.bin');
            await doc.attach(bytes, name, {
                mimeType: attachment.mimeType,
                description: attachment.description,
                creationDate: attachment.creationDate,
                modificationDate: attachment.modificationDate,
                afRelationship: mapRelationship(attachment.relationship),
            });
            return doc;
        });
        return this;
    }

    extendMetadata(xmpXml: string): this {
        this.steps.push(async (doc) => {
            const metadataKey = PDFName.of('Metadata');
            const existingRef = doc.catalog.get(metadataKey);
            let existingXml: string | null = null;
            if (existingRef) {
                const resolved = doc.context.lookup(existingRef);
                if (resolved instanceof PDFRawStream) {
                    existingXml = Buffer.from(decodePDFRawStream(resolved).decode()).toString('utf8');
                }
            }

            const merged = mergeXmpXml(existingXml, xmpXml);
            const stream = doc.context.stream(merged, {
                Type: 'Metadata',
                Subtype: 'XML',
            });
            doc.catalog.set(metadataKey, doc.context.register(stream));
            return doc;
        });
        return this;
    }

    convertToPdfA(conformance: PDFA_Conformance, extensions?: string[]): this {
        const mapped = toPdfAConformance(conformance);
        if (!mapped) {
            return this;
        }
        this.steps.push(async (doc) => {
            await doc.convertToPDFA({
                conformance: mapped,
                extensions,
            });
            return doc;
        });
        return this;
    }

    encrypt(options: DocumentOperationEncryptionOptions): this {
        this.steps.push(async (doc) => {
            const algorithm = options.algorithm ?? 'AES-256';
            await doc.encrypt({
                userPassword: options.userPassword,
                ownerPassword: options.ownerPassword,
                algorithm,
                allowWeakCryptography: algorithm !== 'AES-256',
                permissions: {
                    printing: options.allowPrinting === false ? false : 'highResolution',
                    copying: options.allowContentExtraction ?? true,
                    contentAccessibility: options.allowContentExtraction ?? true,
                    modifying: options.allowModifying ?? true,
                    annotating: options.allowAnnotating ?? true,
                    fillingForms: options.allowFillingForms ?? true,
                    documentAssembly: options.allowDocumentAssembly ?? true,
                },
            });
            return doc;
        });
        return this;
    }

    decrypt(): this {
        this.steps.push(async (doc) => {
            // Re-copying pages into a clean PDFDocument drops any existing trailer encryption dictionary.
            const clean = await PDFDocument.create();
            const copied = await clean.copyPages(doc, doc.getPageIndices());
            for (const p of copied) {
                clean.addPage(p);
            }
            return clean;
        });
        return this;
    }

    async toBuffer(): Promise<Buffer> {
        let doc = await PDFDocument.load(this.sourceBytes, {
            password: this.loadPassword,
            ignoreEncryption: this.loadPassword === undefined,
        });
        for (const step of this.steps) {
            doc = await step(doc);
        }
        const saved = await doc.save();
        return Buffer.from(saved);
    }

    async save(filePath: string): Promise<void> {
        const buffer = await this.toBuffer();
        const dir = path.dirname(filePath);
        if (dir && !fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
        }
        fs.writeFileSync(filePath, buffer);
    }
}
