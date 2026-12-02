import { Size } from './size.js';

export interface DocumentLocation {
    name: string;
    pageStart: number;
    pageEnd: number;
}

export interface IPageContext {
    readonly isInitialRenderingPhase: boolean;
    readonly currentPage: number;
    readonly documentLength: number;
    currentPageSize: Size | null;
    setSectionPage(name: string): void;
    getLocation(name: string): DocumentLocation | undefined;
}

/**
 * Tracks page numbers and section page ranges across the two rendering passes.
 */
export class PageContext implements IPageContext {
    private _isInitialRenderingPhase = true;
    private _currentPage = 0;
    private _documentLength = 0;
    private readonly locations = new Map<string, DocumentLocation>();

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
}
