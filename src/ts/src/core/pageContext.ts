import { Size } from './size.js';

export interface DocumentLocation {
    name: string;
    pageStart: number;
    pageEnd: number;
}

export interface PageElementLocation {
    id: string;
    pageNumber: number;
    x: number;
    y: number;
    width: number;
    height: number;
}

export interface IPageContext {
    readonly isInitialRenderingPhase: boolean;
    readonly currentPage: number;
    readonly documentLength: number;
    currentPageSize: Size | null;
    setSectionPage(name: string): void;
    getLocation(name: string): DocumentLocation | undefined;
    captureContentPosition(location: PageElementLocation): void;
    getContentPositions(id?: string): readonly PageElementLocation[];
    getContentPosition(id: string, pageNumber?: number): PageElementLocation | undefined;
}

/**
 * Tracks page numbers, section ranges, and captured element locations across the two rendering passes.
 */
export class PageContext implements IPageContext {
    private _isInitialRenderingPhase = true;
    private _currentPage = 0;
    private _documentLength = 0;
    private readonly locations = new Map<string, DocumentLocation>();
    private readonly capturedPositions: PageElementLocation[] = [];

    currentPageSize: Size | null = null;

    get isInitialRenderingPhase(): boolean {
        return this._isInitialRenderingPhase;
    }

    get currentPage(): number {
        return this._currentPage;
    }

    get documentLength(): number {
        return this._documentLength;
    }

    proceedToNextRenderingPhase(): void {
        this._isInitialRenderingPhase = false;
        this._currentPage = 0;
        this.capturedPositions.length = 0;
    }

    incrementPageNumber(): void {
        this._currentPage += 1;
        this._documentLength = Math.max(this._documentLength, this._currentPage);
    }

    decrementPageNumber(): void {
        this._currentPage -= 1;
    }

    setSectionPage(name: string): void {
        const existing = this.locations.get(name);
        if (!existing) {
            this.locations.set(name, {
                name,
                pageStart: this._currentPage,
                pageEnd: this._currentPage,
            });
            return;
        }
        if (this._currentPage > existing.pageEnd) {
            existing.pageEnd = this._currentPage;
        }
    }

    getLocation(name: string): DocumentLocation | undefined {
        return this.locations.get(name);
    }

    captureContentPosition(location: PageElementLocation): void {
        this.capturedPositions.push(location);
    }

    getContentPositions(id?: string): readonly PageElementLocation[] {
        return id === undefined
            ? this.capturedPositions
            : this.capturedPositions.filter((p) => p.id === id);
    }

    getContentPosition(id: string, pageNumber?: number): PageElementLocation | undefined {
        const targetPage = pageNumber ?? this._currentPage;
        return this.capturedPositions.find((p) => p.id === id && p.pageNumber === targetPage);
    }
}
