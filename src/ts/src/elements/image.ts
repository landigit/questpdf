import { AspectRatioOption, ContentDirection } from '../core/metadata.js';
import { Position, SIZE_EPSILON, Size } from '../core/size.js';
import { SpacePlan, SpacePlanType } from '../core/spacePlan.js';
import {
    BaseContainer,
    Element,
    type IContentDirectionAware,
    type IImageDescriptor,
    type IStateful,
    isEmptyElement,
} from './element.js';

export class AspectRatioElement extends BaseContainer implements IContentDirectionAware {
    contentDirection?: ContentDirection = undefined;
    ratio = 0;
    option: AspectRatioOption = AspectRatioOption.FitWidth;

    override measure(availableSpace: Size): SpacePlan {
        if (this.ratio === 0) {
            const childPlan = super.measure(availableSpace);
            if (childPlan.type === SpacePlanType.Wrap) {
                return childPlan;
            }
            if (childPlan.type === SpacePlanType.Empty) {
                return SpacePlan.empty();
            }
            return SpacePlan.fullRender(availableSpace);
        }

        if (isEmptyElement(this.child)) {
            return SpacePlan.empty();
        }
        if (availableSpace.isCloseToZero()) {
            return SpacePlan.wrap('The available space is zero.');
        }

        const targetSize = this.getTargetSize(availableSpace);
        if (targetSize.height > availableSpace.height + SIZE_EPSILON) {
            return SpacePlan.wrap(
                'To preserve the target aspect ratio, the content requires more vertical space than available.',
            );
        }
        if (targetSize.width > availableSpace.width + SIZE_EPSILON) {
            return SpacePlan.wrap(
                'To preserve the target aspect ratio, the content requires more horizontal space than available.',
            );
        }

        const childPlan = super.measure(targetSize);
        if (childPlan.type === SpacePlanType.Wrap) {
            return childPlan;
        }
        if (childPlan.type === SpacePlanType.Empty) {
            return SpacePlan.empty();
        }
        if (childPlan.type === SpacePlanType.PartialRender) {
            return SpacePlan.partialRender(targetSize);
        }
        return SpacePlan.fullRender(targetSize);
    }

    override draw(availableSpace: Size): void {
        const size = this.getTargetSize(availableSpace);
        const dir = this.contentDirection ?? ContentDirection.LeftToRight;
        const offset =
            dir === ContentDirection.LeftToRight
                ? Position.Zero
                : new Position(availableSpace.width - size.width, 0);

        this.canvas.translate(offset);
        super.draw(size);
        this.canvas.translate(offset.reverse());
    }

    private getTargetSize(availableSpace: Size): Size {
        if (this.ratio <= 0 || availableSpace.height <= 0) {
            return availableSpace;
        }

        const spaceRatio = availableSpace.width / availableSpace.height;
        const fitHeight = new Size(availableSpace.height * this.ratio, availableSpace.height);
        const fitWidth = new Size(availableSpace.width, availableSpace.width / this.ratio);

        switch (this.option) {
            case AspectRatioOption.FitWidth:
                return fitWidth;
            case AspectRatioOption.FitHeight:
                return fitHeight;
            case AspectRatioOption.FitArea:
                return this.ratio < spaceRatio ? fitHeight : fitWidth;
        }
    }
}

export class ImageElement extends Element implements IStateful {
    source: Buffer | string;
    private isRendered = false;
    private cachedRatio?: number;

    constructor(source: Buffer | string) {
        super();
        this.source = source;
    }

    getIntrinsicAspectRatio(): number {
        if (this.cachedRatio !== undefined) {
            return this.cachedRatio;
        }
        const dims = this.canvas.measureImage(this.source);
        this.cachedRatio = dims.height > 0 ? dims.width / dims.height : 1;
        return this.cachedRatio;
    }

    override measure(availableSpace: Size): SpacePlan {
        if (this.isRendered) {
            return SpacePlan.empty();
        }
        if (availableSpace.isNegative()) {
            return SpacePlan.wrap('The available space is negative.');
        }
        return SpacePlan.fullRender(Size.Zero);
    }

    override draw(availableSpace: Size): void {
        if (this.isRendered) {
            return;
        }
        this.canvas.drawImage(this.source, Position.Zero, availableSpace);
        this.isRendered = true;
    }

    resetState(): void {
        this.isRendered = false;
    }
}

/**
 * Wrapper element that lazily resolves image intrinsic aspect ratio once canvas is injected.
 */
export class AutoAspectRatioImage extends AspectRatioElement {
    private readonly imageElement: ImageElement;
    private explicitOption?: AspectRatioOption;
    private unproportional = false;

    constructor(imageElement: ImageElement, defaultOption: AspectRatioOption) {
        super();
        this.imageElement = imageElement;
        this.child = imageElement;
        this.option = defaultOption;
    }

    setOption(option: AspectRatioOption): void {
        this.unproportional = false;
        this.explicitOption = option;
        this.option = option;
    }

    setUnproportional(): void {
        this.unproportional = true;
        this.ratio = 0;
    }

    override measure(availableSpace: Size): SpacePlan {
        if (!this.unproportional) {
            this.ratio = this.imageElement.getIntrinsicAspectRatio();
            if (this.explicitOption !== undefined) {
                this.option = this.explicitOption;
            }
        }
        return super.measure(availableSpace);
    }

    override draw(availableSpace: Size): void {
        if (!this.unproportional) {
            this.ratio = this.imageElement.getIntrinsicAspectRatio();
        }
        super.draw(availableSpace);
    }
}

export class ImageDescriptor implements IImageDescriptor {
    constructor(private readonly wrapper: AutoAspectRatioImage) {}

    fitWidth(): this {
        this.wrapper.setOption(AspectRatioOption.FitWidth);
        return this;
    }

    fitHeight(): this {
        this.wrapper.setOption(AspectRatioOption.FitHeight);
        return this;
    }

    fitArea(): this {
        this.wrapper.setOption(AspectRatioOption.FitArea);
        return this;
    }

    fitUnproportionally(): this {
        this.wrapper.setUnproportional();
        return this;
    }
}
