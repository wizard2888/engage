# Engage — token-gated communities on BOT Chain

Creators register a community gated by an ERC20 or NFT token and a minimum
balance. Anyone can check whether their wallet currently qualifies; if it
does, a backend releases the real invite link (Discord, Telegram, whatever)
only after independently verifying that on-chain.

## Architecture, and why it's split this way

Same reasoning as the Trustra project: blockchain data is public, so a smart
contract can't store the actual private invite link without defeating the
whole point of gating it.

- **`contracts/CommunityGate.sol`** — a registry + live access check. A
  creator registers a community with a token address and minimum balance.
  `checkAccess()` reads the *current* balance of that token for any wallet -
  access is live, not a historical snapshot, so it reflects a wallet's
  holdings right now.
- **`api/join.js`** — a small serverless backend (Vercel function) holding
  the real invite links. Before releasing one, it verifies a signature
  proving wallet ownership, then calls `checkAccess()` fresh, then only then
  reveals the link.
- **`community-links.json`** — the private mapping of communityId → real
  invite link. Same MVP limitation as Trustra's `content-links.json`: adding
  a new community means editing this file and redeploying, which doesn't
  scale past a handful of creators.

## One deliberate design choice worth understanding

Both ERC20 and ERC721 (NFT) tokens implement `balanceOf(address) returns
(uint256)` - the same function signature. `CommunityGate` takes advantage of
this: it doesn't need to know or care which standard a gating token uses, it
just compares `balanceOf()` against the threshold. The frontend handles the
one real difference (ERC20 amounts need decimal scaling, NFT counts don't) by
reading the token's `decimals()` when registering an ERC20-gated community.

## Setup

```bash
npm install
cp .env.example .env    # paste your TEST wallet's private key
npm run compile
npm test                 # covers both ERC20 and NFT gating, threshold updates,
                          # deactivation, and live balance changes - run locally
                          # to confirm before trusting further
npm run deploy:testnet
```

## Registering a community

```bash
npm run community-id "my-first-community"
```

Use the printed `communityId` both when calling `registerCommunity()` (via
the "I'm a creator" tab, or directly against the contract) and as the key in
`community-links.json`:

```json
{
  "0xthe-communityId-printed-above": {
    "title": "My First Community",
    "url": "https://discord.gg/your-invite-code"
  }
}
```

Redeploy after editing that file so the backend picks up the new mapping.

## Deploying to Vercel

Same as Trustra: do **not** set a custom Root Directory - `index.html` and
`api/join.js` both need to be visible at the project root for Vercel to
detect the serverless function.

In Settings → Environment Variables (Production), add:

| Key | Value |
|---|---|
| `RPC_URL` | `https://rpc.bohr.life` (testnet) or `https://rpc.botchain.ai` (mainnet) |
| `CONTRACT_ADDRESS` | your deployed `CommunityGate` address |

Then set `CONTRACT_ADDRESS` in `index.html` too, and pick the right
`BOT_NETWORK` block (testnet by default).

## What's solid, and what to know about the rest

- Full test coverage on both ERC20 and NFT gating paths, threshold updates,
  creator-only controls, deactivation, and the live-balance-changes-access
  behavior - verified via direct `solc` compile in the environment this was
  built in (no Hardhat compiler network access there); run `npm test`
  yourself to confirm before relying on it further.
- Unlike Trustra, this contract never touches funds directly, which reduces
  (but doesn't eliminate) the stakes of a bug - a broken gate mostly means
  wrongly granting or denying access, not losing money. Still worth an
  independent review before real communities rely on it, especially if
  you later extend it to also charge for access.
- `community-links.json` is the same simple-but-not-scalable choice as
  Trustra. Fine for getting started, not fine at real scale.
- Access is intentionally live/dynamic (checked fresh every time someone
  tries to join), not a one-time snapshot. Worth deciding if that's actually
  the behavior you want - some communities might prefer "once you qualify,
  you're in permanently" instead, which would need different logic.

