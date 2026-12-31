export function buildWorkflowSnippet() {
  return `- name: Report test failure to RepoTrace
  if: failure()
  env:
    REPROTRACE_URL: \${{ secrets.REPROTRACE_URL }}
    REPROTRACE_SECRET: \${{ secrets.REPROTRACE_SECRET }}
    REPO: \${{ github.repository }}
    SHA: \${{ github.sha }}
    TEST_FILE: test/users.test.js
  run: |
    node --input-type=module -e '
      import crypto from "node:crypto";

      const baseUrl = (process.env.REPROTRACE_URL || "").replace(/\\/+$/, "");
      const secret = process.env.REPROTRACE_SECRET || "";
      if (!baseUrl || !secret) {
        throw new Error("Missing REPROTRACE_URL or REPROTRACE_SECRET.");
      }

      const body = JSON.stringify({
        repo: process.env.REPO,
        sha: process.env.SHA,
        workflowRunId: Number(process.env.GITHUB_RUN_ID),
        workflowRunAttempt: Number(process.env.GITHUB_RUN_ATTEMPT),
        testFile: process.env.TEST_FILE,
      });
      const signature = crypto
        .createHmac("sha256", secret)
        .update(body, "utf8")
        .digest("hex");

      const res = await fetch(\`\${baseUrl}/webhook\`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-signature-256": \`sha256=\${signature}\`,
        },
        body,
      });
      if (!res.ok) {
        throw new Error(\`RepoTrace webhook returned HTTP \${res.status}\`);
      }
    '`
    .split('\n')
    .map((line) => (line.length > 0 ? `      ${line}` : line))
    .join('\n');
}
