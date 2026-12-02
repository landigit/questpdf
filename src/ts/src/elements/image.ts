import fs from 'node:fs';
import { Color } from '../core/color.js';
import {
    AspectRatioOption,
    ContentDirection,
    ImageCompressionQuality,
} from '../core/metadata.js';
import type { IPageContext } from '../core/pageContext.js';
import { Position, SIZE_EPSILON, Size } from '../core/size.js';
import { SpacePlan, SpacePlanType } from '../core/spacePlan.js';
import {
    BaseContainer,
    type DynamicImageContext,
    Element,
    type IContentDirectionAware,
    type IDynamicImageDescriptor,
    type IImageDescriptor,
    type IPageContextAware,
    type IStateful,
    type ISvgDescriptor,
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

export interface IntrinsicAspectElement extends Element {
    getIntrinsicAspectRatio(): number;
}

export interface ImageQualityTarget {
    useOriginalImageFlag: boolean;
    targetDpi?: number;
    compressionQuality?: ImageCompressionQuality;
}

export class ImageElement
    extends Element
    implements IStateful, IntrinsicAspectElement, ImageQualityTarget
{
    source: Buffer | string;
    useOriginalImageFlag = false;
    targetDpi?: number;
    compressionQuality?: ImageCompressionQuality;
    private isRendered = false;
    private cachedRatio?: number;

    constructor(source: Buffer | string) {
        super();
        this.source = source;
    }

    getIntrinsicAspectRatio(): number {
        if (this.cachedRatio === undefined) {
            const dims = this.canvas.measureImage(this.source);
            this.cachedRatio = dims.height > 0 ? dims.width / dims.height : 1;
        }
        return this.cachedRatio;
    }

    override measure(availableSpace: Size): SpacePlan {
        if (this.isRendered) return SpacePlan.empty();
        if (availableSpace.isNegative()) return SpacePlan.wrap('The available space is negative.');
        return SpacePlan.fullRender(Size.Zero);
    }

    override draw(availableSpace: Size): void {
        if (this.isRendered) return;
        this.canvas.drawImage(this.source, Position.Zero, availableSpace, {
            useOriginalImage: this.useOriginalImageFlag,
            targetDpi: this.targetDpi,
            compressionQuality: this.compressionQuality,
        });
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

export class SvgImageElement extends Element implements IStateful, IntrinsicAspectElement {
    readonly svgContent: string;
    private isRendered = false;
    private cachedRatio?: number;

    constructor(svgContentOrPath: string) {
        super();
        const trimmed = svgContentOrPath.trimStart();
        this.svgContent = trimmed.startsWith('<')
            ? svgContentOrPath
            : fs.readFileSync(svgContentOrPath, 'utf8');
    }

    getIntrinsicAspectRatio(): number {
        if (this.cachedRatio === undefined) {
            const dims = this.canvas.measureSvg(this.svgContent);
            this.cachedRatio = dims.height > 0 ? dims.width / dims.height : 1;
        }
        return this.cachedRatio;
    }

    override measure(availableSpace: Size): SpacePlan {
        if (this.isRendered) return SpacePlan.empty();
        if (availableSpace.isNegative()) return SpacePlan.wrap('The available space is negative.');
        return SpacePlan.fullRender(Size.Zero);
    }

    override draw(availableSpace: Size): void {
        if (this.isRendered) return;
        this.canvas.drawSvg(this.svgContent, Position.Zero, availableSpace);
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

export class SvgPathElement extends Element implements IStateful {
    private isRendered = false;

    constructor(
        readonly pathData: string,
        readonly fillColor: Color,
    ) {
        super();
    }

    override measure(availableSpace: Size): SpacePlan {
        if (this.isRendered) return SpacePlan.empty();
        if (availableSpace.isNegative()) return SpacePlan.wrap('The available space is negative.');
        return SpacePlan.fullRender(Size.Zero);
    }

    override draw(_availableSpace: Size): void {
        if (this.isRendered) return;
        this.canvas.drawSvgPath(this.pathData, this.fillColor);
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

export class DynamicMediaElement
    extends Element
    implements IStateful, IPageContextAware, ImageQualityTarget
{
    pageContext!: IPageContext;
    useOriginalImageFlag = false;
    targetDpi?: number;
    compressionQuality?: ImageCompressionQuality;
    private isRendered = false;

    constructor(
        private readonly kind: 'image' | 'svg',
        private readonly generator: (context: DynamicImageContext) => Buffer | string,
    ) {
        super();
    }

    override measure(availableSpace: Size): SpacePlan {
        if (this.isRendered) return SpacePlan.empty();
        if (availableSpace.isNegative()) return SpacePlan.wrap('The available space is negative.');
        return SpacePlan.fullRender(Size.Zero);
    }

    override draw(availableSpace: Size): void {
        if (this.isRendered) return;
        const output = this.generator({
            availableSize: availableSpace,
            pageNumber: this.pageContext.currentPage,
            totalPages: this.pageContext.isInitialRenderingPhase
                ? 1
                : this.pageContext.documentLength,
        });
        if (this.kind === 'image') {
            this.canvas.drawImage(output, Position.Zero, availableSpace, {
                useOriginalImage: this.useOriginalImageFlag,
                targetDpi: this.targetDpi,
                compressionQuality: this.compressionQuality,
            });
        } else {
            this.canvas.drawSvg(String(output), Position.Zero, availableSpace);
        }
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

/**
 * Shared wrapper that resolves intrinsic aspect ratio for raster images and SVGs once canvas is injected.
 */
export class AutoAspectRatioMedia extends AspectRatioElement {
    private explicitOption?: AspectRatioOption;
    private unproportional = false;

    constructor(
        private readonly mediaElement: IntrinsicAspectElement,
        defaultOption: AspectRatioOption,
    ) {
        super();
        this.child = mediaElement;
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
            this.ratio = this.mediaElement.getIntrinsicAspectRatio();
            if (this.explicitOption !== undefined) {
                this.option = this.explicitOption;
            }
        }
        return super.measure(availableSpace);
    }

    override draw(availableSpace: Size): void {
        if (!this.unproportional) {
            this.ratio = this.mediaElement.getIntrinsicAspectRatio();
        }
        super.draw(availableSpace);
    }
}

export class DynamicImageDescriptor implements IDynamicImageDescriptor {
    constructor(protected readonly target?: ImageQualityTarget) {}

    useOriginalImage(value = true): this {
        if (this.target) {
            this.target.useOriginalImageFlag = value;
        }
        return this;
    }

    withRasterDpi(dpi: number): this {
        if (!Number.isFinite(dpi) || dpi <= 0) {
            throw new RangeError('Raster DPI must be greater than 0.');
        }
        if (this.target) {
            // shortcut: pure-JS PDFKit embeds original raster bytes without Skia resampling; upgrade with sharp/canvas if server-side downsampling is required.
            this.target.targetDpi = dpi;
        }
        return this;
    }

    withCompressionQuality(quality: ImageCompressionQuality): this {
        if (this.target) {
            this.target.compressionQuality = quality;
        }
        return this;
    }
}

export class MediaAspectRatioDescriptor
    extends DynamicImageDescriptor
    implements IImageDescriptor, ISvgDescriptor
{
    constructor(
        private readonly wrapper: AutoAspectRatioMedia,
        qualityTarget?: ImageQualityTarget,
    ) {
        super(qualityTarget);
    }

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
