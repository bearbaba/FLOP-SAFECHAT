# FLOP SafeChat (experimental FLOP Testnet client)

**Security status: NOT AUDITED; NOT RELEASED FOR GENERAL PUBLIC PAYMENTS.**

Independent local-first FLOP Testnet inference client under the bearbaba GitHub account. This repository is community-maintained, not FLOP Labs. Owning a repository does not guarantee the safety of its code, dependencies, miners, browser extension or a user's computer.

## Design

- SubWallet extension only. No wallet import, seed phrase, private key, keystore, or backup-password route.
- Signing requires a separate user click and explicit SubWallet approval.
- Server-side hard cap of 0.95 Test FLOP escrow per session. Entire escrow can be paid; no guarantee of refund.
- FLOP Testnet genesis pinned; one session at a time, with synchronous reservation before asynchronous balance checks.
- Local-only HTTP server binds 127.0.0.1:8789, with strict Host/Origin, random API token, JSON limit and CSP.
- Miner allowlist is intentionally empty, and arbitrary user-supplied miner URLs are rejected.
- Durable unresolved-session journal blocks duplicate attempts after process failure. No automatic replay.

## Run (Windows PowerShell)

Install Node.js 22+ and Git for Windows. Clone the **develop** branch:

    git clone --branch develop https://github.com/bearbaba/FLOP-SAFECHAT.git
    cd FLOP-SAFECHAT
    npm.cmd ci --ignore-scripts
    npm.cmd test
    npm.cmd start

Then open http://127.0.0.1:8789/ in Chrome with SubWallet, using a separate Testnet-only account. Do not use a wallet containing real funds.

The miner configuration is intentionally empty at config/miners.json. **A successful clone/start is not a working paid inference session.** A maintainer must separately verify the miner's SS58 identity, session HTTPS origin, model, calibration and minimum escrow before any paid Testnet trial. The application has NOT yet passed live settlement testing.

## If an inference or settlement becomes unresolved

Run:

    npm.cmd run recovery

Review the on-chain channel, escrow and settlement. Never immediately resend a prompt after a timeout. Only after independent verification, an operator may archive the local lock using the documented acknowledgment flow. Archiving a file does not refund funds or cancel on-chain transactions.

## Dependencies and security scope

Pinned npm package lock and exact FLOP SDK 0.14.0; use npm ci --ignore-scripts, not npm install. Dependency integrity is not an independent source-code security audit. Avoid entering secrets into prompts: miners may process them. All wallet actions still require careful SubWallet review. Voucher Testnet does not guarantee Mainnet reward eligibility or value.

**Before public rollout:** validate candidate miners, successfully test an actual paid session with recorded settlement/receipt, review SDK and dependencies, and obtain independent security scrutiny.

See README_VI.md for the full Vietnamese guide.
