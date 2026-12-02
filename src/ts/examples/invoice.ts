import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    Colors,
    Document,
    type IContainer,
    PageSizes,
    TextStyle,
    Unit,
} from '../src/index.js';

export interface InvoiceAddress {
    companyName: string;
    street: string;
    cityStateZip: string;
    country: string;
    email: string;
    taxId?: string;
}

export interface InvoiceLineItem {
    sku?: string;
    description: string;
    quantity: number;
    unitPrice: number;
    taxRatePercent?: number;
}

export interface InvoiceData {
    invoiceNumber: string;
    issueDate: string;
    dueDate: string;
    currencySymbol?: string;
    poNumber?: string;
    seller: InvoiceAddress;
    customer: InvoiceAddress;
    items: InvoiceLineItem[];
    discountAmount?: number;
    notes?: string;
    paymentTerms?: string;
    bankDetails?: string;
}

export function formatCurrency(amount: number, symbol = '$'): string {
    return `${symbol}${amount.toFixed(2)}`;
}

export function createInvoiceDocument(invoice: InvoiceData): Document {
    const currency = invoice.currencySymbol ?? '$';
    const subtotal = invoice.items.reduce(
        (sum, item) => sum + item.quantity * item.unitPrice,
        0,
    );
    const totalTax = invoice.items.reduce(
        (sum, item) =>
            sum + item.quantity * item.unitPrice * ((item.taxRatePercent ?? 0) / 100),
        0,
    );
    const discount = invoice.discountAmount ?? 0;
    const grandTotal = Math.max(0, subtotal + totalTax - discount);

    return Document.create((container) => {
        container.page((page) => {
            page.size(PageSizes.A4);
            page.margin(1.27, Unit.Centimetre);
            page.pageColor(Colors.White);
            page.defaultTextStyle(
                TextStyle.Default.fontSize(10).fontColor(Colors.Grey.Darken4),
            );

            page.header().compose((header) => composeHeader(header, invoice));
            page.content().compose((content) =>
                composeContent(content, invoice, currency, subtotal, totalTax, discount, grandTotal),
            );
            page.footer().compose((footer) => composeFooter(footer, invoice));
        });
    }).withMetadata({
        title: `Invoice ${invoice.invoiceNumber}`,
        author: invoice.seller.companyName,
        subject: `Invoice for ${invoice.customer.companyName}`,
    });
}

function composeHeader(container: IContainer, invoice: InvoiceData): void {
    container
        .paddingBottom(14)
        .borderBottom(1.5)
        .borderColor(Colors.Blue.Darken3)
        .row((row) => {
            row.relativeItem().column((col) => {
                col.item()
                    .text(invoice.seller.companyName)
                    .fontSize(18)
                    .bold()
                    .fontColor(Colors.Blue.Darken3);

                col.item()
                    .paddingTop(3)
                    .text((t) => {
                        t.defaultTextStyle((s) => s.fontSize(9).fontColor(Colors.Grey.Darken1));
                        t.line(invoice.seller.street);
                        t.line(`${invoice.seller.cityStateZip}, ${invoice.seller.country}`);
                        t.span(invoice.seller.email);
                        if (invoice.seller.taxId) {
                            t.span(`  |  Tax ID: ${invoice.seller.taxId}`);
                        }
                    });
            });

            row.constantItem(180)
                .alignRight()
                .column((col) => {
                    col.item()
                        .alignRight()
                        .text('INVOICE')
                        .fontSize(22)
                        .extraBold()
                        .fontColor(Colors.Blue.Darken3);

                    col.item()
                        .paddingTop(4)
                        .alignRight()
                        .text((t) => {
                            t.defaultTextStyle((s) => s.fontSize(9));
                            t.span('Invoice #: ').bold();
                            t.line(invoice.invoiceNumber);
                            t.span('Issue Date: ').bold();
                            t.line(invoice.issueDate);
                            t.span('Due Date: ').bold();
                            t.span(invoice.dueDate);
                            if (invoice.poNumber) {
                                t.emptyLine();
                                t.span('PO #: ').bold();
                                t.span(invoice.poNumber);
                            }
                        });
                });
        });
}

function composeContent(
    container: IContainer,
    invoice: InvoiceData,
    currency: string,
    subtotal: number,
    totalTax: number,
    discount: number,
    grandTotal: number,
): void {
    container.paddingVertical(16).column((col) => {
        col.spacing(16);

        col.item().row((row) => {
            row.spacing(20);
            row.relativeItem().compose((c) => composeAddressCard(c, 'From', invoice.seller));
            row.relativeItem().compose((c) => composeAddressCard(c, 'Bill To', invoice.customer));
        });

        col.item().table((table) => {
            table.columnsDefinition((columns) => {
                columns.constantColumn(28);
                columns.relativeColumn(3);
                columns.constantColumn(55);
                columns.constantColumn(75);
                columns.constantColumn(55);
                columns.constantColumn(85);
            });

            table.header((header) => {
                const headerCellStyle = (c: IContainer): IContainer =>
                    c
                        .background(Colors.Blue.Darken3)
                        .paddingVertical(7)
                        .paddingHorizontal(6)
                        .defaultTextStyle((s) => s.fontColor(Colors.White).bold().fontSize(9));

                header.cell().style(headerCellStyle).text('#');
                header.cell().style(headerCellStyle).text('Description');
                header.cell().style(headerCellStyle).alignRight().text('Qty');
                header.cell().style(headerCellStyle).alignRight().text('Unit Price');
                header.cell().style(headerCellStyle).alignRight().text('Tax');
                header.cell().style(headerCellStyle).alignRight().text('Amount');
            });

            invoice.items.forEach((item, index) => {
                const lineTotal = item.quantity * item.unitPrice;
                const rowBg = index % 2 === 0 ? Colors.White : Colors.Grey.Lighten5;
                const cellStyle = (c: IContainer): IContainer =>
                    c
                        .background(rowBg)
                        .borderBottom(0.5)
                        .borderColor(Colors.Grey.Lighten2)
                        .paddingVertical(6)
                        .paddingHorizontal(6);

                table.cell().style(cellStyle).text(String(index + 1));
                table.cell().style(cellStyle).text((t) => {
                    t.span(item.description).semiBold();
                    if (item.sku) {
                        t.emptyLine();
                        t.span(`SKU: ${item.sku}`).fontSize(8).fontColor(Colors.Grey.Darken1);
                    }
                });
                table.cell().style(cellStyle).alignRight().text(String(item.quantity));
                table
                    .cell()
                    .style(cellStyle)
                    .alignRight()
                    .text(formatCurrency(item.unitPrice, currency));
                table
                    .cell()
                    .style(cellStyle)
                    .alignRight()
                    .text(`${(item.taxRatePercent ?? 0).toFixed(0)}%`);
                table
                    .cell()
                    .style(cellStyle)
                    .alignRight()
                    .text(formatCurrency(lineTotal, currency))
                    .semiBold();
            });
        });

        col.item()
            .showEntire()
            .row((row) => {
                row.spacing(20);

                row.relativeItem(3).column((notesCol) => {
                    notesCol.spacing(8);
                    if (invoice.paymentTerms) {
                        notesCol.item().compose((c) => {
                            c.background(Colors.Grey.Lighten5)
                                .border(0.5)
                                .borderColor(Colors.Grey.Lighten2)
                                .cornerRadius(4)
                                .padding(10)
                                .column((inner) => {
                                    inner.item().text('Payment Terms').bold().fontSize(9);
                                    inner
                                        .item()
                                        .paddingTop(3)
                                        .text(invoice.paymentTerms!)
                                        .fontSize(9)
                                        .fontColor(Colors.Grey.Darken2);
                                    if (invoice.bankDetails) {
                                        inner
                                            .item()
                                            .paddingTop(4)
                                            .text(invoice.bankDetails)
                                            .fontSize(8.5)
                                            .fontColor(Colors.Grey.Darken2);
                                    }
                                });
                        });
                    }

                    if (invoice.notes) {
                        notesCol.item().text((t) => {
                            t.span('Notes: ').bold().fontSize(9);
                            t.span(invoice.notes!).fontSize(9).fontColor(Colors.Grey.Darken2);
                        });
                    }
                });

                row.relativeItem(2)
                    .border(1)
                    .borderColor(Colors.Grey.Lighten2)
                    .cornerRadius(4)
                    .padding(10)
                    .column((totalsCol) => {
                        totalsCol.spacing(6);
                        composeSummaryRow(
                            totalsCol.item(),
                            'Subtotal',
                            formatCurrency(subtotal, currency),
                        );
                        composeSummaryRow(
                            totalsCol.item(),
                            'Tax',
                            formatCurrency(totalTax, currency),
                        );
                        if (discount > 0) {
                            composeSummaryRow(
                                totalsCol.item(),
                                'Discount',
                                `-${formatCurrency(discount, currency)}`,
                            );
                        }
                        totalsCol.item().lineHorizontal(1).lineColor(Colors.Grey.Lighten1);
                        totalsCol.item().row((totalRow) => {
                            totalRow
                                .relativeItem()
                                .text('Total Due')
                                .bold()
                                .fontSize(12)
                                .fontColor(Colors.Blue.Darken3);
                            totalRow
                                .autoItem()
                                .alignRight()
                                .text(formatCurrency(grandTotal, currency))
                                .bold()
                                .fontSize(12)
                                .fontColor(Colors.Blue.Darken3);
                        });
                    });
            });
    });
}

function composeAddressCard(
    container: IContainer,
    title: string,
    address: InvoiceAddress,
): void {
    container
        .background(Colors.Grey.Lighten5)
        .border(0.5)
        .borderColor(Colors.Grey.Lighten2)
        .cornerRadius(4)
        .padding(10)
        .column((col) => {
            col.item()
                .paddingBottom(4)
                .borderBottom(0.5)
                .borderColor(Colors.Grey.Lighten2)
                .text(title.toUpperCase())
                .fontSize(8.5)
                .bold()
                .fontColor(Colors.Blue.Darken3);

            col.item()
                .paddingTop(5)
                .text((t) => {
                    t.line(address.companyName).bold();
                    t.line(address.street);
                    t.line(`${address.cityStateZip}, ${address.country}`);
                    t.span(address.email).fontColor(Colors.Grey.Darken1).fontSize(9);
                });
        });
}

function composeSummaryRow(container: IContainer, label: string, value: string): void {
    container.row((row) => {
        row.relativeItem().text(label).fontColor(Colors.Grey.Darken2);
        row.autoItem().alignRight().text(value).semiBold();
    });
}

function composeFooter(container: IContainer, invoice: InvoiceData): void {
    container
        .paddingTop(8)
        .borderTop(0.5)
        .borderColor(Colors.Grey.Lighten2)
        .row((row) => {
            row.relativeItem()
                .text(`Thank you for your business — ${invoice.seller.companyName}`)
                .fontSize(8.5)
                .fontColor(Colors.Grey.Darken1);

            row.autoItem()
                .alignRight()
                .text((t) => {
                    t.defaultTextStyle((s) => s.fontSize(8.5).fontColor(Colors.Grey.Darken1));
                    t.span('Page ');
                    t.currentPageNumber();
                    t.span(' of ');
                    t.totalPages();
                });
        });
}

// Run directly with `npm run example:invoice`
const isDirectRun =
    process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
    const sampleInvoice: InvoiceData = {
        invoiceNumber: 'INV-2026-0042',
        issueDate: '2026-12-02',
        dueDate: '2027-01-01',
        poNumber: 'PO-88412',
        currencySymbol: '$',
        seller: {
            companyName: 'Northwind Cloud Systems Inc.',
            street: '450 Market Street, Suite 1200',
            cityStateZip: 'San Francisco, CA 94105',
            country: 'USA',
            email: 'billing@northwind.example.com',
            taxId: 'US-94-3829102',
        },
        customer: {
            companyName: 'Contoso Logistics Ltd.',
            street: '742 Evergreen Terrace',
            cityStateZip: 'Austin, TX 78701',
            country: 'USA',
            email: 'accounts@contoso.example.com',
        },
        items: Array.from({ length: 28 }, (_, i) => ({
            sku: `SVC-${String(i + 101)}`,
            description: `Enterprise PDF Processing Tier & Support Package #${i + 1}`,
            quantity: (i % 5) + 1,
            unitPrice: 125 + i * 15,
            taxRatePercent: i % 2 === 0 ? 10 : 8,
        })),
        discountAmount: 250,
        paymentTerms: 'Net 30 days from issue date. Late balances subject to 1.5% monthly fee.',
        bankDetails: 'ACH Routing: 121000358 | Account: 0049182736 | SWIFT: NWNDUS33',
        notes: 'Please include Invoice #INV-2026-0042 on all remittance communications.',
    };

    const outPath = path.resolve(process.cwd(), 'sample-invoice.pdf');
    await createInvoiceDocument(sampleInvoice).generatePdf(outPath);
    console.log(`Generated ${outPath}`);
}
