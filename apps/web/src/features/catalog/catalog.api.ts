import type { CatalogQuery, DueServiceDto, Page, ServiceDemand, ServiceDto } from '@bulk/shared';
import { apiRequest } from '../../lib/api';
import { toQueryString } from '../../lib/filters';

/**
 * GET /catalog — the services available in the caller's society (FEAT-002).
 * Tenant scope is derived server-side from the access token; the client sends
 * no societyId — FEAT-015's filters narrow within it and can never name another.
 */
export function fetchCatalog(query: CatalogQuery = {}): Promise<Page<ServiceDto>> {
  return apiRequest<Page<ServiceDto>>(`/catalog${toQueryString(query)}`);
}

/** GET /catalog/due — your own services that are due again (FEAT-054). */
export function fetchDueServices(): Promise<DueServiceDto[]> {
  return apiRequest<DueServiceDto[]>('/catalog/due');
}

/** FEAT-054: "Already done". The months count from today; answers with what is still due. */
export function markServiceDone(serviceId: string): Promise<DueServiceDto[]> {
  return apiRequest<DueServiceDto[]>(`/catalog/${encodeURIComponent(serviceId)}/done`, { method: 'POST' });
}

/** FEAT-022: ask for a round of this service in your society (idempotent). */
export function askForService(serviceId: string): Promise<ServiceDemand> {
  return apiRequest<ServiceDemand>(`/catalog/${encodeURIComponent(serviceId)}/ask`, { method: 'POST' });
}

/** FEAT-022: take that ask back (idempotent). */
export function withdrawAsk(serviceId: string): Promise<ServiceDemand> {
  return apiRequest<ServiceDemand>(`/catalog/${encodeURIComponent(serviceId)}/ask`, { method: 'DELETE' });
}
