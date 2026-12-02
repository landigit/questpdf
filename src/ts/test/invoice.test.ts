import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { type InvoiceData, createInvoiceDocument } from '../examples/invoice.js';

function countPdfPages(buffer: Buffer): number {
    const raw = buffer.toString('latin1');
    const matches = raw.match(/\/Type\s*\/Page\b(?!s)/g);
    return matches ? matches.length : 0;
}

function makeSampleInvoice(itemCount: number): InvoiceData {
    return {
        invoiceNumber: 'INV-2026-1001',
        issueDate: '2026-12-02',
        dueDate: '2027-01-01',
        currencySymbol: '$',
        seller: {
            companyName: 'Acme Software Corp',
            street: '100 Main St',
            cityStateZip: 'Seattle, WA 98101',
            country: 'USA',
            email: 'billing@acme.example.com',
            taxId: 'TAX-9910',
        },
        customer: {
            companyName: 'Globex Corp',
            street: '200 Pine Ave',
            cityStateZip: 'Denver, CO 80202',
            country: 'USA',
            email: 'ap@globex.example.com',
        },
        items: Array.from({ length: itemCount }, (_, i) => ({
            sku: `SKU-${i + 1}`,
            description: `Consulting & PDF Automation Line ${i + 1}`,
            quantity: 2,
            unitPrice: 150,
            taxRatePercent: 10,
        })),
        discountAmount: 50,
        paymentTerms: 'Net 30 days',
        bankDetails: 'Bank: First National | Acct: 123456789',
        notes: 'Thank you for your prompt payment.',
    };
}

test('Invoice template generates valid single-page PDF buffer', async () => {
    const doc = createInvoiceDocument(makeSampleInvoice(3));
    const buffer = await doc.generatePdf();

    assert.equal(buffer.subarray(0, 5).toString('ascii'), '%PDF-');
    assert.ok(buffer.length > 2000, 'Expected non-trivial PDF output');
    assert.equal(countPdfPages(buffer), 1);
});

test('Invoice template paginates large line-item lists and writes to file', async () => {
    const doc = createInvoiceDocument(makeSampleInvoice(35));
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'questpdf-ts-'));
    const outFile = path.join(tmpDir, 'invoice.pdf');

    try {
        await doc.generatePdf(outFile);
        const bytes = fs.readFileSync(outFile);
        assert.equal(bytes.subarray(0, 5).toString('ascii'), '%PDF-');
        const pages = countPdfPages(bytes);
        assert.ok(pages >= 2, `Expected multi-page invoice, got ${pages} page(s).`);
    } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
    }
});
