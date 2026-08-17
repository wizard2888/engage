// Vercel serverless function: /api/join
//
// This is the ONLY place the real invite link is revealed. It requires two things
// before releasing anything:
//   1. A valid signature proving the caller actually controls the wallet address
//      they claim to be (otherwise anyone could pass in a DIFFERENT qualifying
//      wallet's address and get the invite link without holding the token).
//   2. On-chain confirmation, read fresh from CommunityGate, that that address
//      currently holds enough of the gating token.
//
// Configure these in Vercel's Environment Variables (Settings -> Environment
// Variables), NOT in this file or in .env committed to git:
//   RPC_URL             e.g. https://rpc.bohr.life (testnet) or https://rpc.botchain.ai (mainnet)
//   CONTRACT_ADDRESS    your deployed CommunityGate address
//
// Neither of these is secret (both are public on-chain info), but keeping them
// as env vars means you can switch networks without editing code.

const { ethers } = require("ethers");
const communityLinks = require("../community-links.json");

const CONTRACT_ABI = [
  "function checkAccess(bytes32 communityId, address wallet) external view returns (bool)",
];

module.exports = async (req, res) => {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  const { communityId, address, signature } = req.body || {};

  if (!communityId || !address || !signature) {
    res.status(400).json({ error: "Missing communityId, address, or signature" });
    return;
  }

  // 1. Verify the signature actually proves ownership of `address`.
  const expectedMessage = `Join community ${communityId} for ${address}`;
  let recovered;
  try {
    recovered = ethers.verifyMessage(expectedMessage, signature);
  } catch (err) {
    res.status(400).json({ error: "Invalid signature" });
    return;
  }

  if (recovered.toLowerCase() !== address.toLowerCase()) {
    res.status(403).json({ error: "Signature does not match the claimed address" });
    return;
  }

  // 2. Check on-chain, right now, whether this address currently qualifies.
  const rpcUrl = process.env.RPC_URL;
  const contractAddress = process.env.CONTRACT_ADDRESS;

  if (!rpcUrl || !contractAddress) {
    res.status(500).json({ error: "Server misconfigured: RPC_URL or CONTRACT_ADDRESS not set" });
    return;
  }

  try {
    const provider = new ethers.JsonRpcProvider(rpcUrl);
    const contract = new ethers.Contract(contractAddress, CONTRACT_ABI, provider);
    const hasAccess = await contract.checkAccess(communityId, address);

    if (!hasAccess) {
      res.status(403).json({ error: "This wallet does not currently hold enough of the gating token" });
      return;
    }

    // 3. Only now, after both checks pass, reveal the actual invite link.
    const entry = communityLinks[communityId];
    if (!entry) {
      res.status(404).json({ error: "Community link not configured on the server" });
      return;
    }

    res.status(200).json({ title: entry.title, url: entry.url });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to verify on-chain token balance" });
  }
};
