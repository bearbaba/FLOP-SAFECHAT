# FLOP SafeChat (experimental FLOP Testnet client)

**Security status: NOT AUDITED; NOT RELEASED FOR GENERAL PUBLIC PAYMENTS.**

Independent local-first FLOP Testnet inference client under the bearbaba GitHub account. This repository is community-maintained, not FLOP Labs. Owning a repository does not guarantee the safety of its code, dependencies, miners, browser extension or a user's computer.

## Design

- SubWallet extension only. No wallet import, seed phrase, private key, keystore, or backup-password route.
- Signing requires a separate user click and explicit SubWallet approval.
- Server-side hard cap of 5 Test FLOP (initial input 0.95) escrow per session. Selecting a model NEVER changes the user-entered escrow. If it is below the miner's minimum the send action remains disabled, and the user can manually adjust it; no transaction is signed without SubWallet approval. Entire escrow can be paid; no guarantee of refund.
- FLOP Testnet genesis pinned; one session at a time, with synchronous reservation before asynchronous balance checks.
- Local-only HTTP server binds 127.0.0.1:8789, with strict Host/Origin, random API token, JSON limit and CSP.
- Live miner discovery uses one pinned, independent directory (`https://flop.tensormesh.app/api/miners`). Results are filtered to acceptable HTTPS miner-host domains, models, valid Substrate SS58 checksums, and current minimum escrow ≤ 5 Test FLOP and no explicit unavailable/busy status. The FLOP SDK must still verify miner registration and receipt on chain. This directory is not official FLOP Labs; its listings are candidates, not security endorsements.
- Durable unresolved-session journal blocks duplicate attempts after process failure. No automatic replay.

## Run (Windows PowerShell)

Install Node.js 22+ and Git for Windows. Clone the **main** branch:

    git clone --branch main https://github.com/bearbaba/FLOP-SAFECHAT.git
    cd FLOP-SAFECHAT
    npm.cmd ci --ignore-scripts
    npm.cmd test
    npm.cmd start

Git Bash / macOS / Linux: use `npm` instead of `npm.cmd`. Existing installations: `git pull --ff-only origin main`, then `npm ci --ignore-scripts` and `npm test`. Do not restart during an unresolved payment merely to update the interface; preserve the journal.

Then open http://127.0.0.1:8789/ in Chrome with SubWallet, using a separate Testnet-only account. Do not use a wallet containing real funds.

**Real paid-session code path is enabled:** the app looks up currently advertised miner candidates, permits the user to select Qwen3-14B or Qwen3-8B, keeps the selected miner, model and endpoint; requires matching signed terms at opening (the candidate listing alone does not pin an exact signed offer), and confirms the escrow, routes signing to SubWallet, invokes `@flop-labs/sdk.runDirectSession`, displays the answer and settlement receipt, and compares pre-/post-session Agent Voucher balances from the on-chain asset. The directory may be offline or have no offers within the 5 FLOP cap; in that case no payment is initiated.

Each new message is a **new paid session**, but the last six exchanges are retained in memory while the local server is running for multi-turn context. Clear Chat or disconnect to remove this conversation from RAM. No chat history is written to disk. **End-to-end settlement on a real wallet has not yet been tested using this version**; the CI scenario simulates it. Treat this as an experimental Testnet client, not a guarantee of successful voucher generation.

## Sidebar-first interface

The local app now has a dark recent-chats sidebar, a wide message workspace, an anchored composer, and a wallet/Voucher panel. The sidebar supports New chat, switching and deleting threads; each thread has isolated in-memory context. Enter sends and Shift+Enter adds a newline. Mobile/tablet layouts can open sidebar and wallet as drawers.

**Privacy boundary:** chat history is volatile, retained only in the local Node process RAM. It is lost on app restart or wallet disconnect; deleting a chat does not delete already settled on-chain payment receipts. Wallet balances and Voucher metrics in the UI are read from the Testnet; the UI does not seed fake numbers or receipts.

## Wallet connection and localization

Click **Connect Wallet** in the top bar to request SubWallet access directly. Unlock SubWallet and approve this local site's permission prompt. With one shared SS58/Substrate account, the app connects automatically; if multiple accounts are shared, choose the Testnet account and click **Connect selected**. If no extension prompt appears, check SubWallet → Settings → Manage website access for this origin, reload, or try http://localhost:8789/. EVM-only addresses are rejected. This app never asks for a seed phrase.

User interaction guidance remains Vietnamese; all suggested chat prompts are in English. The Wallet and Voucher panel uses English labels and status text.

## Miner list changes at Send time

Paid sessions require a matching signed offer (`via: offer`); forced opening and automatic force fallback are disabled. A directory row is only a discovery hint, not proof of endpoint authorization. If no offer matches, do not increase escrow or retry blindly; inspect the unresolved journal and chain state before another payment.

The third-party directory's top 15 may be reordered between selection and Send. SafeChat now searches the freshly fetched complete candidate list for the **exact selected SS58 address, model and HTTPS endpoint**, even when that offer has moved outside the displayed top 15. If the selected offer is genuinely gone, or its minimum exceeds your escrow cap, payment is blocked **before opening a channel** and SafeChat never silently substitutes a different operator.

Use the compact **↻ Refresh miners** control to reload offers. Confirm the selected miner and escrow before every paid message. A prepayment error does not clear the prompt.

## Wallet state and payment progress

When a wallet is linked in the local server, My Wallet displays **Connected · FLOP Testnet** and live chain balances. Connect and Retry buttons are hidden until the account is disconnected. Disconnect is disabled while a transaction or extension signature is active.

The in-chat transaction tracker shows six **distinct observed milestones**: preparation, signature returned by SubWallet, channel ID prepared, miner result verified, SDK settlement result, and Agent Voucher balance increase observed on-chain. A channel ID is **not** proof of settlement; SDK settlement completion is **not** proof of Voucher minting. The timer is elapsed time only, not an ETA. Overlong sessions get a warning without automatically starting a replacement payment.

**Important:** If a session is currently opening/waiting for miner/settling, do not stop the local Node server or restart the app just to update the UI. Wait for confirmation or check the channel on Explorer first. A pre-existing unresolved session is blocked until on-chain status is independently reviewed.

## RPC startup timeout / official Testnet availability

The **only documented official FLOP Testnet WebSocket RPC** is `wss://testnet.flop.network`. SafeChat extends the FLOP SDK's default 10 s connection bound to **60 seconds** while retaining the expected genesis pin. It never silently falls back to Devnet or an unverified endpoint.

Use the **read-only** diagnostic (does not connect to a wallet or sign/spend):
    
    npm.cmd run rpc:check

It checks DNS, port 443, WebSocket RPC and the pinned chain genesis/header. If needed, set `FLOP_RPC_TIMEOUT_MS=60000` for Git Bash (`export FLOP_RPC_TIMEOUT_MS=60000`), or `$env:FLOP_RPC_TIMEOUT_MS="60000"` in PowerShell. Allowed range is 10000–120000 ms.

If TCP is reachable but RPC still times out, the public RPC may be overloaded or blocked on your network. Try a different network to diagnose; do not replace it with Devnet or unknown endpoints. **Never remove or alter a pending session journal** to bypass a connection error. CI uses mocked RPC; it does not guarantee live network access.

## If an inference or settlement becomes unresolved

Use **Xử lý phiên cũ** (Resolve previous session) on the channel card. The app checks finalized state, original wallet, SLA expiry and absence of settled turns/dispute/work. If eligible, explicitly approve a `computeChannel.timeout` transaction in SubWallet (estimated fee limit 0.03 Test FLOP; actual fee may vary). A matching finalized refund event and closed channel are required before unlocking. An already closed channel requires separate acknowledgment and is not labeled as a refund. Unknown recovery submissions remain locked; no automatic retries. Live wallet recovery is not yet validated end-to-end.

For read-only journal diagnostics, run:

    npm.cmd run recovery

Review the on-chain channel, escrow and settlement. Never immediately resend a prompt after a timeout. Only after independent verification, an operator may archive the local lock using the documented acknowledgment flow. Archiving a file does not refund funds or cancel on-chain transactions.

## Dependencies and security scope

Pinned npm package lock and exact FLOP SDK 0.15.0; use npm ci --ignore-scripts, not npm install. Dependency integrity is not an independent source-code security audit. Avoid entering secrets into prompts: miners may process them. All wallet actions still require careful SubWallet review. Voucher Testnet does not guarantee Mainnet reward eligibility or value.

**Before broad public rollout:** perform one explicitly authorized user-authorized Test FLOP end-to-end session at a currently published miner minimum, confirm the miner's registry identity, actual channel settlement and voucher increase on explorer, review SDK dependencies and obtain independent security scrutiny. A PASS in CI is not a live paid settlement.

See README_VI.md for the full Vietnamese guide.
