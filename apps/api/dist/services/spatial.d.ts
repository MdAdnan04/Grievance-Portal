export interface SpatialDepartment {
    departmentId: string;
    slug: string;
    name: string;
    confidence: number;
}
export interface NearbyTicket {
    ticketId: string;
    ticketNumber: string;
    distanceMeters: number;
    semanticSimilarity: number;
    status: string;
}
export declare function findDepartmentByLocation(latitude: number, longitude: number): Promise<SpatialDepartment | null>;
export declare function findNearbyTickets(latitude: number, longitude: number, embedding: number[], excludeTicketId?: string): Promise<NearbyTicket[]>;
export declare function mergeTickets(canonicalTicketId: string, newTicketId: string, newReporterId: string): Promise<void>;
export declare function checkGeofence(ticketId: string, latitude: number, longitude: number): Promise<{
    withinGeofence: boolean;
    distanceMeters: number;
}>;
export declare function calculateSlaDueDate(categoryId: string, priority: 'LOW' | 'STANDARD' | 'HIGH' | 'CRITICAL', fromTime?: Date): Promise<Date>;
export declare function getTicketsInRadius(latitude: number, longitude: number, radiusMeters: number, statuses?: string[]): Promise<any[]>;
//# sourceMappingURL=spatial.d.ts.map