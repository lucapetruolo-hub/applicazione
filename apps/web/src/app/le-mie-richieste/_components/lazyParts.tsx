"use client";

import dynamic from "next/dynamic";

/**
 * Finestre e pezzi del modulo di modifica di "Le mie richieste" caricati solo
 * quando si aprono (docs/changelog/2026-12-09-le-mie-richieste-leggera.md).
 * Prima arrivavano tutti con la pagina anche se il cliente non li apriva mai:
 * la pagina era la più lenta del sito e la prova di velocità della CI andava
 * rossa a volte. Stessa scelta di BookingSection (ClientCompleteModal,
 * ReviewModal) e di ToastStackLazy.
 */
export const TimelineModal = dynamic(() => import("@/components/TimelineModal").then((m) => m.TimelineModal), { ssr: false });
export const JobDocumentsModal = dynamic(() => import("@/components/JobDocumentsModal").then((m) => m.JobDocumentsModal), { ssr: false });
export const ReportIssueModal = dynamic(() => import("@/components/ReportIssueModal").then((m) => m.ReportIssueModal), { ssr: false });
export const SeriousIncidentModal = dynamic(() => import("@/components/SeriousIncidentModal").then((m) => m.SeriousIncidentModal), { ssr: false });
export const CancelBookingModal = dynamic(() => import("@/components/CancelBookingModal").then((m) => m.CancelBookingModal), { ssr: false });
export const PhotoLightbox = dynamic(() => import("@/components/PhotoLightbox").then((m) => m.PhotoLightbox), { ssr: false });
export const QuoteCompareModal = dynamic(() => import("./QuoteCompareModal").then((m) => m.QuoteCompareModal), { ssr: false });
export const DeleteRequestModal = dynamic(() => import("./DeleteRequestModal").then((m) => m.DeleteRequestModal), { ssr: false });
// Solo nel modulo "Modifica" della richiesta.
export const AddressAutocompleteInput = dynamic(() => import("@/components/AddressAutocompleteInput").then((m) => m.AddressAutocompleteInput), { ssr: false });
export const PhoneNumberInput = dynamic(() => import("@/components/PhoneNumberInput").then((m) => m.PhoneNumberInput), { ssr: false });
export const PhotoPicker = dynamic(() => import("@/components/PhotoPicker").then((m) => m.PhotoPicker), { ssr: false });
export const VideoTooLongChoice = dynamic(() => import("@/components/VideoTooLongChoice").then((m) => m.VideoTooLongChoice), { ssr: false });
export const WithdrawJobModal = dynamic(() => import("./WithdrawJobModal").then((m) => m.WithdrawJobModal), { ssr: false });
