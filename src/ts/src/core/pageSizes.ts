import { Size } from './size.js';
import { Unit, toPoints } from './unit.js';

export class PageSize {
    readonly width: number;
    readonly height: number;

    constructor(width: number, height: number, unit: Unit = Unit.Point) {
        if (width < 0) {
            throw new RangeError('Page width must be greater than or equal to 0.');
        }
        if (height < 0) {
            throw new RangeError('Page height must be greater than or equal to 0.');
        }
        this.width = toPoints(width, unit);
        this.height = toPoints(height, unit);
    }

    portrait(): PageSize {
        return new PageSize(Math.min(this.width, this.height), Math.max(this.width, this.height));
    }

    landscape(): PageSize {
        return new PageSize(Math.max(this.width, this.height), Math.min(this.width, this.height));
    }

    toSize(): Size {
        return new Size(this.width, this.height);
    }
}

export const PageSizes = {
    PointsPerInch: 72,

    A0: new PageSize(2384, 3370),
    A1: new PageSize(1684, 2384),
    A2: new PageSize(1191, 1684),
    A3: new PageSize(842, 1191),
    A4: new PageSize(595, 842),
    A5: new PageSize(420, 595),
    A6: new PageSize(298, 420),
    A7: new PageSize(210, 298),
    A8: new PageSize(147, 210),
    A9: new PageSize(105, 147),
    A10: new PageSize(74, 105),

    B0: new PageSize(2835, 4008),
    B1: new PageSize(2004, 2835),
    B2: new PageSize(1417, 2004),
    B3: new PageSize(1001, 1417),
    B4: new PageSize(709, 1001),
    B5: new PageSize(499, 709),
    B6: new PageSize(354, 499),
    B7: new PageSize(249, 354),
    B8: new PageSize(176, 249),
    B9: new PageSize(125, 176),
    B10: new PageSize(88, 125),

    C0: new PageSize(2599, 3677),
    C1: new PageSize(1837, 2599),
    C2: new PageSize(1298, 1837),
    C3: new PageSize(918, 1298),
    C4: new PageSize(649, 918),
    C5: new PageSize(459, 649),
    C6: new PageSize(323, 459),
    C7: new PageSize(230, 323),
    C8: new PageSize(162, 230),
    C9: new PageSize(113, 162),
    C10: new PageSize(79, 113),

    Env10: new PageSize(297, 684),
    EnvC4: new PageSize(649, 918),
    EnvDL: new PageSize(312, 624),

    Postcard: new PageSize(284, 419),
    Executive: new PageSize(522, 756),
    Letter: new PageSize(612, 792),
    Legal: new PageSize(612, 1008),
    Ledger: new PageSize(792, 1224),
    Tabloid: new PageSize(1224, 792),

    ARCH_A: new PageSize(648, 864),
    ARCH_B: new PageSize(864, 1296),
    ARCH_C: new PageSize(1296, 1728),
    ARCH_D: new PageSize(1728, 2592),
    ARCH_E: new PageSize(2592, 3456),
    ARCH_E1: new PageSize(2160, 3024),
    ARCH_E2: new PageSize(1872, 2736),
    ARCH_E3: new PageSize(1944, 2808),
} as const;
