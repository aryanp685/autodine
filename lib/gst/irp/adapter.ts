/**
 * The IRP/GSP provider interface every e-Invoice integration must implement.
 *
 * Implementations bind credentials at construction time from the deployment
 * environment — never from the database, never from source. AutoDine includes
 * an offline sandbox stub (./sandbox.ts, providerId 'sandbox') and an NIC GSP
 * adapter (./nic-gsp.ts, providerId 'nic_gsp') that calls the configured NIC
 * GSP endpoints. The live adapter fails closed without explicit provider
 * selection and credentials. Credentials must never be committed to source.
 */

export type { IrpAdapter, IrpAck, IrpOutcome, IrpCancelOutcome, IrpCancelReason, IrpPayloadV1 } from './types';
export { IRP_CANCEL_REASONS } from './types';
