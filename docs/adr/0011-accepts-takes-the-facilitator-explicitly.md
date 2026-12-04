# `accepts()` takes the facilitator explicitly

`accepts({ name, price, env, facilitator, scheme? })` requires `facilitator`: one facilitator client or an array. The plan had it default to the platform's Facilitator, but the Facilitator's `GET /supported` needs an API key, and `accepts()` has no API key to send. A default would fail with `401` on every call. The Provider already builds `createFacilitator({ apiKey })` to pass to `x402ResourceServer`, so passing the same value to `accepts()` costs one line.

## Considered Options

- **Make `GET /supported` public on the Facilitator:** rejected for now. It reverses #11's rule that every Facilitator route needs the API key, to save one argument.
- **Read the API key from an environment variable inside the SDK:** rejected. It adds a hidden setting with a name the Provider must guess, and Workers have no `process.env` by default.
- **Default to a keyless client that fails with a clear error:** rejected. A default that always fails is a required argument with a worse error.

## Consequences

- Making `facilitator` optional later is not a breaking change, so a public `/supported` can bring the default back.
