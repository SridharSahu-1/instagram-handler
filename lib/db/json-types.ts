// Database.query accepts JSON text (JSON.stringify(value)) for explicit ::jsonb
// parameters, matching PGlite. Postgres.js otherwise stringifies that text again
// once PostgreSQL describes the parameter as JSON/JSONB.
export const postgresJsonTypes = {
  jsonText: {
    to: 114,
    from: [114, 3802],
    serialize: (value: unknown) =>
      typeof value === "string" ? value : JSON.stringify(value),
    parse: (value: string): unknown => JSON.parse(value),
  },
};
