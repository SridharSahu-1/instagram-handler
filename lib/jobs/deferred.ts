export class Deferred extends Error {
  constructor(
    message: string,
    public retryAt?: Date,
  ) {
    super(message);
  }
}
