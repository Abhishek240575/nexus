export default function ChildSafety() {
  return (
    <div className="min-h-screen bg-white dark:bg-black">
    <div className="max-w-3xl mx-auto px-4 py-10 text-gray-900 dark:text-white">
      <h1 className="text-3xl font-bold mb-2">Child Safety Standards</h1>
      <p className="text-gray-500 text-sm mb-8">Deemona Nexus (com.deemona.app) — Last updated: August 2026</p>

      <section className="mb-8">
        <h2 className="text-xl font-semibold mb-3">Our Commitment</h2>
        <p className="text-gray-700 dark:text-gray-300 leading-relaxed">
          Deemona Nexus, operated by Deemona Global Solutions, is committed to maintaining a safe platform for all users.
          We have a zero-tolerance policy toward Child Sexual Abuse and Exploitation (CSAE) in any form.
          Any content, behavior, or activity that exploits, abuses, or endangers children is strictly prohibited on Deemona Nexus.
        </p>
      </section>

      <section className="mb-8">
        <h2 className="text-xl font-semibold mb-3">Prohibited Content and Behavior</h2>
        <p className="text-gray-700 dark:text-gray-300 mb-3">Deemona Nexus explicitly prohibits:</p>
        <ul className="list-disc pl-6 space-y-2 text-gray-700 dark:text-gray-300">
          <li>Child Sexual Abuse Material (CSAM) of any kind</li>
          <li>Grooming, solicitation, or exploitation of minors</li>
          <li>Any sexual content involving individuals under the age of 18</li>
          <li>Sharing, distributing, or linking to CSAE content</li>
          <li>Any communication intended to exploit or harm children</li>
          <li>Content that normalizes or promotes abuse of minors</li>
        </ul>
      </section>

      <section className="mb-8">
        <h2 className="text-xl font-semibold mb-3">Reporting Mechanism</h2>
        <p className="text-gray-700 dark:text-gray-300 leading-relaxed">
          Deemona Nexus provides an in-app reporting mechanism on every post and user profile.
          Users can report any content or account that violates our Child Safety Standards by tapping the
          report button (menu icon) on any post or profile. All reports are reviewed by our moderation team within 24 hours.
        </p>
      </section>

      <section className="mb-8">
        <h2 className="text-xl font-semibold mb-3">How We Handle CSAM Reports</h2>
        <p className="text-gray-700 dark:text-gray-300 leading-relaxed">Upon receiving a report of CSAM or CSAE content:</p>
        <ul className="list-disc pl-6 space-y-2 text-gray-700 dark:text-gray-300 mt-3">
          <li>The content is immediately removed pending review</li>
          <li>The offending account is permanently suspended</li>
          <li>The incident is reported to the National Center for Missing &amp; Exploited Children (NCMEC) as required by law</li>
          <li>Relevant information is preserved and provided to law enforcement upon request</li>
        </ul>
      </section>

      <section className="mb-8">
        <h2 className="text-xl font-semibold mb-3">Legal Compliance</h2>
        <p className="text-gray-700 dark:text-gray-300 leading-relaxed">
          Deemona Nexus complies with all applicable child safety laws and regulations, including the
          Protection of Children from Sexual Offences (POCSO) Act, 2012 (India), and all applicable
          international child safety standards and regulations.
        </p>
      </section>

      <section className="mb-8">
        <h2 className="text-xl font-semibold mb-3">Child Safety Grievance Officer</h2>
        <p className="text-gray-700 dark:text-gray-300 mb-3">
          In accordance with applicable laws, Deemona Global Solutions has appointed a dedicated Child Safety Grievance Officer:
        </p>
        <div className="p-4 bg-gray-50 dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800">
          <p className="font-semibold text-gray-900 dark:text-white">Abhishek</p>
          <p className="text-gray-500 text-sm">Child Safety Grievance Officer</p>
          <p className="text-gray-500 text-sm">Deemona Global Solutions</p>
          <p className="text-brand mt-2">abhishek240575@gmail.com</p>
          <p className="text-gray-500 text-sm mt-1">Response time: Within 24 hours</p>
        </div>
      </section>

      <section className="mb-8">
        <h2 className="text-xl font-semibold mb-3">External Resources</h2>
        <ul className="space-y-2 text-gray-700 dark:text-gray-300">
          <li><a href="https://www.ncmec.org" target="_blank" rel="noopener noreferrer" className="text-brand hover:underline">National Center for Missing &amp; Exploited Children (NCMEC)</a></li>
          <li><a href="https://cybercrime.gov.in" target="_blank" rel="noopener noreferrer" className="text-brand hover:underline">India Cybercrime Reporting Portal</a></li>
          <li><a href="https://www.iwf.org.uk" target="_blank" rel="noopener noreferrer" className="text-brand hover:underline">Internet Watch Foundation (IWF)</a></li>
        </ul>
      </section>

      <p className="text-xs text-gray-400 mt-10 border-t border-gray-200 dark:border-gray-800 pt-6">
        This policy applies to Deemona Nexus (com.deemona.app), developed and operated by Deemona Global Solutions.
        For general terms, see our <a href="/terms" className="text-brand hover:underline">Terms of Service</a> and <a href="/privacy" className="text-brand hover:underline">Privacy Policy</a>.
      </p>
    </div>
    </div>
  );
}
