import { useQuery, useMutation, useQueryClient, UseQueryOptions, UseMutationOptions } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { 
  Ticket, 
  CreateTicketInput, 
  UpdateTicketInput, 
  CitizenVerificationInput,
  FieldProofInput,
  Coordinates,
  PaginatedResponse,
  TicketsPage,
  NotificationsPage,
  TicketStats,
  User,
  Department,
  Category,
  Notification,
  Media,
  RegisterInput,
  CompleteProfileInput,
  PriorityKeyword,
} from '@/types';

const ticketKeys = {
  all: ['tickets'] as const,
  lists: () => [...ticketKeys.all, 'list'] as const,
  list: (filters: any) => [...ticketKeys.lists(), filters] as const,
  details: () => [...ticketKeys.all, 'detail'] as const,
  detail: (id: string) => [...ticketKeys.details(), id] as const,
  nearby: (lat: number, lng: number, radius: number) => [...ticketKeys.all, 'nearby', lat, lng, radius] as const,
  stats: () => [...ticketKeys.all, 'stats'] as const,
};

export function useTickets(filters: any = {}, options?: UseQueryOptions<TicketsPage>) {
  return useQuery({
    queryKey: ticketKeys.list(filters),
    queryFn: () => api.get<TicketsPage>('/tickets', { params: filters }),
    ...options,
  });
}

export function useTicket(id: string, options?: UseQueryOptions<Ticket>) {
  return useQuery({
    queryKey: ticketKeys.detail(id),
    queryFn: async () => {
      const res = await api.get<any>(`/tickets/${id}`);
      return (res?.ticket || res) as Ticket;
    },
    enabled: !!id,
    ...options,
  });
}

export function useNearbyTickets(latitude: number, longitude: number, radius = 1000, options?: UseQueryOptions<Ticket[]>) {
  return useQuery({
    queryKey: ticketKeys.nearby(latitude, longitude, radius),
    queryFn: () => api.get<Ticket[]>('/tickets/nearby', { params: { latitude, longitude, radius } }),
    enabled: !!latitude && !!longitude,
    ...options,
  });
}

export function useTicketStats(options?: Partial<UseQueryOptions<TicketStats>>) {
  return useQuery({
    queryKey: ticketKeys.stats(),
    queryFn: () => api.get<TicketStats>('/tickets/stats'),
    ...options,
  });
}

export function useCreateTicket(options?: UseMutationOptions<Ticket, Error, CreateTicketInput>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data) => api.post<Ticket>('/tickets', data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ticketKeys.lists() });
      queryClient.invalidateQueries({ queryKey: ticketKeys.stats() });
    },
    ...options,
  });
}

export function useUpdateTicket(options?: UseMutationOptions<Ticket, Error, { id: string; data: UpdateTicketInput }>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }) => api.patch<Ticket>(`/tickets/${id}`, data),
    onSuccess: (data) => {
      queryClient.setQueryData(ticketKeys.detail(data.id), data);
      queryClient.invalidateQueries({ queryKey: ticketKeys.lists() });
      queryClient.invalidateQueries({ queryKey: ticketKeys.stats() });
    },
    ...options,
  });
}

export function useCitizenVerification(options?: UseMutationOptions<any, Error, { id: string; data: CitizenVerificationInput }>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }) => api.post(`/tickets/${id}/verify`, data),
    onSuccess: (_, { id }) => {
      queryClient.invalidateQueries({ queryKey: ticketKeys.detail(id) });
      queryClient.invalidateQueries({ queryKey: ticketKeys.lists() });
      queryClient.invalidateQueries({ queryKey: ticketKeys.stats() });
    },
    ...options,
  });
}

export function useAdminCloseTicket(options?: UseMutationOptions<any, Error, { id: string; overrideCode: string; reason?: string }>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, overrideCode, reason }) =>
      api.post(`/tickets/${id}/admin-close`, { overrideCode, reason }),
    onSuccess: (_, { id }) => {
      queryClient.invalidateQueries({ queryKey: ticketKeys.detail(id) });
      queryClient.invalidateQueries({ queryKey: ticketKeys.lists() });
      queryClient.invalidateQueries({ queryKey: ticketKeys.stats() });
    },
    ...options,
  });
}

export function useFieldProof(options?: UseMutationOptions<any, Error, FieldProofInput>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data) => api.post(`/tickets/${data.ticketId}/field-proof`, data),
    onSuccess: (_, { ticketId }) => {
      queryClient.invalidateQueries({ queryKey: ticketKeys.detail(ticketId) });
      queryClient.invalidateQueries({ queryKey: ticketKeys.lists() });
      queryClient.invalidateQueries({ queryKey: ticketKeys.stats() });
    },
    ...options,
  });
}

export function useGetPresignedUrl(options?: UseMutationOptions<any, Error, { fileName: string; mimeType: string; type?: 'media' | 'thumbnail' }>) {
  return useMutation({
    mutationFn: (data) => api.post('/tickets/media/presigned-url', data),
    ...options,
  });
}

export function useConfirmMediaUpload(options?: UseMutationOptions<any, Error, any>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data) => api.post('/tickets/media/upload-complete', data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ticketKeys.lists() });
    },
    ...options,
  });
}

const authKeys = {
  all: ['auth'] as const,
  me: () => [...authKeys.all, 'me'] as const,
};

export function useMe(options?: UseQueryOptions<User>) {
  return useQuery({
    queryKey: authKeys.me(),
    queryFn: () => api.get<User>('/auth/me'),
    ...options,
  });
}

export function useSendOtp(options?: UseMutationOptions<any, Error, { phone: string; purpose?: string }>) {
  return useMutation({
    mutationFn: (data) => api.post('/auth/send-otp', data),
    ...options,
  });
}

export function useCaptcha() {
  return useQuery({
    queryKey: ['auth', 'captcha'],
    queryFn: () => api.get<{ captchaId: string; svg: string }>('/auth/captcha'),
    staleTime: 0,
    gcTime: 0,
  });
}

export function useRegister(options?: UseMutationOptions<any, Error, RegisterInput>) {
  return useMutation({
    mutationFn: (data) => api.post('/auth/register', data),
    ...options,
  });
}

export function useCompleteProfile(options?: UseMutationOptions<{ user: User }, Error, CompleteProfileInput>) {
  return useMutation({
    mutationFn: (data) => api.post('/auth/complete-profile', data),
    ...options,
  });
}

export function useVerifyOtp(options?: UseMutationOptions<any, Error, { phone: string; code: string; purpose?: string }>) {
  return useMutation({
    mutationFn: (data) => api.post('/auth/verify-otp', data),
    ...options,
  });
}

export function useRefreshToken(options?: UseMutationOptions<any, Error, { refreshToken: string }>) {
  return useMutation({
    mutationFn: (data) => api.post('/auth/refresh', data),
    ...options,
  });
}

const departmentKeys = {
  all: ['departments'] as const,
  lists: () => [...departmentKeys.all, 'list'] as const,
  detail: (id: string) => [...departmentKeys.all, 'detail', id] as const,
};

export function useDepartments(options?: UseQueryOptions<Department[]>) {
  return useQuery({
    queryKey: departmentKeys.lists(),
    queryFn: () => api.get<Department[]>('/departments'),
    ...options,
  });
}

export function useDepartment(id: string, options?: UseQueryOptions<Department>) {
  return useQuery({
    queryKey: departmentKeys.detail(id),
    queryFn: () => api.get<Department>(`/departments/${id}`),
    enabled: !!id,
    ...options,
  });
}

const categoryKeys = {
  all: ['categories'] as const,
  lists: () => [...categoryKeys.all, 'list'] as const,
  detail: (id: string) => [...categoryKeys.all, 'detail', id] as const,
};

export function useCategories(departmentId?: string, options?: UseQueryOptions<Category[]>) {
  return useQuery({
    queryKey: categoryKeys.lists(),
    queryFn: () => api.get<Category[]>('/categories', { params: { departmentId } }),
    ...options,
  });
}

export function useCategory(id: string, options?: UseQueryOptions<Category>) {
  return useQuery({
    queryKey: categoryKeys.detail(id),
    queryFn: () => api.get<Category>(`/categories/${id}`),
    enabled: !!id,
    ...options,
  });
}

const notificationKeys = {
  all: ['notifications'] as const,
  lists: () => [...notificationKeys.all, 'list'] as const,
};

export function useNotifications(page = 1, limit = 20, unreadOnly = false, options?: Partial<UseQueryOptions<NotificationsPage>>) {
  return useQuery({
    queryKey: [...notificationKeys.lists(), { page, limit, unreadOnly }],
    queryFn: () => api.get<NotificationsPage>('/notifications', { params: { page, limit, unreadOnly } }),
    ...options,
  });
}

export function useMarkNotificationRead(options?: UseMutationOptions<any, Error, string>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id) => api.patch(`/notifications/${id}/read`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: notificationKeys.lists() });
    },
    ...options,
  });
}

export function useMarkAllNotificationsRead(options?: UseMutationOptions<any, Error, void>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.patch('/notifications/read-all'),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: notificationKeys.lists() });
    },
    ...options,
  });
}

const dashboardKeys = {
  all: ['dashboard'] as const,
  overview: () => [...dashboardKeys.all, 'overview'] as const,
  map: (params: any) => [...dashboardKeys.all, 'map', params] as const,
  heatmap: (params: any) => [...dashboardKeys.all, 'heatmap', params] as const,
  scorecard: (params: any) => [...dashboardKeys.all, 'scorecard', params] as const,
  repeatFailures: (params: any) => [...dashboardKeys.all, 'repeat-failures', params] as const,
  auditLogs: (params: any) => [...dashboardKeys.all, 'audit-logs', params] as const,
};

export function useDashboardOverview(options?: UseQueryOptions<any>) {
  return useQuery({
    queryKey: dashboardKeys.overview(),
    queryFn: () => api.get('/dashboard/overview'),
    ...options,
  });
}

export function useDashboardMap(params: any = {}, options?: UseQueryOptions<any>) {
  return useQuery({
    queryKey: dashboardKeys.map(params),
    queryFn: () => api.get('/dashboard/map', { params }),
    ...options,
  });
}

export function useDashboardHeatmap(params: any = {}, options?: UseQueryOptions<any>) {
  return useQuery({
    queryKey: dashboardKeys.heatmap(params),
    queryFn: () => api.get('/dashboard/heatmap', { params }),
    ...options,
  });
}

export function useDepartmentScorecard(params: any = {}, options?: UseQueryOptions<any>) {
  return useQuery({
    queryKey: dashboardKeys.scorecard(params),
    queryFn: () => api.get('/dashboard/department-scorecard', { params }),
    ...options,
  });
}

export function useRepeatFailures(page = 1, limit = 20, confirmed?: boolean, options?: UseQueryOptions<any>) {
  return useQuery({
    queryKey: dashboardKeys.repeatFailures({ page, limit, confirmed }),
    queryFn: () => api.get('/dashboard/repeat-failures', { params: { page, limit, confirmed } }),
    ...options,
  });
}

export function useConfirmRepeatFailure(options?: UseMutationOptions<any, Error, { id: string; penaltyPoints?: number }>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, penaltyPoints }) => api.patch(`/dashboard/repeat-failures/${id}/confirm`, { penaltyPoints }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: dashboardKeys.repeatFailures({}) });
    },
    ...options,
  });
}

export function useAuditLogs(page = 1, limit = 50, params: any = {}, options?: UseQueryOptions<any>) {
  return useQuery({
    queryKey: dashboardKeys.auditLogs({ page, limit, ...params }),
    queryFn: () => api.get('/dashboard/audit-logs', { params: { page, limit, ...params } }),
    ...options,
  });
}

const slaKeys = {
  all: ['sla'] as const,
  breaches: (params: any) => [...slaKeys.all, 'breaches', params] as const,
};

export function useSLABreaches(page = 1, limit = 20, params: any = {}, options?: UseQueryOptions<any>) {
  return useQuery({
    queryKey: slaKeys.breaches({ page, limit, ...params }),
    queryFn: () => api.get('/sla/breaches', { params: { page, limit, ...params } }),
    ...options,
  });
}

export function useAcknowledgeSLABreach(options?: UseMutationOptions<any, Error, string>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id) => api.patch(`/sla/breaches/${id}/acknowledge`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: slaKeys.breaches({}) });
    },
    ...options,
  });
}

export function useCheckSLABreaches(options?: UseMutationOptions<any, Error, void>) {
  return useMutation({
    mutationFn: () => api.post('/sla/check'),
    ...options,
  });
}

export function usePauseSLAClock(options?: UseMutationOptions<any, Error, string>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id) => api.post(`/sla/tickets/${id}/pause`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ticketKeys.lists() });
      queryClient.invalidateQueries({ queryKey: ticketKeys.stats() });
    },
    ...options,
  });
}

export function useResumeSLAClock(options?: UseMutationOptions<any, Error, string>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id) => api.post(`/sla/tickets/${id}/resume`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ticketKeys.lists() });
      queryClient.invalidateQueries({ queryKey: ticketKeys.stats() });
    },
    ...options,
  });
}

export function usePriorityKeywords() {
  return useQuery({
    queryKey: ['priority-keywords'],
    queryFn: () => api.get<{ keywords: PriorityKeyword[] }>('/priority-keywords'),
  });
}

export function useCreatePriorityKeyword() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: { keyword: string; priority: string }) =>
      api.post<{ keyword: PriorityKeyword }>('/priority-keywords', data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['priority-keywords'] });
    },
  });
}

export function useDeletePriorityKeyword() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/priority-keywords/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['priority-keywords'] });
    },
  });
}