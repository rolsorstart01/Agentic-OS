import { LegalPage } from '@/components/legal/LegalPage';

export const metadata = { title: 'Terms of Service · Flowtide OS' };

export default function TermsPage() {
  return (
    <LegalPage title="Terms of Service">
      <p>
        This Flowtide OS instance is run by [Operator name] (&quot;we&quot;), [Contact email]. By signing in you agree to these terms.
      </p>
      <h2>1. Access</h2>
      <p>
        Accounts are created by the operator. Keep your password private; you are responsible for activity under your account.
      </p>
      <h2>2. AI agents and tools</h2>
      <p>
        Agents generate output with AI models (local models through Ollama, and cloud models through OpenRouter when cloud
        fallback is on). Output can be inaccurate, incomplete or unsafe. Agents can run tools such as terminal commands,
        file access, GitHub actions and market-data lookups. Review every tool request before approving it; you are responsible
        for actions you approve.
      </p>
      <h2>3. Not financial advice</h2>
      <p>
        Market data and any trading-related output are for information only and are not investment advice.
      </p>
      <h2>4. Acceptable use</h2>
      <p>
        Do not use this instance for anything unlawful, to attack other systems, or to process other people&apos;s personal data
        without a lawful basis. Follow the terms of the AI model and data providers you use through it.
      </p>
      <h2>5. No warranty and liability</h2>
      <p>
        The service is provided &quot;as is&quot;. To the extent the law allows, we are not liable for losses caused by AI output or by
        tool actions you approved.
      </p>
      <h2>6. Law and contact</h2>
      <p>
        These terms are governed by the laws of India; courts at [City] have jurisdiction. Questions or grievances:
        [Grievance officer name], [Contact email].
      </p>
    </LegalPage>
  );
}
