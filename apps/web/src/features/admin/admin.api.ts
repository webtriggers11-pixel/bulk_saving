import type {
  AdminDashboardDto,
  AdminRoundDetailDto,
  AdminRoundParticipantDto,
  AdminRoundsQuery,
  AdminRoundSummaryDto,
  AdminCommissionReportDto,
  AdminCommissionRow,
  CommissionGroup,
  AdminServiceAsk,
  AdminServiceDto,
  AdminServicesQuery,
  AdminSocietyDetailDto,
  AdminSocietiesQuery,
  AdminSocietyDemand,
  AdminDueService,
  AdminResidentPledgeDto,
  PageQuery,
  AdminOverviewDto,
  AdminResidentDto,
  AdminResidentDetailDto,
  AdminResidentsQuery,
  AdminWaitlistEntryDto,
  AdminWaitlistQuery,
  AdminWaitlistSociety,
  AdminWaitlistSummaryDto,
  UpdateResidentBody,
  CreateSocietyBody,
  UpdateSocietyBody,
  AdminVendorsQuery,
  AssignRoundBody,
  CreateRoundBody,
  CreateServiceBody,
  CreateVendorBody,
  Page,
  RoundDto,
  ServiceOfferingDto,
  SetPaymentBody,
  UpdateServiceBody,
  UpdateVendorBody,
  UpsertOfferingBody,
  VendorDto,
  CreateAdminBody,
  UpdateRoundBody,
  UpdateCommissionBody,
  CancelRoundBody,
  ReopenRoundBody,
} from '@bulk/shared';
import { apiRequest } from '../../lib/api';
import { toQueryString } from '../../lib/filters';

/**
 * Super-admin API (FEAT-005, ADR-0012). Every route is SUPER_ADMIN-only and
 * enforced server-side (a resident token gets 403); the client-side AdminRoute
 * guard is UX only. One typed function per endpoint.
 */

/** GET /admin/dashboard — status counts, payment totals, asks (FEAT-044: demand is paged separately). */
export function fetchDashboard(): Promise<AdminDashboardDto> {
  return apiRequest<AdminDashboardDto>('/admin/dashboard');
}

/** GET /admin/rounds/asks — who opening a round for this pair would add; null when nobody asked (FEAT-050). */
export function fetchRoundAsk(societyId: string, serviceId: string): Promise<AdminServiceAsk | null> {
  return apiRequest<AdminServiceAsk | null>(`/admin/rounds/asks${toQueryString({ societyId, serviceId })}`);
}

/** GET /admin/societies — a page of societies by name, searchable (FEAT-044). */
export function fetchSocieties(query: AdminSocietiesQuery = {}): Promise<Page<AdminSocietyDetailDto>> {
  return apiRequest<Page<AdminSocietyDetailDto>>(`/admin/societies${toQueryString(query)}`);
}

/** GET /admin/dashboard/demand — demand per society, a page at a time (FEAT-044). */
export function fetchDemand(query: PageQuery = {}): Promise<Page<AdminSocietyDemand>> {
  return apiRequest<Page<AdminSocietyDemand>>(`/admin/dashboard/demand${toQueryString(query)}`);
}

/** GET /admin/services/due — how many residents are due, per society and service, most first (FEAT-054). */
export function fetchDueCounts(query: PageQuery = {}): Promise<Page<AdminDueService>> {
  return apiRequest<Page<AdminDueService>>(`/admin/services/due${toQueryString(query)}`);
}

/** GET /admin/services — master services, including inactive ones, filtered on the server (FEAT-015). */
export function fetchServices(query: AdminServicesQuery = {}): Promise<Page<AdminServiceDto>> {
  return apiRequest<Page<AdminServiceDto>>(`/admin/services${toQueryString(query)}`);
}

/** POST /admin/services — create a master service (409 SERVICE_SLUG_TAKEN for a duplicate slug). */
export function createService(body: CreateServiceBody): Promise<AdminServiceDto> {
  return apiRequest<AdminServiceDto>('/admin/services', {
    method: 'POST',
    body: body satisfies CreateServiceBody,
  });
}

/** PATCH /admin/services/:id — edit fields or toggle `active`. */
export function updateService(id: string, body: UpdateServiceBody): Promise<AdminServiceDto> {
  return apiRequest<AdminServiceDto>(`/admin/services/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: body satisfies UpdateServiceBody,
  });
}

/** PUT /admin/societies/:societyId/offerings/:serviceId — offer (or stop offering) a service. */
export function upsertOffering(
  societyId: string,
  serviceId: string,
  body: UpsertOfferingBody,
): Promise<ServiceOfferingDto> {
  return apiRequest<ServiceOfferingDto>(
    `/admin/societies/${encodeURIComponent(societyId)}/offerings/${encodeURIComponent(serviceId)}`,
    { method: 'PUT', body: body satisfies UpsertOfferingBody },
  );
}

/** Build `?status=&societyId=&q=&category=` from the filters, omitting empty values. */
export function buildRoundsQueryString(query: AdminRoundsQuery): string {
  return toQueryString(query);
}

/** GET /admin/rounds — round summaries across societies, newest first. */
export function fetchAdminRounds(query: AdminRoundsQuery = {}): Promise<Page<AdminRoundSummaryDto>> {
  return apiRequest<Page<AdminRoundSummaryDto>>(`/admin/rounds${buildRoundsQueryString(query)}`);
}

/** GET /admin/rounds/:id/participants — a round's participants, joined first (FEAT-044). */
export function fetchRoundParticipants(id: string, query: PageQuery = {}): Promise<Page<AdminRoundParticipantDto>> {
  return apiRequest<Page<AdminRoundParticipantDto>>(`/admin/rounds/${encodeURIComponent(id)}/participants${toQueryString(query)}`);
}

/** GET /admin/residents/:id/pledges — a user's pledges, newest first (FEAT-044). */
export function fetchUserPledges(id: string, query: PageQuery = {}): Promise<Page<AdminResidentPledgeDto>> {
  return apiRequest<Page<AdminResidentPledgeDto>>(`/admin/residents/${encodeURIComponent(id)}/pledges${toQueryString(query)}`);
}

/** GET /admin/rounds/:id — one round: summary, payment totals and rating aggregate. */
export function fetchAdminRound(id: string): Promise<AdminRoundDetailDto> {
  return apiRequest<AdminRoundDetailDto>(`/admin/rounds/${encodeURIComponent(id)}`);
}

/** POST /admin/rounds — open a round (409 ROUND_ALREADY_OPEN for a duplicate). */
export function createRound(body: CreateRoundBody): Promise<RoundDto> {
  return apiRequest<RoundDto>('/admin/rounds', {
    method: 'POST',
    body: body satisfies CreateRoundBody,
  });
}

/** PATCH /admin/rounds/:id (FEAT-038): an OPEN round's deadline and/or tiers. */
export function updateRound(id: string, body: UpdateRoundBody): Promise<AdminRoundDetailDto> {
  return apiRequest<AdminRoundDetailDto>(`/admin/rounds/${encodeURIComponent(id)}`, { method: 'PATCH', body: body satisfies UpdateRoundBody });
}

/** POST /admin/rounds/:id/close — OPEN → CLOSED_MET | CLOSED_EXPIRED. */
export function closeRound(id: string): Promise<RoundDto> {
  return apiRequest<RoundDto>(`/admin/rounds/${encodeURIComponent(id)}/close`, {
    method: 'POST',
  });
}

/** POST /admin/rounds/:id/cancel — any pre-DELIVERED status → CANCELLED. */
export function cancelRound(id: string, reason: string): Promise<RoundDto> {
  return apiRequest<RoundDto>(`/admin/rounds/${encodeURIComponent(id)}/cancel`, {
    method: 'POST',
    body: { reason } satisfies CancelRoundBody,
  });
}

/** POST /admin/rounds/:id/reopen (FEAT-039): a cancelled round, open again until `deadline`. */
export function reopenRound(id: string, deadline: string): Promise<AdminRoundDetailDto> {
  return apiRequest<AdminRoundDetailDto>(`/admin/rounds/${encodeURIComponent(id)}/reopen`, {
    method: 'POST',
    body: { deadline } satisfies ReopenRoundBody,
  });
}

/** POST /admin/rounds/:id/assign — CLOSED_MET → ASSIGNED with vendor + final price. */
export function assignRound(id: string, body: AssignRoundBody): Promise<AdminRoundDetailDto> {
  return apiRequest<AdminRoundDetailDto>(`/admin/rounds/${encodeURIComponent(id)}/assign`, {
    method: 'POST',
    body: body satisfies AssignRoundBody,
  });
}

/** POST /admin/rounds/:id/deliver — ASSIGNED → DELIVERED. */
export function deliverRound(id: string): Promise<AdminRoundDetailDto> {
  return apiRequest<AdminRoundDetailDto>(`/admin/rounds/${encodeURIComponent(id)}/deliver`, {
    method: 'POST',
  });
}

/** PUT /admin/rounds/:roundId/participants/:participantId/payment — set/clear collected. */
export function setPayment(
  roundId: string,
  participantId: string,
  body: SetPaymentBody,
): Promise<AdminRoundParticipantDto> {
  return apiRequest<AdminRoundParticipantDto>(
    `/admin/rounds/${encodeURIComponent(roundId)}/participants/${encodeURIComponent(participantId)}/payment`,
    { method: 'PUT', body: body satisfies SetPaymentBody },
  );
}

/** PATCH /admin/rounds/:id/commission — the job's rate, what the vendor has settled, or both (FEAT-056). */
export function updateCommission(id: string, body: UpdateCommissionBody): Promise<AdminRoundDetailDto> {
  return apiRequest<AdminRoundDetailDto>(`/admin/rounds/${encodeURIComponent(id)}/commission`, {
    method: 'PATCH',
    body: body satisfies UpdateCommissionBody,
  });
}

/** GET /admin/reports/commission — totals and the newest months over delivered jobs (FEAT-056). */
export function fetchCommissionReport(): Promise<AdminCommissionReportDto> {
  return apiRequest<AdminCommissionReportDto>('/admin/reports/commission');
}

/** GET /admin/reports/commission/by/:group — the same per vendor or society, a page at a time (FEAT-056). */
export function fetchCommissionBy(group: CommissionGroup, query: PageQuery = {}): Promise<Page<AdminCommissionRow>> {
  return apiRequest<Page<AdminCommissionRow>>(`/admin/reports/commission/by/${group}${toQueryString(query)}`);
}

/** GET /admin/vendors — the global vendor list, filtered on the server (FEAT-015). */
export function fetchVendors(query: AdminVendorsQuery = {}): Promise<Page<VendorDto>> {
  return apiRequest<Page<VendorDto>>(`/admin/vendors${toQueryString(query)}`);
}

/** POST /admin/vendors — add a vendor. */
export function createVendor(body: CreateVendorBody): Promise<VendorDto> {
  return apiRequest<VendorDto>('/admin/vendors', {
    method: 'POST',
    body: body satisfies CreateVendorBody,
  });
}

/** PATCH /admin/vendors/:id — edit fields or toggle `active`. */
export function updateVendor(id: string, body: UpdateVendorBody): Promise<VendorDto> {
  return apiRequest<VendorDto>(`/admin/vendors/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: body satisfies UpdateVendorBody,
  });
}

// ─── Societies (FEAT-032, ADR-0043) ─────────────────────────────────────────────────

/** GET /admin/societies/:id — one society with its resident and round counts. */
export function fetchSociety(id: string): Promise<AdminSocietyDetailDto> {
  return apiRequest<AdminSocietyDetailDto>(`/admin/societies/${encodeURIComponent(id)}`);
}

/** POST /admin/societies — the server generates the invite code. */
export function createSociety(body: CreateSocietyBody): Promise<AdminSocietyDetailDto> {
  return apiRequest<AdminSocietyDetailDto>('/admin/societies', { method: 'POST', body: body satisfies CreateSocietyBody });
}

/** PATCH /admin/societies/:id — rename or change the city. */
export function updateSociety(id: string, body: UpdateSocietyBody): Promise<AdminSocietyDetailDto> {
  return apiRequest<AdminSocietyDetailDto>(`/admin/societies/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: body satisfies UpdateSocietyBody,
  });
}

/** POST /admin/societies/:id/invite-code — a fresh code; the old one stops working. */
export function rotateInviteCode(id: string): Promise<AdminSocietyDetailDto> {
  return apiRequest<AdminSocietyDetailDto>(`/admin/societies/${encodeURIComponent(id)}/invite-code`, { method: 'POST' });
}

/** DELETE /admin/societies/:id — only an empty society; otherwise 409. */
export function deleteSociety(id: string): Promise<{ deleted: true }> {
  return apiRequest<{ deleted: true }>(`/admin/societies/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

// ─── Users and access rights (FEAT-033, ADR-0044) ───────────────────────────────────

/** GET /admin/residents — every user, across societies, filtered on the server. */
export function fetchUsers(query: AdminResidentsQuery = {}): Promise<Page<AdminResidentDto>> {
  return apiRequest<Page<AdminResidentDto>>(`/admin/residents${toQueryString(query)}`);
}

/** PATCH /admin/residents/:id — rename and/or grant or revoke admin access. */
export function updateUser(id: string, body: UpdateResidentBody): Promise<AdminResidentDto> {
  return apiRequest<AdminResidentDto>(`/admin/residents/${encodeURIComponent(id)}`, { method: 'PATCH', body: body satisfies UpdateResidentBody });
}

/** POST /admin/admins (FEAT-036, ADR-0046): a platform admin, in no society. */
export function createAdmin(body: CreateAdminBody): Promise<AdminResidentDto> {
  return apiRequest<AdminResidentDto>('/admin/admins', { method: 'POST', body: body satisfies CreateAdminBody });
}

/** DELETE /admin/residents/:id — refused for yourself, the last admin, or live pledges. */
export function removeUser(id: string): Promise<{ deleted: true }> {
  return apiRequest<{ deleted: true }>(`/admin/residents/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

/** GET /admin/overview (FEAT-034) — the dashboard's opening numbers and newest rows. */
export function fetchOverview(): Promise<AdminOverviewDto> {
  return apiRequest<AdminOverviewDto>('/admin/overview');
}

// ─── Waitlist (FEAT-057, ADR-0067) ───────────────────────────────────────────────────

/** GET /admin/waitlist — people waiting for a society we are not in yet, newest first. */
export function fetchWaitlist(query: AdminWaitlistQuery = {}): Promise<Page<AdminWaitlistEntryDto>> {
  return apiRequest<Page<AdminWaitlistEntryDto>>(`/admin/waitlist${toQueryString(query)}`);
}

/** GET /admin/waitlist/societies — societies by people waiting, most first. */
export function fetchWaitlistSocieties(query: PageQuery = {}): Promise<Page<AdminWaitlistSociety>> {
  return apiRequest<Page<AdminWaitlistSociety>>(`/admin/waitlist/societies${toQueryString(query)}`);
}

/** GET /admin/waitlist/summary — totals, services wanted, where people came from. */
export function fetchWaitlistSummary(): Promise<AdminWaitlistSummaryDto> {
  return apiRequest<AdminWaitlistSummaryDto>('/admin/waitlist/summary');
}

/** DELETE /admin/waitlist/:id — take one person off for good. */
export function removeFromWaitlist(id: string): Promise<{ deleted: true }> {
  return apiRequest<{ deleted: true }>(`/admin/waitlist/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

/** GET /admin/residents/:id (FEAT-035) — one user and every pledge they made. */
export function fetchUser(id: string): Promise<AdminResidentDetailDto> {
  return apiRequest<AdminResidentDetailDto>(`/admin/residents/${encodeURIComponent(id)}`);
}
