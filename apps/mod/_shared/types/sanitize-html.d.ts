declare module 'sanitize-html' {
    export interface IOptions {
        allowedTags?: string[];
        allowedAttributes?: Record<string, string[]>;
        allowedSchemes?: string[];
        allowedSchemesByTag?: Record<string, string[]>;
        transformTags?: Record<string, unknown>;
    }

    function sanitizeHtml(dirty: string, options?: IOptions): string;

    namespace sanitizeHtml {
        function simpleTransform(tag: string, attributes: Record<string, string>): unknown;
    }

    export default sanitizeHtml;
}
