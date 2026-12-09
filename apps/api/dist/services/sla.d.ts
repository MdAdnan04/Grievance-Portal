export declare function checkSlaBreaches(): Promise<void>;
export declare function scheduleSlaCheck(ticketId: string): Promise<void>;
export declare function pauseSlaClock(ticketId: string): Promise<void>;
export declare function resumeSlaClock(ticketId: string): Promise<void>;
export declare function getDepartmentScore(departmentId: string, periodStart: Date, periodEnd: Date): Promise<{
    totalTickets: number;
    slaComplianceRate: number;
    avgResolutionTimeHours: number;
    repeatFailureCount: number;
    repeatFailurePenalty: number;
}>;
export declare function updateDepartmentScores(): Promise<void>;
//# sourceMappingURL=sla.d.ts.map