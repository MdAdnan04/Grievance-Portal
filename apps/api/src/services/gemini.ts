import { GoogleGenerativeAI, GenerativeModel } from '@google/generative-ai';
import { getEnv } from '../config';

const env = getEnv();

let genAI: GoogleGenerativeAI | null = null;
let model: GenerativeModel | null = null;
let visionModel: GenerativeModel | null = null;

export function initializeGemini(): boolean {
  if (!env.GEMINI_API_KEY) {
    console.warn('GEMINI_API_KEY not set, AI features will use fallback logic');
    return false;
  }
  
  genAI = new GoogleGenerativeAI(env.GEMINI_API_KEY);
  model = genAI.getGenerativeModel({ model: 'gemini-1.5-pro' });
  visionModel = genAI.getGenerativeModel({ model: 'gemini-1.5-pro-vision' });
  return true;
}

export function isGeminiAvailable(): boolean {
  return !!genAI;
}

export interface ClassificationResult {
  departmentSlug: string;
  categorySlug: string;
  severity: 'Critical' | 'High' | 'Standard' | 'Low';
  confidence: number;
  reasoning: string;
}

export async function classifyTicket(
  title: string,
  description: string,
  mediaBase64?: string[],
  mimeType?: string
): Promise<ClassificationResult> {
  if (!isGeminiAvailable() || !model) {
    return fallbackClassification(title, description);
  }
  
  try {
    const prompt = `You are a municipal grievance classification AI. Classify the following citizen report into the correct department, category, and severity.

Available departments and categories:
- roads: pothole, sidewalk
- sanitation: garbage, dumping
- water: leak, quality
- electricity: streetlight, outage
- parks: playground, tree
- traffic: signal, signage
- buildings: maintenance, encroachment

Severity levels: Critical (immediate danger), High (significant impact), Standard (normal), Low (minor)

Report:
Title: ${title}
Description: ${description}

Respond with JSON only:
{
  "departmentSlug": "string",
  "categorySlug": "string",
  "severity": "Critical|High|Standard|Low",
  "confidence": 0.0-1.0,
  "reasoning": "string"
}`;

    const parts: any[] = [{ text: prompt }];
    
    if (mediaBase64 && mediaBase64.length > 0 && mimeType) {
      for (const base64 of mediaBase64.slice(0, 3)) {
        parts.push({
          inlineData: {
            mimeType,
            data: base64,
          },
        });
      }
    }
    
    const result = await model.generateContent(parts);
    const response = result.response.text();
    
    const parsed = JSON.parse(response);
    return {
      departmentSlug: parsed.departmentSlug,
      categorySlug: parsed.categorySlug,
      severity: parsed.severity,
      confidence: Math.max(0, Math.min(1, parsed.confidence)),
      reasoning: parsed.reasoning,
    };
  } catch (error) {
    console.error('Gemini classification error:', error);
    return fallbackClassification(title, description);
  }
}

function fallbackClassification(title: string, description: string): ClassificationResult {
  const text = (title + ' ' + description).toLowerCase();
  
  let departmentSlug = 'roads';
  let categorySlug = 'pothole';
  let severity: ClassificationResult['severity'] = 'Standard';
  let confidence = 0.5;
  
  if (text.includes('garbage') || text.includes('trash') || text.includes('dumping')) {
    departmentSlug = 'sanitation';
    categorySlug = text.includes('dumping') ? 'dumping' : 'garbage';
    confidence = 0.7;
  } else if (text.includes('water') || text.includes('leak') || text.includes('pipe')) {
    departmentSlug = 'water';
    categorySlug = text.includes('quality') || text.includes('taste') || text.includes('color') ? 'quality' : 'leak';
    confidence = 0.7;
  } else if (text.includes('light') || text.includes('electric') || text.includes('power') || text.includes('outage')) {
    departmentSlug = 'electricity';
    categorySlug = text.includes('outage') || text.includes('power') ? 'outage' : 'streetlight';
    confidence = 0.7;
  } else if (text.includes('park') || text.includes('playground') || text.includes('tree')) {
    departmentSlug = 'parks';
    categorySlug = text.includes('playground') || text.includes('equipment') ? 'playground' : 'tree';
    confidence = 0.7;
  } else if (text.includes('signal') || text.includes('traffic') || text.includes('sign')) {
    departmentSlug = 'traffic';
    categorySlug = text.includes('signal') ? 'signal' : 'signage';
    confidence = 0.7;
  } else if (text.includes('building') || text.includes('encroach') || text.includes('property')) {
    departmentSlug = 'buildings';
    categorySlug = 'maintenance';
    confidence = 0.6;
  } else if (text.includes('pothole') || text.includes('road') || text.includes('sidewalk') || text.includes('street')) {
    departmentSlug = 'roads';
    categorySlug = text.includes('sidewalk') ? 'sidewalk' : 'pothole';
    confidence = 0.7;
  }
  
  if (text.includes('emergency') || text.includes('danger') || text.includes('urgent') || text.includes('immediate') || text.includes('collaps') || text.includes('flood')) {
    severity = 'Critical';
  } else if (text.includes('serious') || text.includes('major') || text.includes('significant')) {
    severity = 'High';
  } else if (text.includes('minor') || text.includes('small') || text.includes('cosmetic')) {
    severity = 'Low';
  }
  
  return {
    departmentSlug,
    categorySlug,
    severity,
    confidence,
    reasoning: 'Fallback keyword-based classification',
  };
}

export interface EmbeddingResult {
  embedding: number[];
  dimensions: number;
}

export async function generateEmbedding(text: string): Promise<EmbeddingResult> {
  if (!isGeminiAvailable() || !model) {
    return fallbackEmbedding(text);
  }
  
  try {
    const embeddingModel = genAI!.getGenerativeModel({ model: 'text-embedding-004' });
    const result = await embeddingModel.embedContent(text);
    const embedding = result.embedding.values;
    
    return {
      embedding,
      dimensions: embedding.length,
    };
  } catch (error) {
    console.error('Gemini embedding error:', error);
    return fallbackEmbedding(text);
  }
}

function fallbackEmbedding(text: string): EmbeddingResult {
  const hash = Array.from(text).reduce((acc, char) => {
    return ((acc << 5) - acc) + char.charCodeAt(0);
  }, 0);
  
  const embedding = new Array(768).fill(0).map((_, i) => 
    Math.sin(hash + i) * 0.1
  );
  
  return {
    embedding,
    dimensions: 768,
  };
}

export interface BeforeAfterVerificationResult {
  result: 'PASS' | 'FAIL' | 'INCONCLUSIVE';
  confidence: number;
  reasoning: string;
  issues?: string[];
}

export async function verifyBeforeAfter(
  beforeBase64: string,
  afterBase64: string,
  mimeType: string,
  issueDescription: string
): Promise<BeforeAfterVerificationResult> {
  if (!isGeminiAvailable() || !visionModel) {
    return fallbackVerification(issueDescription);
  }
  
  try {
    const prompt = `You are a municipal work verification AI. Compare the BEFORE and AFTER images to verify if the reported issue has been resolved.

Issue Description: ${issueDescription}

Analyze both images and determine:
1. Is the same location visible in both images?
2. Has the reported issue been visibly fixed/resolved?
3. Are there any new issues introduced?

Respond with JSON only:
{
  "result": "PASS|FAIL|INCONCLUSIVE",
  "confidence": 0.0-1.0,
  "reasoning": "detailed explanation",
  "issues": ["list of any remaining or new issues"]
}`;

    const result = await visionModel.generateContent([
      { text: prompt },
      { inlineData: { mimeType, data: beforeBase64 } },
      { inlineData: { mimeType, data: afterBase64 } },
    ]);
    
    const response = result.response.text();
    const parsed = JSON.parse(response);
    
    return {
      result: parsed.result,
      confidence: Math.max(0, Math.min(1, parsed.confidence)),
      reasoning: parsed.reasoning,
      issues: parsed.issues,
    };
  } catch (error) {
    console.error('Gemini verification error:', error);
    return fallbackVerification(issueDescription);
  }
}

function fallbackVerification(issueDescription: string): BeforeAfterVerificationResult {
  return {
    result: 'INCONCLUSIVE',
    confidence: 0.3,
    reasoning: 'AI verification unavailable, manual review required',
    issues: ['AI service not configured'],
  };
}

export interface RepeatFailureAnalysis {
  isRepeatFailure: boolean;
  semanticSimilarity: number;
  vlmSimilarity: number;
  reasoning: string;
}

export async function analyzeRepeatFailure(
  originalTitle: string,
  originalDescription: string,
  newTitle: string,
  newDescription: string,
  originalMediaBase64?: string[],
  newMediaBase64?: string[]
): Promise<RepeatFailureAnalysis> {
  if (!isGeminiAvailable() || !model) {
    return fallbackRepeatAnalysis(originalTitle, originalDescription, newTitle, newDescription);
  }
  
  try {
    const prompt = `You are a municipal repeat failure detection AI. Compare two tickets to determine if they represent the same recurring issue.

ORIGINAL TICKET:
Title: ${originalTitle}
Description: ${originalDescription}

NEW TICKET:
Title: ${newTitle}
Description: ${newDescription}

Analyze:
1. Semantic similarity of the problem descriptions (0-1)
2. Visual similarity if images provided (0-1)
3. Are they the same underlying issue at the same location?

Respond with JSON only:
{
  "isRepeatFailure": true/false,
  "semanticSimilarity": 0.0-1.0,
  "vlmSimilarity": 0.0-1.0,
  "reasoning": "detailed explanation"
}`;

    const parts: any[] = [{ text: prompt }];
    
    if (originalMediaBase64 && originalMediaBase64.length > 0) {
      parts.push({ inlineData: { mimeType: 'image/jpeg', data: originalMediaBase64[0] } });
    }
    if (newMediaBase64 && newMediaBase64.length > 0) {
      parts.push({ inlineData: { mimeType: 'image/jpeg', data: newMediaBase64[0] } });
    }
    
    const result = await model.generateContent(parts);
    const response = result.response.text();
    const parsed = JSON.parse(response);
    
    return {
      isRepeatFailure: parsed.isRepeatFailure,
      semanticSimilarity: Math.max(0, Math.min(1, parsed.semanticSimilarity)),
      vlmSimilarity: Math.max(0, Math.min(1, parsed.vlmSimilarity)),
      reasoning: parsed.reasoning,
    };
  } catch (error) {
    console.error('Gemini repeat failure analysis error:', error);
    return fallbackRepeatAnalysis(originalTitle, originalDescription, newTitle, newDescription);
  }
}

function fallbackRepeatAnalysis(
  originalTitle: string,
  originalDescription: string,
  newTitle: string,
  newDescription: string
): RepeatFailureAnalysis {
  const originalText = (originalTitle + ' ' + originalDescription).toLowerCase();
  const newText = (newTitle + ' ' + newDescription).toLowerCase();
  
  const originalWords = new Set(originalText.split(/\W+/).filter(w => w.length > 3));
  const newWords = new Set(newText.split(/\W+/).filter(w => w.length > 3));
  
  const intersection = new Set([...originalWords].filter(w => newWords.has(w)));
  const union = new Set([...originalWords, ...newWords]);
  
  const semanticSimilarity = intersection.size / union.size;
  
  return {
    isRepeatFailure: semanticSimilarity > 0.6,
    semanticSimilarity,
    vlmSimilarity: 0.5,
    reasoning: 'Fallback text-based similarity analysis',
  };
}

