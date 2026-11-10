// Local browser fixture only. Never load in the production web app or worker.
if (process.env.BUFFER_BROWSER_FIXTURE === "1") {
  if (process.env.PROVIDER_MODE !== "mock" || process.env.DRY_RUN !== "1" || process.env.BUFFER_API_KEY !== "fixture-only")
    throw new Error("Buffer browser fixtures require mock providers and dry-run");
  const nativeFetch = globalThis.fetch;
  const channel = { id: "fixture-channel", name: "buffer_fixture_only", service: "instagram", organizationId: "fixture-org", isDisconnected: false, isLocked: false, isQueuePaused: false };
  globalThis.fetch = async (url, options) => {
    if (String(url) !== "https://api.buffer.com") return nativeFetch(url, options);
    const { query } = JSON.parse(String(options?.body));
    let data;
    if (query.includes("StudioOrganizations")) data = { account: { organizations: [{ id: "fixture-org" }] } };
    else if (query.includes("StudioChannels")) data = { channels: [channel] };
    else if (query.includes("StudioChannel")) data = { channel };
    else throw new Error("The browser fixture must never create a real Buffer post");
    return new Response(JSON.stringify({ data }), { headers: { "content-type": "application/json" } });
  };
}
