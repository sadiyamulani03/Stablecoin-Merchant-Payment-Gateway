/// The Base Account connector bundled with AppKit ships optional x402 HTTP-payment clients and
/// statically imports them, so the bundler must resolve them even though nothing here pays over
/// x402. They are aliased to this module in next.config.ts instead of adding the four real packages
/// (which pull Solana and Coinbase payment SDKs into the frontend's dependencies).
///
/// Nothing in this file is expected to run: the wallet sheet only needs the connector, never the
/// payment schemes below. If a call ever does reach it, it fails loudly rather than paying wrongly.

function unused(feature: string): never {
  throw new Error(`x402 ${feature} is not bundled in this app.`);
}

export class ExactEvmScheme {
  constructor() {
    unused("ExactEvmScheme");
  }
}

export class ExactEvmSchemeV1 {
  constructor() {
    unused("ExactEvmSchemeV1");
  }
}

export class UptoEvmScheme {
  constructor() {
    unused("UptoEvmScheme");
  }
}

export class AuthCaptureEvmScheme {
  constructor() {
    unused("AuthCaptureEvmScheme");
  }
}

export class BatchSettlementEvmScheme {
  constructor() {
    unused("BatchSettlementEvmScheme");
  }
}

export class ExactSvmScheme {
  constructor() {
    unused("ExactSvmScheme");
  }
}

export class ExactSvmSchemeV1 {
  constructor() {
    unused("ExactSvmSchemeV1");
  }
}

export class UptoSvmScheme {
  constructor() {
    unused("UptoSvmScheme");
  }
}

export class BuilderCodeClientExtension {
  constructor() {
    unused("BuilderCodeClientExtension");
  }
}

export class HTTPFacilitatorClient {
  constructor() {
    unused("HTTPFacilitatorClient");
  }
}

export function x402Client(): never {
  return unused("client");
}

export function toClientEvmSigner(): never {
  return unused("signer");
}

export const BUILDER_CODE_PATTERN = /^$/;
export const BUILDER_CODE_SCHEMA = {};
