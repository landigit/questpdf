export const SIZE_EPSILON = 0.01;
export const SIZE_INFINITY = 14_400;

export class Size {
    static readonly Zero = new Size(0, 0);
    static readonly Max = new Size(SIZE_INFINITY, SIZE_INFINITY);

    readonly width: number;
    readonly height: number;

    constructor(width: number, height: number) {
        if (!Number.isFinite(width) || !Number.isFinite(height)) {
            throw new RangeError(`Size dimensions must be finite numbers, received (${width}, ${height}).`);
        }
        this.width = width;
        this.height = height;
    }

    static equal(first: Size, second: Size): boolean {
        return (
            Math.abs(first.width - second.width) <= SIZE_EPSILON &&
            Math.abs(first.height - second.height) <= SIZE_EPSILON
        );
    }

    isNegative(): boolean {
        return this.width < -SIZE_EPSILON || this.height < -SIZE_EPSILON;
    }

    isCloseToZero(): boolean {
        return Math.abs(this.width) <= SIZE_EPSILON || Math.abs(this.height) <= SIZE_EPSILON;
    }

    toString(): string {
        return `(Width: ${this.width.toFixed(3)}, Height: ${this.height.toFixed(3)})`;
    }
}

export class Position {
    static readonly Zero = new Position(0, 0);

    readonly x: number;
    readonly y: number;

    constructor(x: number, y: number) {
        this.x = x;
        this.y = y;
    }

    reverse(): Position {
        return new Position(-this.x, -this.y);
    }
}

export function isGreaterThan(left: number, right: number): boolean {
    return left > right + SIZE_EPSILON;
}

export function isLessThan(left: number, right: number): boolean {
    return left < right - SIZE_EPSILON;
}
