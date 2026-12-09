import { useAuthStore } from '@/lib/stores';
import type { UserRole } from '@/types';

export function useRole() {
  const role = useAuthStore((s) => s.user?.role);

  return {
    role,
    isCitizen: role === 'CITIZEN',
    isFieldCrew: role === 'FIELD_CREW',
    isSupervisor: role === 'DEPT_SUPERVISOR',
    isDeptHead: role === 'DEPT_HEAD',
    isAuditor: role === 'CITY_AUDITOR',
    isAdmin: role === 'ADMIN',
    isStaff: role === 'DEPT_SUPERVISOR' || role === 'DEPT_HEAD' || role === 'CITY_AUDITOR' || role === 'ADMIN',
    canManage: role === 'DEPT_SUPERVISOR' || role === 'DEPT_HEAD' || role === 'ADMIN',
    roleLabel: (role as UserRole)?.replace(/_/g, ' ') || '',
  };
}