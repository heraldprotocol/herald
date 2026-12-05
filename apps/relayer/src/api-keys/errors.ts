import { TaggedError } from "better-result";

export class ApiKeyCapReachedError extends TaggedError("ApiKeyCapReachedError")<{
  limit: number;
  message: string;
}> {
  constructor(args: { limit: number }) {
    super({
      ...args,
      message: `You have ${args.limit} active API keys, the most a Provider can have. No key was created. Revoke one first.`,
    });
  }
}

export class ApiKeyNotFoundError extends TaggedError("ApiKeyNotFoundError")<{
  apiKeyId: string;
  message: string;
}> {
  constructor(args: { apiKeyId: string }) {
    super({
      ...args,
      message: `You have no API key with the ID ${args.apiKeyId}. Nothing was revoked.`,
    });
  }
}

export class ApiKeyAlreadyRevokedError extends TaggedError("ApiKeyAlreadyRevokedError")<{
  apiKeyId: string;
  message: string;
}> {
  constructor(args: { apiKeyId: string }) {
    super({
      ...args,
      message: `The API key ${args.apiKeyId} is already revoked. Nothing changed.`,
    });
  }
}
