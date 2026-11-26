export type ConnectionAlertKind = 'connection_drop' | 'recovered';

export interface ConnectionAlert {
  id: string;
  networkId: string;
  networkName: string;
  host: string;
  port: number;
  kind: ConnectionAlertKind;
  errorCode: string | null;
  errorMessage: string | null;
  detectedAt: string;
  hapticTriggered: boolean;
}
