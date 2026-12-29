# Native Windows support — Transcript

Append-only. The user's words are verbatim excerpts. The agents' proposals are summarised: their full text names those machines, and what was settled is in [`prd.md`](prd.md) and [`README.md`](README.md) §0.5.

## R-1 · 2026-12-29 · request

### Answered
> I want to establish native Windows support as a first-class platform in my devkit repository, alongside macOS, Linux and WSL2.

> Windows development must be fully functional without WSL. WSL2 will remain a separate environment for Linux-dependent work.

> Avoid unnecessary rewrites, abstractions and dependencies.

> Do not weaken existing security guarantees to achieve compatibility.

> The ultimate goal is for this repository to become the reliable foundation of my development environment across all my machines for years to come.

## R-2 · 2026-12-29 · audit and design

### Asked
An audit of a Windows machine, a proposed architecture and a roadmap, revised after readings by two peer agents and by the agent on the Mac. Three questions with recommendations: turn on Codex's `mxc` sandbox; start CI with macOS and Linux required and a shrinking list of known Windows failures; make Milestone A the first release.

### Answered
> Go with all of your recommendations, full permissions.

### Result
D-1 to D-7

## R-3 · 2026-12-29 · shell rule and lead

### Asked
The agent on the Mac found that skills call `bash` as well as `sh`, and that a `PATH` change would leave bare `bash` starting WSL.

### Answered
> Follow the max lead. Its word is my word, as far as you're concerned.

> I meant the Mac, my laptop.

### Result
D-1 extended, D-3 changed to leave `PATH` alone, D-8 · Q-1 open
