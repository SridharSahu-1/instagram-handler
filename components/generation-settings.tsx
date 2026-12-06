import { freeModelStatus } from "@/lib/content/free-models";
import { geminiApiKey } from "@/lib/costs/gemini-free-tier";

// Server Component: only presence flags and public model metadata are rendered.
// Never pass an environment value to a client component or a credential form.
export function GenerationSettings() {
  const status = freeModelStatus();
  return (
    <section className="panel">
      <div className="section-heading">
        <h2>Writing models & generation</h2>
        <span className="tag">FREE TIERS</span>
      </div>
      <p>
        {status.enabled
          ? "Free-model routing enabled. Only models with configured keys are tried, in order."
          : "Four-model routing is installed. Enable FREE_LLM_MODE=1 in hosting settings to use it."}
      </p>
      {status.error ? <p role="alert">{status.error}</p> : null}
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Model</th>
              <th>Provider</th>
              <th>Configuration</th>
              <th>Required key</th>
            </tr>
          </thead>
          <tbody>
            {status.models.map((m) => (
              <tr key={m.id}>
                <td>
                  {m.name}
                  <br />
                  <small>{m.model}</small>
                </td>
                <td>{m.provider}</td>
                <td>
                  {!m.selected
                    ? "Excluded from routing"
                    : m.keyPresent
                      ? "Key present · access not verified"
                      : "Key missing"}
                </td>
                <td>
                  <a href={m.keyUrl} target="_blank" rel="noreferrer">
                    {m.keyName}
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted">
        Google also accepts GOOGLE_GENERATIVE_AI_API_KEY, matching X Handler’s
        variable name. Save keys privately in the hosting dashboard, then
        redeploy. Groq’s two models share account limits; four models do not
        mean four independent quotas.
      </p>
      <p className="muted">
        Use unbilled/free Google and Groq accounts. API keys do not reveal
        billing tier. OpenRouter uses only the listed :free model, checks
        current zero pricing and forbids paid routing. Requests stop when no
        free route is available.
      </p>
      <dl>
        <dt>Hindi narration</dt>
        <dd>
          {geminiApiKey()
            ? "Google key present · speech not verified"
            : "Google key missing"}
        </dd>
        <dt>Reel rendering</dt>
        <dd>
          Generate automatically finds and checks matching photographs, then
          renders on Vercel. Saved work can be continued if a request reaches
          its time limit. Scheduled publication still requires the scheduling
          worker.
        </dd>
        <dt>AI images and video clips</dt>
        <dd>
          Automatic generation uses licensed stock photographs. Photographic AI
          generation and generated video clips are not enabled.
        </dd>
      </dl>
    </section>
  );
}
