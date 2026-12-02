/**
 * Represents an ARGB color (0xAARRGGBB).
 * Can be constructed directly or resolved from hex strings (#RGB, #ARGB, #RRGGBB, #AARRGGBB).
 */
export class Color {
    readonly hex: number;

    constructor(hex: number) {
        this.hex = hex >>> 0;
    }

    get alpha(): number {
        return (this.hex >>> 24) & 0xff;
    }

    get red(): number {
        return (this.hex >>> 16) & 0xff;
    }

    get green(): number {
        return (this.hex >>> 8) & 0xff;
    }

    get blue(): number {
        return this.hex & 0xff;
    }

    get isTransparent(): boolean {
        return this.alpha === 0;
    }

    get alphaRatio(): number {
        return this.alpha / 255;
    }

    toRgbTuple(): [number, number, number] {
        return [this.red, this.green, this.blue];
    }

    toHexString(includeAlpha = false): string {
        const r = this.red.toString(16).padStart(2, '0');
        const g = this.green.toString(16).padStart(2, '0');
        const b = this.blue.toString(16).padStart(2, '0');
        if (!includeAlpha) {
            return `#${r}${g}${b}`.toUpperCase();
        }
        const a = this.alpha.toString(16).padStart(2, '0');
        return `#${a}${r}${g}${b}`.toUpperCase();
    }

    /**
     * Returns a copy of this color with adjusted alpha (0..255 integer or 0..1 fraction when `normalized` is true).
     */
    withAlpha(alpha: number, normalized = false): Color {
        let byteAlpha: number;
        if (normalized || (alpha > 0 && alpha < 1)) {
            if (alpha < 0 || alpha > 1) {
                throw new RangeError('Normalized alpha must be between 0 and 1.');
            }
            byteAlpha = Math.round(alpha * 255);
        } else {
            if (alpha < 0 || alpha > 255) {
                throw new RangeError('Alpha value must be between 0 and 255.');
            }
            byteAlpha = Math.round(alpha);
        }
        const newHex = ((this.hex & 0x00ffffff) | ((byteAlpha & 0xff) << 24)) >>> 0;
        return new Color(newHex);
    }

    equals(other: Color): boolean {
        return this.hex === other.hex;
    }

    toString(): string {
        return this.toHexString(this.alpha !== 255);
    }

    static fromRGB(red: number, green: number, blue: number): Color {
        return Color.fromARGB(255, red, green, blue);
    }

    static fromARGB(alpha: number, red: number, green: number, blue: number): Color {
        const a = clampByte(alpha);
        const r = clampByte(red);
        const g = clampByte(green);
        const b = clampByte(blue);
        return new Color(((a << 24) | (r << 16) | (g << 8) | b) >>> 0);
    }

    static fromHex(input: string): Color {
        if (typeof input !== 'string') {
            throw new TypeError('Color hex must be a string.');
        }

        const raw = input.trim().replace(/^#/, '');
        if (!/^[0-9a-fA-F]+$/.test(raw)) {
            throw new Error(`Invalid hex color string: "${input}".`);
        }

        if (raw.length === 3) {
            const [r, g, b] = raw.split('').map((c) => parseInt(c + c, 16));
            return Color.fromRGB(r, g, b);
        }

        if (raw.length === 4) {
            const [a, r, g, b] = raw.split('').map((c) => parseInt(c + c, 16));
            return Color.fromARGB(a, r, g, b);
        }

        if (raw.length === 6) {
            const value = parseInt(raw, 16);
            return new Color((0xff000000 | value) >>> 0);
        }

        if (raw.length === 8) {
            const value = parseInt(raw, 16);
            return new Color(value >>> 0);
        }

        throw new Error(`Hex color "${input}" must have 3, 4, 6, or 8 hex digits.`);
    }

    static parse(input: ColorInput): Color {
        if (input instanceof Color) {
            return input;
        }
        if (typeof input === 'string') {
            return Color.fromHex(input);
        }
        if (typeof input === 'number') {
            const hex = input <= 0x00ffffff ? (input | 0xff000000) >>> 0 : input >>> 0;
            return new Color(hex);
        }
        throw new TypeError(`Unsupported color input: ${String(input)}`);
    }
}

export type ColorInput = Color | string | number;

function clampByte(value: number): number {
    if (!Number.isFinite(value) || value < 0 || value > 255) {
        throw new RangeError(`Color channel must be between 0 and 255, received ${value}.`);
    }
    return Math.round(value);
}
