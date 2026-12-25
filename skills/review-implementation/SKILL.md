---
name: "review:implementation"
description: "Checks whether merged code does what it was meant to do: follows the main flows from start to end and looks for wrong results, failures nobody handles, lost data, waste, and tests that prove nothing. Use to review how a repository or a feature is built; an open PR goes to /pr-review."
---

# Review: implementation

Does what we built do what it is meant to do, also when something goes wrong?

Follow [`../../share/review/repo-review.md`](../../share/review/repo-review.md): it has the scope, the reading order, the proof, the outcomes and the report. Every `../` path is relative to this skill's real directory: resolve it with `realpath` first.

## 1. Choose the flows

A flow is one thing the product does, from what starts it to its last effect: a person signs up, a nightly job runs, a payment arrives. List them from the ways in, the guides and the logs. Start with those people use most, and those where money, health or data is at stake.

For each one write what should happen, from the sources in the procedure's reading order. Nothing written about it anywhere is a finding too when the code had to guess. So is a flow that was promised and has no code: say for each story whether it is met, broken, missing or unknown.

## 2. Walk each one

Follow the data through the real code, from input to the last effect, across services when it crosses them. There, check that the versions deployed on both sides agree on the contract.

- **Right?** The result matches what was asked, units, time zones, rounding and empty values included.
- **Half done?** It stops in the middle: what is left behind, and does a second try repair it or do it twice?
- **At the same time?** Two of them run together, or one arrives late or out of order.
- **Refused?** The other side is slow, down, or answers something unexpected. Does the user learn it, or does the code carry on with a wrong value?
- **Wasteful?** A query per row, everything loaded to use a little, the same paid call made twice.
- **Visible?** If it broke tonight, who would know, and from what?

## 3. Compare with what really happens

Where you may, read logs, metrics and error reports, and query data read-only. A failure that happens every day comes before one you can imagine. Note how often, since when, and for how many people. Personal data stays where it is: describe it, don't copy it.

## 4. Ask the tests

Break the flow on purpose and run the tests that should notice. Tests that stay green don't cover it. Neither does one that fakes the part it claims to check.

## 5. Fix from the proof

The test that shows the fault is written first and stays as its regression test. Fix the cause where it starts, then look for the same mistake in the neighbouring flows.
