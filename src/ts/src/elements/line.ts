import { Color, type ColorInput } from '../core/color.js';
import { Colors } from '../core/colors.js';
import { Position, Size, isGreaterThan } from '../core/size.js';
import { SpacePlan } from '../core/spacePlan.js';
import { Element, type ILineDescriptor, type IStateful } from './element.js';

export enum LineType {
    Vertical = 'Vertical',
    Horizontal = 'Horizontal',
}

export class LineElement extends Element implements IStateful {
    type: LineType = LineType.Horizontal;
    color: Color = Colors.Black;
    thickness = 1;
    dashPattern: number[] = [];
    gradientColors: Color[] = [];

    private isRendered = false;

    override measure(availableSpace: Size): SpacePlan {
        if (this.isRendered) {
            return SpacePlan.empty();
        }
        if (availableSpace.isNegative()) {
            return SpacePlan.wrap('The available space is negative.');
        }

        if (this.type === LineType.Vertical) {
            if (isGreaterThan(this.thickness, availableSpace.width)) {
                return SpacePlan.wrap('The line thickness is greater than the available horizontal space.');
            }
            return SpacePlan.fullRender(this.thickness, 0);
        }

        if (isGreaterThan(this.thickness, availableSpace.height)) {
            return SpacePlan.wrap('The line thickness is greater than the available vertical space.');
        }
        return SpacePlan.fullRender(0, this.thickness);
    }

    override draw(availableSpace: Size): void {
        if (this.isRendered) {
            return;
        }

        const start = Position.Zero;
        const end =
            this.type === LineType.Vertical
                ? new Position(0, availableSpace.height)
                : new Position(availableSpace.width, 0);

        const offset =
            this.type === LineType.Vertical
                ? new Position(this.thickness / 2, 0)
                : new Position(0, this.thickness / 2);

        this.canvas.translate(offset);
        this.canvas.drawLine(
            start,
            end,
            this.color,
            this.thickness,
            this.dashPattern,
            this.gradientColors,
        );
        this.canvas.translate(offset.reverse());

        this.isRendered = true;
    }

    resetState(): void {
        this.isRendered = false;
    }

    getState(): boolean {
        return this.isRendered;
    }

    setState(state: unknown): void {
        this.isRendered = Boolean(state);
    }
}

export class LineDescriptor implements ILineDescriptor {
    constructor(private readonly lineElement: LineElement) {}

    lineColor(color: ColorInput): this {
        this.lineElement.color = Color.parse(color);
        return this;
    }

    lineDashPattern(pattern: number[]): this {
        if (pattern.length === 0 || pattern.some((x) => x <= 0 || !Number.isFinite(x))) {
            throw new RangeError('Line dash pattern must contain positive finite numbers.');
        }
        this.lineElement.dashPattern = [...pattern];
        return this;
    }

    lineLinearGradient(colors: ColorInput[]): this {
        if (colors.length === 0) {
            throw new RangeError('Line linear gradient colors cannot be empty.');
        }
        this.lineElement.gradientColors = colors.map((c) => Color.parse(c));
        return this;
    }
}
