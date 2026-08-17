const hre = require("hardhat");

async function main() {
  console.log(`Deploying CommunityGate to ${hre.network.name}...`);

  const CommunityGate = await hre.ethers.getContractFactory("CommunityGate");
  const contract = await CommunityGate.deploy();
  await contract.waitForDeployment();

  const address = await contract.getAddress();
  console.log(`CommunityGate deployed to: ${address}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
