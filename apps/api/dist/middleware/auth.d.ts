import { Request, Response, NextFunction } from 'express';
export interface JwtPayload {
    userId: string;
    phone: string;
    role: string;
    type: 'access' | 'refresh';
}
export interface AuthenticatedRequest extends Request {
    user?: JwtPayload;
    userRecord?: any;
}
export declare function generateAccessToken(payload: Omit<JwtPayload, 'type'>): string;
export declare function generateRefreshToken(payload: Omit<JwtPayload, 'type'>): string;
export declare function verifyToken(token: string): JwtPayload | null;
export declare function authenticate(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void>;
export declare function authorize(...roles: string[]): (req: AuthenticatedRequest, res: Response, next: NextFunction) => void;
export declare function authorizeResource(ownerField?: string): (req: AuthenticatedRequest, res: Response, next: NextFunction) => Promise<void>;
export declare const optionalAuth: (req: AuthenticatedRequest, res: Response, next: NextFunction) => Promise<void>;
//# sourceMappingURL=auth.d.ts.map