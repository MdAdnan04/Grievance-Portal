export declare function initializeGemini(): boolean;
export declare function isGeminiAvailable(): boolean;
export interface ClassificationResult {
    departmentSlug: string;
    categorySlug: string;
    severity: 'Critical' | 'High' | 'Standard' | 'Low';
    confidence: number;
    reasoning: string;
}
export declare function classifyTicket(title: string, description: string, mediaBase64?: string[], mimeType?: string): Promise<ClassificationResult>;
export interface EmbeddingResult {
    embedding: number[];
    dimensions: number;
}
export declare function generateEmbedding(text: string): Promise<EmbeddingResult>;
export interface BeforeAfterVerificationResult {
    result: 'PASS' | 'FAIL' | 'INCONCLUSIVE';
    confidence: number;
    reasoning: string;
    issues?: string[];
}
export declare function verifyBeforeAfter(beforeBase64: string, afterBase64: string, mimeType: string, issueDescription: string): Promise<BeforeAfterVerificationResult>;
export interface RepeatFailureAnalysis {
    isRepeatFailure: boolean;
    semanticSimilarity: number;
    vlmSimilarity: number;
    reasoning: string;
}
export declare function analyzeRepeatFailure(originalTitle: string, originalDescription: string, newTitle: string, newDescription: string, originalMediaBase64?: string[], newMediaBase64?: string[]): Promise<RepeatFailureAnalysis>;
//# sourceMappingURL=gemini.d.ts.map