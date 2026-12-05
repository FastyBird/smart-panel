import type { z } from 'zod';

import type {
	DevicesUnifiProtectPluginModelKey,
	DevicesUnifiProtectPluginStreamQuality,
	DevicesUnifiProtectPluginTlsMode,
} from '../../../openapi.constants';

import type {
	ProtectAdoptionResultSchema,
	ProtectCertificateSchema,
	ProtectDiscoveredConsoleSchema,
	ProtectDiscoverySchema,
	ProtectInventoryDeviceSchema,
	ProtectMappingPreviewSchema,
	ProtectProbeSchema,
	ProtectStatusSchema,
	ProtectTestConnectionSchema,
} from './protect.schemas';

export type IProtectStatus = z.infer<typeof ProtectStatusSchema>;
export type IProtectCertificate = z.infer<typeof ProtectCertificateSchema>;
export type IProtectTestConnection = z.infer<typeof ProtectTestConnectionSchema>;
export type IProtectProbe = z.infer<typeof ProtectProbeSchema>;
export type IProtectDiscoveredConsole = z.infer<typeof ProtectDiscoveredConsoleSchema>;
export type IProtectDiscovery = z.infer<typeof ProtectDiscoverySchema>;
export type IProtectInventoryDevice = z.infer<typeof ProtectInventoryDeviceSchema>;
export type IProtectMappingPreview = z.infer<typeof ProtectMappingPreviewSchema>;
export type IProtectAdoptionResult = z.infer<typeof ProtectAdoptionResultSchema>;

/** One device to adopt. `stream` is sent for cameras only; `{ enabled: false }` leaves the console's streams as they are. */
export interface IProtectAdoptItem {
	deviceId: string;
	modelKey: DevicesUnifiProtectPluginModelKey;
	/** The room to put a new device in or move an adopted one to; omitted keeps the device's current space. */
	spaceId?: string;
	stream?: { enabled: false } | { enabled: true; quality: DevicesUnifiProtectPluginStreamQuality };
}

/** The host, port and certificate trust a connection test was run for. It never carries the API key. */
export interface IProtectTestTarget {
	host: string;
	port: number;
	tlsMode: DevicesUnifiProtectPluginTlsMode;
	/** The TLS server name (SNI) the test ran with; in verify mode it decides whether the chain is trusted. */
	serverName?: string | null;
}

export interface IProtectTestResult {
	result: IProtectTestConnection;
	target: IProtectTestTarget | null;
	/** Epoch milliseconds when the result arrived. */
	at: number;
}

/** A connection test that the client gave up on. The backend may still have finished it. */
export interface IProtectTestTimeout {
	timedOut: true;
}

/** A connection test whose result no longer counts because a newer test started. */
export interface IProtectTestSuperseded {
	superseded: true;
}

export interface IProtectProbeInput {
	host: string;
	port?: number;
}
