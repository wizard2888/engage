// Computes the bytes32 communityId from a slug, matching what registerCommunity()
// and community-links.json both need to agree on.
//
// Usage: node scripts/community-id.js "my-first-community"

const { ethers } = require("ethers");

const slug = process.argv[2];
if (!slug) {
  console.log('Usage: node scripts/community-id.js "your-slug-here"');
  process.exit(1);
}

const communityId = ethers.id(slug); // keccak256(utf8Bytes(slug))
console.log(`Slug:        ${slug}`);
console.log(`communityId: ${communityId}`);
console.log("\nUse this communityId both when calling registerCommunity() on-chain");
console.log("and as the key in community-links.json.");
