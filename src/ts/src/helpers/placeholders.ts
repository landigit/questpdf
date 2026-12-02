import zlib from 'node:zlib';
import { Color } from '../core/color.js';
import { Colors } from '../core/colors.js';

const LOREM_WORDS = [
    'lorem', 'ipsum', 'dolor', 'sit', 'amet', 'consectetur', 'adipiscing', 'elit',
    'sed', 'do', 'eiusmod', 'tempor', 'incididunt', 'ut', 'labore', 'et', 'dolore',
    'magna', 'aliqua', 'enim', 'ad', 'minim', 'veniam', 'quis', 'nostrud',
    'exercitation', 'ullamco', 'laboris', 'nisi', 'aliquip', 'ex', 'ea', 'commodo',
    'consequat', 'duis', 'aute', 'irure', 'in', 'reprehenderit', 'voluptate',
    'velit', 'esse', 'cillum', 'fugiat', 'nulla', 'pariatur',
];

const PLACEHOLDER_COLORS: readonly Color[] = [
    Colors.Red.Medium, Colors.Pink.Medium, Colors.Purple.Medium, Colors.DeepPurple.Medium,
    Colors.Indigo.Medium, Colors.Blue.Medium, Colors.LightBlue.Medium, Colors.Cyan.Medium,
    Colors.Teal.Medium, Colors.Green.Medium, Colors.LightGreen.Medium, Colors.Lime.Medium,
    Colors.Yellow.Medium, Colors.Amber.Medium, Colors.Orange.Medium, Colors.DeepOrange.Medium,
    Colors.Brown.Medium, Colors.Grey.Medium, Colors.BlueGrey.Medium,
];

const PLACEHOLDER_BG_COLORS: readonly Color[] = [
    Colors.Red.Lighten3, Colors.Pink.Lighten3, Colors.Purple.Lighten3, Colors.DeepPurple.Lighten3,
    Colors.Indigo.Lighten3, Colors.Blue.Lighten3, Colors.LightBlue.Lighten3, Colors.Cyan.Lighten3,
    Colors.Teal.Lighten3, Colors.Green.Lighten3, Colors.LightGreen.Lighten3, Colors.Lime.Lighten3,
    Colors.Amber.Lighten3, Colors.Orange.Lighten3, Colors.Brown.Lighten3, Colors.BlueGrey.Lighten3,
];

function crc32(buf: Buffer): number {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
        c ^= buf[i];
        for (let k = 0; k < 8; k++) {
            c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        }
    }
    return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
    const typeBuf = Buffer.from(type, 'ascii');
    const lenBuf = Buffer.alloc(4);
    lenBuf.writeUInt32BE(data.length, 0);
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
    return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function capWords(wordCount: number): string {
    const words = Array.from({ length: wordCount }, (_, i) => LOREM_WORDS[i % LOREM_WORDS.length]);
    const joined = words.join(' ');
    return joined.charAt(0).toUpperCase() + joined.slice(1);
}

export const Placeholders = {
    loremIpsum(wordCount = 40): string {
        return `${capWords(wordCount)}.`;
    },

    label(wordCount = 2): string {
        return capWords(wordCount);
    },

    sentence(wordCount = 10): string {
        return `${capWords(wordCount)}.`;
    },

    question(wordCount = 7): string {
        return `${capWords(wordCount)}?`;
    },

    paragraph(sentenceCount = 4): string {
        return Array.from({ length: sentenceCount }, (_, i) =>
            Placeholders.sentence(6 + ((i * 3) % 7)),
        ).join(' ');
    },

    paragraphs(count = 3): string {
        return Array.from({ length: count }, () => Placeholders.paragraph()).join('\n\n');
    },

    email(): string {
        return 'billing@example.com';
    },

    name(): string {
        return 'Alex Morgan';
    },

    phoneNumber(): string {
        return '+1 (555) 014-8920';
    },

    webpageUrl(): string {
        return 'https://www.questpdf.com';
    },

    price(): string {
        return `$${(10 + Math.floor(Math.random() * 990)).toFixed(2)}`;
    },

    time(): string {
        return new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    },

    shortDate(): string {
        return new Date().toLocaleDateString('en-US');
    },

    longDate(): string {
        return new Date().toLocaleDateString('en-US', { dateStyle: 'long' });
    },

    dateTime(): string {
        return `${Placeholders.shortDate()} ${Placeholders.time()}`;
    },

    integer(): string {
        return String(Math.floor(Math.random() * 1000));
    },

    decimal(): string {
        return (Math.random() * 100).toFixed(2);
    },

    percent(): string {
        return `${Math.floor(Math.random() * 100)}%`;
    },

    backgroundColor(): Color {
        return PLACEHOLDER_BG_COLORS[Math.floor(Math.random() * PLACEHOLDER_BG_COLORS.length)];
    },

    color(): Color {
        return PLACEHOLDER_COLORS[Math.floor(Math.random() * PLACEHOLDER_COLORS.length)];
    },

    /**
     * Generates a gradient placeholder PNG buffer using pure Node zlib (no native graphics library).
     */
    image(width: number, height: number): Buffer {
        const scale = Math.max(width, height) > 64 ? 64 / Math.max(width, height) : 1;
        const w = Math.max(1, Math.round(width * scale));
        const h = Math.max(1, Math.round(height * scale));
        const c1 = Placeholders.backgroundColor();
        const c2 = Placeholders.color();

        const rowSize = 1 + w * 3;
        const raw = Buffer.alloc(rowSize * h);
        for (let y = 0; y < h; y++) {
            const rowStart = y * rowSize;
            raw[rowStart] = 0;
            const ty = h > 1 ? y / (h - 1) : 0;
            for (let x = 0; x < w; x++) {
                const tx = w > 1 ? x / (w - 1) : 0;
                const t = (tx + ty) / 2;
                const px = rowStart + 1 + x * 3;
                raw[px] = Math.round(c1.red + (c2.red - c1.red) * t);
                raw[px + 1] = Math.round(c1.green + (c2.green - c1.green) * t);
                raw[px + 2] = Math.round(c1.blue + (c2.blue - c1.blue) * t);
            }
        }

        const ihdr = Buffer.alloc(13);
        ihdr.writeUInt32BE(w, 0);
        ihdr.writeUInt32BE(h, 4);
        ihdr[8] = 8;
        ihdr[9] = 2;

        return Buffer.concat([
            Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
            pngChunk('IHDR', ihdr),
            pngChunk('IDAT', zlib.deflateSync(raw)),
            pngChunk('IEND', Buffer.alloc(0)),
        ]);
    },
} as const;
