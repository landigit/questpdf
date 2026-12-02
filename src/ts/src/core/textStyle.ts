import { Color, type ColorInput } from './color.js';
import { Colors } from './colors.js';
import { FontWeight } from './fontManager.js';
import { TextDecorationStyle } from './metadata.js';

export enum FontPosition {
    Normal = 'Normal',
    Subscript = 'Subscript',
    Superscript = 'Superscript',
}

export enum TextDirection {
    Auto = 'Auto',
    LeftToRight = 'LeftToRight',
    RightToLeft = 'RightToLeft',
}

export interface TextStyleValues {
    color?: Color;
    backgroundColor?: Color;
    decorationColor?: Color;
    fontFamilies?: string[];
    size?: number;
    lineHeight?: number;
    letterSpacing?: number;
    wordSpacing?: number;
    fontWeight?: FontWeight;
    fontPosition?: FontPosition;
    isItalic?: boolean;
    breakAnywhere?: boolean;
    hasStrikethrough?: boolean;
    hasUnderline?: boolean;
    hasOverline?: boolean;
    decorationStyle?: TextDecorationStyle;
    decorationThickness?: number;
    direction?: TextDirection;
    hyperlink?: string;
    fontFeatures?: Readonly<Record<string, boolean>>;
}

export interface ResolvedTextStyle {
    color: Color;
    backgroundColor: Color;
    decorationColor: Color;
    fontFamilies: string[];
    size: number;
    baseSize: number;
    lineHeight: number;
    letterSpacing: number;
    wordSpacing: number;
    fontWeight: FontWeight;
    fontPosition: FontPosition;
    isItalic: boolean;
    breakAnywhere: boolean;
    hasStrikethrough: boolean;
    hasUnderline: boolean;
    hasOverline: boolean;
    decorationStyle: TextDecorationStyle;
    decorationThickness: number;
    direction: TextDirection;
    hyperlink?: string;
    fontFeatures: string[];
}

/**
 * Immutable fluent text style descriptor mirroring QuestPDF's TextStyle.
 */
export class TextStyle {
    static readonly Default = new TextStyle({});

    static readonly LibraryDefault = new TextStyle({
        color: Colors.Black,
        backgroundColor: Colors.Transparent,
        decorationColor: Colors.Black,
        fontFamilies: ['Lato'],
        size: 12,
        lineHeight: 0,
        letterSpacing: 0,
        wordSpacing: 0,
        fontWeight: FontWeight.Normal,
        fontPosition: FontPosition.Normal,
        isItalic: false,
        breakAnywhere: false,
        hasStrikethrough: false,
        hasUnderline: false,
        hasOverline: false,
        decorationStyle: TextDecorationStyle.Solid,
        decorationThickness: 1,
        direction: TextDirection.Auto,
    });

    readonly values: Readonly<TextStyleValues>;

    constructor(values: TextStyleValues = {}) {
        this.values = {
            ...values,
            fontFamilies: values.fontFamilies ? [...values.fontFamilies] : undefined,
        };
    }

    private cloneWith(patch: Partial<TextStyleValues>): TextStyle {
        return new TextStyle({
            ...this.values,
            ...patch,
        });
    }

    fontColor(color: ColorInput): TextStyle {
        const parsed = Color.parse(color);
        return this.cloneWith({ color: parsed, decorationColor: this.values.decorationColor ?? parsed });
    }

    backgroundColor(color: ColorInput): TextStyle {
        return this.cloneWith({ backgroundColor: Color.parse(color) });
    }

    fontFamily(...families: string[]): TextStyle {
        if (families.length === 0) return this;
        return this.cloneWith({ fontFamilies: families });
    }

    fontSize(value: number): TextStyle {
        if (value <= 0) {
            throw new RangeError('Font size must be greater than 0.');
        }
        return this.cloneWith({ size: value });
    }

    lineHeight(factor: number): TextStyle {
        if (factor < 0) {
            throw new RangeError('Line height must be greater than or equal to 0.');
        }
        return this.cloneWith({ lineHeight: factor });
    }

    letterSpacing(value: number): TextStyle {
        return this.cloneWith({ letterSpacing: value });
    }

    wordSpacing(value: number): TextStyle {
        return this.cloneWith({ wordSpacing: value });
    }

    italic(value = true): TextStyle {
        return this.cloneWith({ isItalic: value });
    }

    breakAnywhere(value = true): TextStyle {
        return this.cloneWith({ breakAnywhere: value });
    }

    underline(value = true): TextStyle {
        return this.cloneWith({ hasUnderline: value });
    }

    strikethrough(value = true): TextStyle {
        return this.cloneWith({ hasStrikethrough: value });
    }

    overline(value = true): TextStyle {
        return this.cloneWith({ hasOverline: value });
    }

    decorationSolid(): TextStyle {
        return this.cloneWith({ decorationStyle: TextDecorationStyle.Solid });
    }

    decorationDouble(): TextStyle {
        return this.cloneWith({ decorationStyle: TextDecorationStyle.Double });
    }

    decorationDotted(): TextStyle {
        return this.cloneWith({ decorationStyle: TextDecorationStyle.Dotted });
    }

    decorationDashed(): TextStyle {
        return this.cloneWith({ decorationStyle: TextDecorationStyle.Dashed });
    }

    decorationWavy(): TextStyle {
        return this.cloneWith({ decorationStyle: TextDecorationStyle.Wavy });
    }

    decorationColor(color: ColorInput): TextStyle {
        return this.cloneWith({ decorationColor: Color.parse(color) });
    }

    decorationThickness(factor: number): TextStyle {
        return this.cloneWith({ decorationThickness: factor });
    }

    weight(fontWeight: FontWeight): TextStyle {
        return this.cloneWith({ fontWeight });
    }

    thin(): TextStyle {
        return this.weight(FontWeight.Thin);
    }

    extraLight(): TextStyle {
        return this.weight(FontWeight.ExtraLight);
    }

    light(): TextStyle {
        return this.weight(FontWeight.Light);
    }

    normalWeight(): TextStyle {
        return this.weight(FontWeight.Normal);
    }

    medium(): TextStyle {
        return this.weight(FontWeight.Medium);
    }

    semiBold(): TextStyle {
        return this.weight(FontWeight.SemiBold);
    }

    bold(): TextStyle {
        return this.weight(FontWeight.Bold);
    }

    extraBold(): TextStyle {
        return this.weight(FontWeight.ExtraBold);
    }

    black(): TextStyle {
        return this.weight(FontWeight.Black);
    }

    extraBlack(): TextStyle {
        return this.weight(FontWeight.ExtraBlack);
    }

    subscript(): TextStyle {
        return this.cloneWith({ fontPosition: FontPosition.Subscript });
    }

    superscript(): TextStyle {
        return this.cloneWith({ fontPosition: FontPosition.Superscript });
    }

    normalPosition(): TextStyle {
        return this.cloneWith({ fontPosition: FontPosition.Normal });
    }

    directionAuto(): TextStyle {
        return this.cloneWith({ direction: TextDirection.Auto });
    }

    directionFromLeftToRight(): TextStyle {
        return this.cloneWith({ direction: TextDirection.LeftToRight });
    }

    directionFromRightToLeft(): TextStyle {
        return this.cloneWith({ direction: TextDirection.RightToLeft });
    }

    enableFontFeature(featureName: string): TextStyle {
        return this.cloneWith({
            fontFeatures: { ...(this.values.fontFeatures ?? {}), [featureName]: true },
        });
    }

    disableFontFeature(featureName: string): TextStyle {
        return this.cloneWith({
            fontFeatures: { ...(this.values.fontFeatures ?? {}), [featureName]: false },
        });
    }

    fallback(styleOrUpdater: TextStyle | ((style: TextStyle) => TextStyle) = TextStyle.Default): TextStyle {
        const fb =
            typeof styleOrUpdater === 'function' ? styleOrUpdater(TextStyle.Default) : styleOrUpdater;
        return this.applyFallback(fb);
    }

    hyperlink(url: string): TextStyle {
        return this.cloneWith({ hyperlink: url });
    }

    /**
     * Merges a parent fallback style into this style for any unset properties.
     */
    applyFallback(fallback: TextStyle): TextStyle {
        const a = this.values;
        const b = fallback.values;
        return new TextStyle({
            color: a.color ?? b.color,
            backgroundColor: a.backgroundColor ?? b.backgroundColor,
            decorationColor: a.decorationColor ?? b.decorationColor,
            fontFamilies: a.fontFamilies ?? b.fontFamilies,
            size: a.size ?? b.size,
            lineHeight: a.lineHeight ?? b.lineHeight,
            letterSpacing: a.letterSpacing ?? b.letterSpacing,
            wordSpacing: a.wordSpacing ?? b.wordSpacing,
            fontWeight: a.fontWeight ?? b.fontWeight,
            fontPosition: a.fontPosition ?? b.fontPosition,
            isItalic: a.isItalic ?? b.isItalic,
            breakAnywhere: a.breakAnywhere ?? b.breakAnywhere,
            hasStrikethrough: a.hasStrikethrough ?? b.hasStrikethrough,
            hasUnderline: a.hasUnderline ?? b.hasUnderline,
            hasOverline: a.hasOverline ?? b.hasOverline,
            decorationStyle: a.decorationStyle ?? b.decorationStyle,
            decorationThickness: a.decorationThickness ?? b.decorationThickness,
            direction: a.direction ?? b.direction,
            hyperlink: a.hyperlink ?? b.hyperlink,
            fontFeatures:
                a.fontFeatures || b.fontFeatures
                    ? { ...(b.fontFeatures ?? {}), ...(a.fontFeatures ?? {}) }
                    : undefined,
        });
    }

    resolve(): ResolvedTextStyle {
        const merged = this.applyFallback(TextStyle.LibraryDefault).values;
        const baseSize = merged.size ?? 12;
        const position = merged.fontPosition ?? FontPosition.Normal;
        const effectiveSize =
            position === FontPosition.Normal ? baseSize : Math.max(1, baseSize * 0.65);
        const fontFeatures = Object.entries(merged.fontFeatures ?? {})
            .filter(([, enabled]) => enabled)
            .map(([tag]) => tag);

        return {
            color: merged.color ?? Colors.Black,
            backgroundColor: merged.backgroundColor ?? Colors.Transparent,
            decorationColor: merged.decorationColor ?? merged.color ?? Colors.Black,
            fontFamilies: merged.fontFamilies ?? ['Lato'],
            size: effectiveSize,
            baseSize,
            lineHeight: merged.lineHeight ?? 0,
            letterSpacing: merged.letterSpacing ?? 0,
            wordSpacing: merged.wordSpacing ?? 0,
            fontWeight: merged.fontWeight ?? FontWeight.Normal,
            fontPosition: position,
            isItalic: merged.isItalic ?? false,
            breakAnywhere: merged.breakAnywhere ?? false,
            hasStrikethrough: merged.hasStrikethrough ?? false,
            hasUnderline: merged.hasUnderline ?? false,
            hasOverline: merged.hasOverline ?? false,
            decorationStyle: merged.decorationStyle ?? TextDecorationStyle.Solid,
            decorationThickness: merged.decorationThickness ?? 1,
            direction: merged.direction ?? TextDirection.Auto,
            hyperlink: merged.hyperlink,
            fontFeatures,
        };
    }
}
