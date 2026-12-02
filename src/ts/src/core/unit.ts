/**
 * Measurement units supported across QuestPDF-TS layouts.
 * Internally all coordinates and dimensions are converted to PDF points (1 inch = 72 points).
 */
export enum Unit {
    Point = 'Point',
    Meter = 'Meter',
    Centimetre = 'Centimetre',
    Millimetre = 'Millimetre',
    Feet = 'Feet',
    Inch = 'Inch',
    Mil = 'Mil',
}

const INCH_TO_CENTIMETRE = 2.54;
const INCH_TO_POINTS = 72;

export function getUnitConversionFactor(unit: Unit): number {
    switch (unit) {
        case Unit.Point:
            return 1;
        case Unit.Meter:
            return (100 / INCH_TO_CENTIMETRE) * INCH_TO_POINTS;
        case Unit.Centimetre:
            return (1 / INCH_TO_CENTIMETRE) * INCH_TO_POINTS;
        case Unit.Millimetre:
            return (0.1 / INCH_TO_CENTIMETRE) * INCH_TO_POINTS;
        case Unit.Feet:
            return 12 * INCH_TO_POINTS;
        case Unit.Inch:
            return INCH_TO_POINTS;
        case Unit.Mil:
            return INCH_TO_POINTS / 1000;
        default:
            throw new RangeError(`Unsupported unit: ${String(unit)}`);
    }
}

export function toPoints(value: number, unit: Unit = Unit.Point): number {
    if (!Number.isFinite(value)) {
        throw new RangeError(`Dimension value must be a finite number, received ${value}.`);
    }
    return value * getUnitConversionFactor(unit);
}
