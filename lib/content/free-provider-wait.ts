import { Deferred } from "../jobs/deferred";

export class FreeProviderWait extends Deferred {
  constructor(retryAt = new Date(Date.now() + 65000)) {
    super(
      "Free AI providers are temporarily busy. Wait for capacity to reset; paid fallback remains disabled.",
      retryAt,
    );
  }
}
