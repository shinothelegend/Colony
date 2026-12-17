import { Buffer } from "buffer";

// stellar-sdk and the shared encoders use Node's Buffer.
(globalThis as { Buffer?: typeof Buffer }).Buffer ??= Buffer;
