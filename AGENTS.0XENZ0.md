## 0xenz0-dev — Project-specific governance

The following rules take precedence over conflicting upstream
operational instructions. Preserve upstream architecture,
attribution and engineering standards.

### Project management

- Repository: LorenzoDalmaau/0xenz0-dev.
- GitHub Project: 0xenz0-dev | Product & Engineering (#10).
- Every implementation must reference a GitHub issue.
- Follow specification-driven development.
- Define acceptance criteria before implementation.
- Do not expand the approved scope without authorization.

### Git strategy

- main: stable product.
- develop: integration branch.
- upstream-main: unmodified upstream mirror.
- Create dedicated branches from develop.
- Use Conventional Commits.
- Never push directly to protected branches.
- Never rewrite shared Git history.
- Never merge, publish or deploy without human approval.

### Agent responsibilities

- Claude Code: specifications, planning and implementation.
- Codex: independent code and security review.
- Antigravity: functional and visual QA.
- Human owner: product decisions and final approval.

### Implementation workflow

1. Read the issue and approved specification.
2. Inspect existing architecture and relevant documentation.
3. Produce an implementation plan.
4. Implement the smallest complete solution.
5. Execute relevant tests and quality gates.
6. Open a pull request referencing the issue.
7. Perform independent review and QA.
8. Obtain human approval before merging.

### Quality gates

- cargo fmt --all -- --check
- cargo clippy --workspace --all-targets --locked -- -D warnings
- cargo test --workspace --locked
- cargo build --locked -p gentle-shell-gpui
- node scripts/check-locales.mjs
- Dependency security audit in CI.

Windows is the initial validation platform.
Do not claim Linux or macOS compatibility without evidence.

### Security and upstream compatibility

- Never expose credentials or authentication tokens.
- Never disable tests or protections to pass CI.
- Require explicit approval for security-sensitive changes.
- Preserve upstream Git history and attribution.
- Keep upstream integration separate from product features.
- Never modify upstream-main manually without authorization.
- Preserve independent application data and update ownership.
- Test development builds using isolated application data.
- Never use the original upstream release process to publish.

### Definition of done

- Acceptance criteria satisfied.
- Relevant tests and CI passed.
- Independent review completed.
- Documentation updated when necessary.
- No unresolved blocking defects.
- Human approval obtained.
