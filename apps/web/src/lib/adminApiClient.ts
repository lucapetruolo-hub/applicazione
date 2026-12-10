import { createAdminApiClient } from "@professionisti/api-client/admin";
import { apiClientConfig } from "./apiClient";

/**
 * Chiamate dell'Admin, solo nelle pagine dell'Admin: le altre pagine non
 * scaricano questo codice (docs/changelog/2026-12-10-client-api-diviso.md).
 */
export const adminApiClient = createAdminApiClient(apiClientConfig);
