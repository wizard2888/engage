const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("CommunityGate", function () {
  let gate, creator, memberA, memberB, outsider;
  const communityId = ethers.id("my-first-community");

  beforeEach(async function () {
    [creator, memberA, memberB, outsider] = await ethers.getSigners();
    const CommunityGate = await ethers.getContractFactory("CommunityGate");
    gate = await CommunityGate.deploy();
    await gate.waitForDeployment();
  });

  describe("registration", function () {
    it("registers a community with a token and threshold", async function () {
      const MockERC20 = await ethers.getContractFactory("MockERC20");
      const token = await MockERC20.deploy();
      await token.waitForDeployment();
      const tokenAddr = await token.getAddress();

      await gate.connect(creator).registerCommunity(communityId, tokenAddr, ethers.parseUnits("100", 18));
      const community = await gate.communities(communityId);
      expect(community.creator).to.equal(creator.address);
      expect(community.token).to.equal(tokenAddr);
      expect(community.active).to.equal(true);
    });

    it("prevents registering the same community ID twice", async function () {
      const MockERC20 = await ethers.getContractFactory("MockERC20");
      const token = await MockERC20.deploy();
      await token.waitForDeployment();

      await gate.connect(creator).registerCommunity(communityId, await token.getAddress(), 100);
      await expect(
        gate.connect(creator).registerCommunity(communityId, await token.getAddress(), 100)
      ).to.be.revertedWith("Community ID already registered");
    });
  });

  describe("ERC20-gated access", function () {
    let token, tokenAddr;
    const threshold = ethers.parseUnits("100", 18);

    beforeEach(async function () {
      const MockERC20 = await ethers.getContractFactory("MockERC20");
      token = await MockERC20.deploy();
      await token.waitForDeployment();
      tokenAddr = await token.getAddress();
      await gate.connect(creator).registerCommunity(communityId, tokenAddr, threshold);
    });

    it("grants access to a wallet holding enough tokens", async function () {
      await token.mint(memberA.address, ethers.parseUnits("150", 18));
      expect(await gate.checkAccess(communityId, memberA.address)).to.equal(true);
    });

    it("denies access to a wallet holding too few tokens", async function () {
      await token.mint(memberB.address, ethers.parseUnits("50", 18));
      expect(await gate.checkAccess(communityId, memberB.address)).to.equal(false);
    });

    it("denies access to a wallet holding nothing", async function () {
      expect(await gate.checkAccess(communityId, outsider.address)).to.equal(false);
    });

    it("reflects live balance changes, not a historical snapshot", async function () {
      await token.mint(memberA.address, ethers.parseUnits("150", 18));
      expect(await gate.checkAccess(communityId, memberA.address)).to.equal(true);

      // transfer tokens away - access should now be denied
      await token.connect(memberA).transfer(outsider.address, ethers.parseUnits("100", 18));
      expect(await gate.checkAccess(communityId, memberA.address)).to.equal(false);
    });
  });

  describe("NFT-gated access", function () {
    let nft, nftAddr;

    beforeEach(async function () {
      const MockERC721 = await ethers.getContractFactory("MockERC721");
      nft = await MockERC721.deploy();
      await nft.waitForDeployment();
      nftAddr = await nft.getAddress();
      // require holding at least 1 NFT
      await gate.connect(creator).registerCommunity(communityId, nftAddr, 1);
    });

    it("grants access to a wallet holding at least one NFT", async function () {
      await nft.mint(memberA.address);
      expect(await gate.checkAccess(communityId, memberA.address)).to.equal(true);
    });

 it("denies access to a wallet holding no NFTs", async function () {
      expect(await gate.checkAccess(communityId, outsider.address)).to.equal(false);
    });
  });

  describe("native BOT-gated access", function () {
    const NATIVE_BOT = ethers.ZeroAddress;
    const threshold = ethers.parseEther("1"); // must hold at least 1 BOT

    beforeEach(async function () {
      await gate.connect(creator).registerCommunity(communityId, NATIVE_BOT, threshold);
    });

    it("registers correctly with the native BOT sentinel address", async function () {
      const community = await gate.communities(communityId);
      expect(community.token).to.equal(NATIVE_BOT);
      expect(community.minBalance).to.equal(threshold);
    });

    it("grants access to a wallet holding enough native BOT", async function () {
      // memberA's default Hardhat balance is far above 1 ETH/BOT
      expect(await gate.checkAccess(communityId, memberA.address)).to.equal(true);
    });

    it("denies access to a wallet whose native BOT balance is drained below the threshold", async function () {
      // Drain memberB down to near-zero by sending almost everything away
      const bal = await ethers.provider.getBalance(memberB.address);
      const gasReserve = ethers.parseEther("0.5");
      await memberB.sendTransaction({ to: outsider.address, value: bal - gasReserve });

      expect(await gate.checkAccess(communityId, memberB.address)).to.equal(false);
    });

    it("does not make an external call for native BOT gating (no token contract involved)", async function () {
      // outsider has no registered contract at their address; if checkAccess
      // incorrectly tried an external call here it would revert instead of
      // returning a clean boolean.
      await expect(gate.checkAccess(communityId, outsider.address)).to.not.be.reverted;
    });
  });

  describe("creator controls", function () {
    let tokenAddr;

    beforeEach(async function () {
      const MockERC20 = await ethers.getContractFactory("MockERC20");
      const token = await MockERC20.deploy();
      await token.waitForDeployment();
      tokenAddr = await token.getAddress();
      await gate.connect(creator).registerCommunity(communityId, tokenAddr, ethers.parseUnits("100", 18));
    });

    it("only the creator can update the threshold", async function () {
      await expect(
        gate.connect(outsider).updateThreshold(communityId, ethers.parseUnits("200", 18))
      ).to.be.revertedWith("Not the community creator");
      await gate.connect(creator).updateThreshold(communityId, ethers.parseUnits("200", 18));
      const community = await gate.communities(communityId);
      expect(community.minBalance).to.equal(ethers.parseUnits("200", 18));
    });

    it("only the creator can deactivate, and deactivated communities deny all access", async function () {
      const MockERC20 = await ethers.getContractFactory("MockERC20");
      const token = await ethers.getContractAt("MockERC20", tokenAddr);
      await token.mint(memberA.address, ethers.parseUnits("150", 18));
      expect(await gate.checkAccess(communityId, memberA.address)).to.equal(true);

      await expect(gate.connect(outsider).deactivateCommunity(communityId)).to.be.revertedWith(
        "Not the community creator"
      );

      await gate.connect(creator).deactivateCommunity(communityId);
      expect(await gate.checkAccess(communityId, memberA.address)).to.equal(false);
    });
  });

  it("returns false for a community that was never registered", async function () {
    const fakeId = ethers.id("does-not-exist");
    expect(await gate.checkAccess(fakeId, memberA.address)).to.equal(false);
  });
});
