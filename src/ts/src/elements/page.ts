import { Color, type ColorInput } from '../core/color.js';
import { Colors } from '../core/colors.js';
import { DocumentComposeError } from '../core/errors.js';
import { ContentDirection } from '../core/metadata.js';
import { PageSize, PageSizes } from '../core/pageSizes.js';
import { SIZE_INFINITY } from '../core/size.js';
import { TextStyle } from '../core/textStyle.js';
import { Unit, toPoints } from '../core/unit.js';
import {
    ConstrainedElement,
    Container,
    ExtendElement,
    PaddingElement,
} from './containers.js';
import { Element, Empty, type IComponent, type IContainer } from './element.js';

export class PageComponent implements IComponent {
    contentDirection?: ContentDirection;
    defaultTextStyle: TextStyle = TextStyle.Default;

    minSize?: PageSize;
    maxSize?: PageSize;

    marginLeft = 0;
    marginRight = 0;
    marginTop = 0;
    marginBottom = 0;

    backgroundColor: Color = Colors.White;

    background: Element = Empty.instance;
    foreground: Element = Empty.instance;

    header: Element = Empty.instance;
    content: Element = Empty.instance;
    footer: Element = Empty.instance;

    compose(container: IContainer): void {
        if (!this.minSize && !this.maxSize) {
            this.minSize = PageSizes.A4;
            this.maxSize = PageSizes.A4;
        }

        let root: IContainer = container;
        if (this.contentDirection === ContentDirection.LeftToRight) {
            root = root.contentFromLeftToRight();
        } else if (this.contentDirection === ContentDirection.RightToLeft) {
            root = root.contentFromRightToLeft();
        }

        root = root
            .defaultTextStyle(TextStyle.LibraryDefault)
            .defaultTextStyle(this.defaultTextStyle);

        root.layers((layers) => {
            layers.layer().background(this.backgroundColor);

            layers.layer().repeat().element(this.background);

            let primary = layers.primaryLayer();
            primary = this.applyPageSizeConstraints(primary);
            primary = this.applyMargins(primary);

            primary.decoration((decoration) => {
                decoration.before().element(this.header);

                const contentSlot = this.applyConstantPageExtend(decoration.content());
                contentSlot.element(this.content);

                decoration.after().element(this.footer);
            });

            layers.layer().repeat().element(this.foreground);
        });
    }

    private applyPageSizeConstraints(container: IContainer): IContainer {
        const minPdfSize = 3;
        const minWidth = Math.max(this.minSize?.width ?? 0, minPdfSize);
        const minHeight = Math.max(this.minSize?.height ?? 0, minPdfSize);
        const maxWidth = Math.min(this.maxSize?.width ?? Number.POSITIVE_INFINITY, SIZE_INFINITY);
        const maxHeight = Math.min(this.maxSize?.height ?? Number.POSITIVE_INFINITY, SIZE_INFINITY);

        const constrained = new ConstrainedElement();
        constrained.minWidthValue = minWidth;
        constrained.maxWidthValue = maxWidth;
        constrained.minHeightValue = minHeight;
        constrained.maxHeightValue = maxHeight;
        constrained.enforceSizeWhenEmpty = true;

        container.element(constrained);
        return constrained;
    }

    private applyMargins(container: IContainer): IContainer {
        const padding = new PaddingElement();
        padding.left = this.marginLeft;
        padding.right = this.marginRight;
        padding.top = this.marginTop;
        padding.bottom = this.marginBottom;
        container.element(padding);
        return padding;
    }

    private applyConstantPageExtend(container: IContainer): IContainer {
        const extend = new ExtendElement();
        extend.extendHorizontalFlag =
            this.minSize !== undefined &&
            this.maxSize !== undefined &&
            this.minSize.width === this.maxSize.width;
        extend.extendVerticalFlag =
            this.minSize !== undefined &&
            this.maxSize !== undefined &&
            this.minSize.height === this.maxSize.height;
        extend.enforceWhenEmpty = true;

        if (!extend.extendHorizontalFlag && !extend.extendVerticalFlag) {
            return container;
        }
        container.element(extend);
        return extend;
    }
}

export class PageDescriptor {
    readonly page = new PageComponent();

    size(pageSize: PageSize): void;
    size(width: number, height: number, unit?: Unit): void;
    size(widthOrSize: number | PageSize, height?: number, unit: Unit = Unit.Point): void {
        const resolved =
            widthOrSize instanceof PageSize
                ? widthOrSize
                : new PageSize(widthOrSize, height ?? 0, unit);
        this.minSize(resolved);
        this.maxSize(resolved);
    }

    continuousSize(width: number, unit: Unit = Unit.Point): void {
        const pts = toPoints(width, unit);
        this.minSize(new PageSize(pts, 0));
        this.maxSize(new PageSize(pts, SIZE_INFINITY));
    }

    minSize(pageSize: PageSize): void {
        this.page.minSize = pageSize;
    }

    maxSize(pageSize: PageSize): void {
        this.page.maxSize = pageSize;
    }

    marginLeft(value: number, unit: Unit = Unit.Point): void {
        this.page.marginLeft = toPoints(value, unit);
    }

    marginRight(value: number, unit: Unit = Unit.Point): void {
        this.page.marginRight = toPoints(value, unit);
    }

    marginTop(value: number, unit: Unit = Unit.Point): void {
        this.page.marginTop = toPoints(value, unit);
    }

    marginBottom(value: number, unit: Unit = Unit.Point): void {
        this.page.marginBottom = toPoints(value, unit);
    }

    marginVertical(value: number, unit: Unit = Unit.Point): void {
        this.marginTop(value, unit);
        this.marginBottom(value, unit);
    }

    marginHorizontal(value: number, unit: Unit = Unit.Point): void {
        this.marginLeft(value, unit);
        this.marginRight(value, unit);
    }

    margin(value: number, unit: Unit = Unit.Point): void {
        this.marginVertical(value, unit);
        this.marginHorizontal(value, unit);
    }

    defaultTextStyle(styleOrUpdater: TextStyle | ((style: TextStyle) => TextStyle)): void {
        this.page.defaultTextStyle =
            typeof styleOrUpdater === 'function'
                ? styleOrUpdater(TextStyle.Default)
                : styleOrUpdater;
    }

    contentFromLeftToRight(): void {
        this.page.contentDirection = ContentDirection.LeftToRight;
    }

    contentFromRightToLeft(): void {
        this.page.contentDirection = ContentDirection.RightToLeft;
    }

    pageColor(color: ColorInput): void {
        this.page.backgroundColor = Color.parse(color);
    }

    background(): IContainer;
    background(handler: (container: IContainer) => void): void;
    background(handler?: (container: IContainer) => void): IContainer | void {
        if (this.page.background !== Empty.instance) {
            throw new DocumentComposeError("The 'Page.background' slot has already been defined.");
        }
        const container = new Container();
        this.page.background = container;
        if (handler) {
            handler(container);
            return;
        }
        return container;
    }

    foreground(): IContainer;
    foreground(handler: (container: IContainer) => void): void;
    foreground(handler?: (container: IContainer) => void): IContainer | void {
        if (this.page.foreground !== Empty.instance) {
            throw new DocumentComposeError("The 'Page.foreground' slot has already been defined.");
        }
        const container = new Container();
        this.page.foreground = container;
        if (handler) {
            handler(container);
            return;
        }
        return container;
    }

    header(): IContainer;
    header(handler: (container: IContainer) => void): void;
    header(handler?: (container: IContainer) => void): IContainer | void {
        if (this.page.header !== Empty.instance) {
            throw new DocumentComposeError("The 'Page.header' slot has already been defined.");
        }
        const container = new Container();
        this.page.header = container;
        if (handler) {
            handler(container);
            return;
        }
        return container;
    }

    content(): IContainer;
    content(handler: (container: IContainer) => void): void;
    content(handler?: (container: IContainer) => void): IContainer | void {
        if (this.page.content !== Empty.instance) {
            throw new DocumentComposeError("The 'Page.content' slot has already been defined.");
        }
        const container = new Container();
        this.page.content = container;
        if (handler) {
            handler(container);
            return;
        }
        return container;
    }

    footer(): IContainer;
    footer(handler: (container: IContainer) => void): void;
    footer(handler?: (container: IContainer) => void): IContainer | void {
        if (this.page.footer !== Empty.instance) {
            throw new DocumentComposeError("The 'Page.footer' slot has already been defined.");
        }
        const container = new Container();
        this.page.footer = container;
        if (handler) {
            handler(container);
            return;
        }
        return container;
    }

    repeatingHeader(): IContainer;
    repeatingHeader(handler: (container: IContainer) => void): void;
    repeatingHeader(handler?: (container: IContainer) => void): IContainer | void {
        return handler ? this.header(handler) : this.header();
    }

    repeatingFooter(): IContainer;
    repeatingFooter(handler: (container: IContainer) => void): void;
    repeatingFooter(handler?: (container: IContainer) => void): IContainer | void {
        return handler ? this.footer(handler) : this.footer();
    }

    backgroundLayer(): IContainer;
    backgroundLayer(handler: (container: IContainer) => void): void;
    backgroundLayer(handler?: (container: IContainer) => void): IContainer | void {
        return handler ? this.background(handler) : this.background();
    }

    foregroundLayer(): IContainer;
    foregroundLayer(handler: (container: IContainer) => void): void;
    foregroundLayer(handler?: (container: IContainer) => void): IContainer | void {
        return handler ? this.foreground(handler) : this.foreground();
    }
}
