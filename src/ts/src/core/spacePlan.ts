import { Size } from './size.js';

export enum SpacePlanType {
    Empty = 'Empty',
    Wrap = 'Wrap',
    PartialRender = 'PartialRender',
    FullRender = 'FullRender',
}

export class SpacePlan {
    readonly type: SpacePlanType;
    readonly width: number;
    readonly height: number;
    readonly wrapReason?: string;

    private constructor(type: SpacePlanType, width: number, height: number, wrapReason?: string) {
        if (!Number.isFinite(width) || !Number.isFinite(height)) {
            throw new RangeError(`SpacePlan dimensions must be finite, received (${width}, ${height}).`);
        }
        this.type = type;
        this.width = width;
        this.height = height;
        this.wrapReason = wrapReason;
    }

    static empty(): SpacePlan {
        return new SpacePlan(SpacePlanType.Empty, 0, 0);
    }

    static wrap(reason: string): SpacePlan {
        return new SpacePlan(SpacePlanType.Wrap, 0, 0, reason);
    }

    static partialRender(width: number, height: number): SpacePlan;
    static partialRender(size: Size): SpacePlan;
    static partialRender(widthOrSize: number | Size, height?: number): SpacePlan {
        if (widthOrSize instanceof Size) {
            return new SpacePlan(SpacePlanType.PartialRender, widthOrSize.width, widthOrSize.height);
        }
        return new SpacePlan(SpacePlanType.PartialRender, widthOrSize, height ?? 0);
    }

    static fullRender(width: number, height: number): SpacePlan;
    static fullRender(size: Size): SpacePlan;
    static fullRender(widthOrSize: number | Size, height?: number): SpacePlan {
        if (widthOrSize instanceof Size) {
            return new SpacePlan(SpacePlanType.FullRender, widthOrSize.width, widthOrSize.height);
        }
        return new SpacePlan(SpacePlanType.FullRender, widthOrSize, height ?? 0);
    }

    toSize(): Size {
        return new Size(this.width, this.height);
    }

    toString(): string {
        if (this.type === SpacePlanType.Wrap) {
            return `Wrap (${this.wrapReason ?? 'no reason'})`;
        }
        return `${this.type} (Width: ${this.width.toFixed(3)}, Height: ${this.height.toFixed(3)})`;
    }
}
