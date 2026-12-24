import { LegalPage } from '@/components/legal/LegalPage';

export const metadata = { title: 'Privacy Policy · Flowtide OS' };

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy Policy">
      <p>
        This instance of Flowtide OS is self-hosted by [Operator name] (&quot;we&quot;), who is the data fiduciary (controller) under
        India&apos;s Digital Personal Data Protection Act, 2023, and, where they apply, the GDPR and CCPA/CPRA.
      </p>
      <h2>1. What we store</h2>
      <ul>
        <li>Your account: username, a hashed password (never the password itself), role and sign-up date.</li>
        <li>Sign-in sessions: a hashed refresh token in an HttpOnly cookie and in the database, kept up to 7 days.</li>
        <li>What you ask agents and what they reply (tasks), plus memory notes and embeddings agents create from your sessions.</li>
        <li>Technical logs on the server for security and debugging.</li>
      </ul>
      <h2>2. Why</h2>
      <p>To sign you in, run the agents and tools you ask for, keep useful context between tasks, and keep the system secure.</p>
      <h2>3. Where your data goes (sub-processors)</h2>
      <ul>
        <li><strong>Local AI (Ollama)</strong> — runs on the operator&apos;s own machines; prompts stay on those machines.</li>
        <li><strong>OpenRouter</strong> — only when cloud fallback is on; your prompt and context are sent to OpenRouter and the model provider it routes to (for example Anthropic, OpenAI, Google or Meta).</li>
        <li><strong>GitHub</strong> — when an agent uses the GitHub tool.</li>
        <li><strong>Alpha Vantage / Polygon</strong> — market-data lookups by the trading tool (ticker symbols, not your personal data).</li>
        <li><strong>SerpAPI</strong> — web searches an agent runs (the search query).</li>
        <li><strong>Google Fonts</strong> — the interface loads fonts from Google, which sees your IP address.</li>
        <li><strong>Cloudflare or Tailscale</strong> — only if the operator uses them for remote access.</li>
      </ul>
      <p>Some of these providers process data outside India. We do not sell personal data or use it for advertising.</p>
      <h2>4. Cookies</h2>
      <p>
        We use one strictly necessary cookie (the sign-in refresh token) and local storage for interface preferences. There are no
        analytics or advertising cookies, so no cookie banner is shown.
      </p>
      <h2>5. How long we keep it</h2>
      <p>
        Tasks and memory are kept until you delete them or your account; vector embeddings are not removed by account deletion and expire after [90] days. Sessions expire
        after 7 days. Server logs are kept for up to [N] days.
      </p>
      <h2>6. Your rights</h2>
      <p>
        You can download all your data (Settings → Your data → Export my data) and permanently delete your account and tasks
        (Settings → Delete my account). You can also ask us to correct your data, withdraw consent, nominate someone to act for
        you, or complain to the Data Protection Board of India or your local regulator. Contact [Contact email]; we reply within 30 days.
      </p>
      <h2>7. Children</h2>
      <p>
        This service is not for anyone under 18. Under the DPDP Act we would need verifiable parental consent to process a
        child&apos;s data, so we do not create accounts for children.
      </p>
      <h2>8. Contact and grievance officer</h2>
      <p>[Operator name], [Address]. Grievance officer: [Grievance officer name], [Contact email].</p>
    </LegalPage>
  );
}
