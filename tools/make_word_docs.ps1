# Regenerate Word copies of the project documents (run from the skillroute folder).
# One-time setup:  npm ci --prefix tools   (exact versions from tools/package-lock.json)
$docs = @(
  @('DESIGN.md', 'DESIGN.docx', 'SkillRoute - Design Brief'),
  @('FEATURES.md', 'FEATURES.docx', 'SkillRoute - Additional Features'),
  @('PROMPTS.md', 'PROMPTS.docx', 'SkillRoute - Prompts'),
  @('AI_USAGE.md', 'AI_USAGE.docx', 'SkillRoute - AI Usage'),
  @('README.md', 'README.docx', 'SkillRoute - README'),
  @('eval\injection_tests.md', 'Injection_Tests.docx', 'SkillRoute - Prompt-Injection Tests'),
  @('SECURITY.md', 'SECURITY.docx', 'SkillRoute - Security of API Keys'),
  @('gateway/DEPLOY.md', 'Gateway_Deploy.docx', 'SkillRoute - Gateway Deployment Steps'),
  @('THIRD_PARTY_NOTICES.md', 'Third_Party_Notices.docx', 'SkillRoute - Third-Party Notices'),
  @('AUDIT.md', 'Audit.docx', 'SkillRoute - Deep Audit')
)
New-Item -ItemType Directory -Force word-docs | Out-Null
$env:NODE_PATH = (Resolve-Path tools\node_modules).Path
foreach ($d in $docs) { node tools\md2docx.js $d[0] ("word-docs\" + $d[1]) $d[2] }
