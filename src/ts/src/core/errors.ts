export class DocumentComposeError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'DocumentComposeError';
    }
}

export class DocumentLayoutError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'DocumentLayoutError';
    }
}
